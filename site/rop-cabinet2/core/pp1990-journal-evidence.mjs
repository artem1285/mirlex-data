import {exactKgUnits,decimalUnits} from './journal-mass.mjs';
import {secondary1901} from './secondary1901.mjs';
import {experimentMass,experimentMassJson} from './experiment-mass.mjs';

const whole=value=>typeof value==='string'&&/^\d{1,20}$/.test(value);
const id=value=>typeof value==='string'&&/^[A-Za-z0-9._:-]{1,160}$/.test(value);
const deny=(reason,rowId)=>({status:'BLOCKED',reason,rowId});

// Called with an authenticated accounting projection. The journal's own
// export/recycling/payment entries never assert any of these flags.
export function attachWorkingEvidence({evidence,organizationId,year,annual,experiment,calculationRows}){
 const recycling=new Map(),security=new Map();
 if(evidence===undefined)return {status:'BOUND',recycling,security,sourceIds:[],attachments:[],decisions:[]};
 if(evidence?.verified!==true||evidence.organizationId!==organizationId||evidence.year!==year||
    !Array.isArray(evidence.positions)||!Array.isArray(evidence.sourceIds)||!evidence.sourceIds.every(id)||
    !Array.isArray(evidence.attachments)||!evidence.attachments.every(a=>a?.verified===true&&
     a.organizationId===organizationId&&evidence.sourceIds.includes(a.documentId)&&typeof a.name==='string'&&a.name.trim()))
  return deny('VERIFIED_JOURNAL_EVIDENCE_SCOPE');
 if(evidence.allocationControl){
  const entries=evidence.allocationControl.evidence;
  if(!Array.isArray(entries)||entries.some(item=>!evidence.sourceIds.includes(item?.documentId)||
     item.documentLineId!==undefined&&!id(item.documentLineId)))
   return deny('VERIFIED_ALLOCATION_DOCUMENT_REQUIRED');
  const documents=new Set(entries.map(item=>JSON.stringify([item.documentId,item.documentLineId??null])));
  if(documents.size!==entries.length)return deny('VERIFIED_ALLOCATION_DOCUMENT_REUSED');
  const wholeDocuments=new Set(entries.filter(item=>item.documentLineId===undefined).map(item=>item.documentId));
  if(entries.some(item=>item.documentLineId!==undefined&&wholeDocuments.has(item.documentId)))
   return deny('VERIFIED_ALLOCATION_DOCUMENT_REUSED');
 }
 if(evidence.decisions&&(!Array.isArray(evidence.decisions)||
    evidence.decisions.some(item=>!evidence.sourceIds.includes(item?.documentId)||item.persistentReservationVerified!==true)))
  return deny('VERIFIED_OFFSET_DOCUMENT_REQUIRED');
 if(evidence.priorExports&&(!Array.isArray(evidence.priorExports)||evidence.priorExports.some(item=>
    !Array.isArray(item?.sourceDocumentIds)||!item.sourceDocumentIds.length||
    !item.sourceDocumentIds.every(doc=>evidence.sourceIds.includes(doc)))))
  return deny('VERIFIED_HISTORICAL_EXPORT_DOCUMENT_REQUIRED');
 if(evidence.guaranteeClaims!==undefined&&(!Array.isArray(evidence.guaranteeClaims)||
    !Array.isArray(evidence.guaranteeReportDocuments)||
    evidence.guaranteeReportDocuments.some(d=>!evidence.sourceIds.includes(d?.id))||
    evidence.guaranteeClaims.some(claim=>!Array.isArray(claim?.guarantees)||
      claim.guarantees.some(g=>!evidence.sourceIds.includes(g?.id)))))
  return deny('VERIFIED_GROUP_SECURITY_DOCUMENT_REQUIRED');
 const sources=new Map([...annual,...experiment].map(r=>[r.id,r]));
 const calculations=new Map(calculationRows.map(r=>[r.id,r]));
 const used=new Set(),exportDocuments=new Set(),paymentDocuments=new Set(),materials=new Set(),confirmations=new Set(),priorReports=new Set();
 for(const entry of evidence.positions){
  const r=sources.get(entry?.rowId),c=calculations.get(entry?.rowId);
  if(!r||used.has(r.id)||entry.group!==r.group||entry.grossKg!==r.grossKg||
     !r.sourceRefs.every(ref=>evidence.sourceIds.includes(ref)))
   return deny('VERIFIED_JOURNAL_POSITION_CONFLICT',entry?.rowId);
  used.add(r.id);
  const scope={organizationId,year};
  if(entry.export){
   const x=entry.export;
   if(x.verified!==true||!whole(x.kg)||exactKgUnits(x.kg)>exactKgUnits(r.grossKg)||
      !evidence.sourceIds.includes(x.documentId)||exportDocuments.has(x.documentId)||
      !x.reference||!x.exporter)return deny('VERIFIED_EXPORT_SCOPE',r.id);
   exportDocuments.add(x.documentId);
   Object.assign(r,{exportKg:x.kg,exportEvidenceVerified:true,exportDocs:x.reference,exporters:x.exporter});
   if(c.massInput)Object.assign(c.massInput,{exportKg:x.kg,exportEvidenceVerified:true});
  }
  if(entry.secondary){
   const s=entry.secondary;
   if(!c.massInput||r.origin!=='production_rf'||r.table!==1||
      s.input?.organizationId!==organizationId||s.input.year!==year||s.input.productKey!==r.id||
      s.input.normPercent!==r.normPercent||!evidence.sourceIds.includes(s.documentId)||confirmations.has(s.documentId)||
      !Array.isArray(s.input.materials)||s.input.materials.some(item=>!evidence.sourceIds.includes(item?.id)||materials.has(item.id))||
      !s.name||!s.code||!whole(s.kg)||typeof s.share!=='string'||!s.input.confirmation?.reference)
    return deny('VERIFIED_SECONDARY_SCOPE',r.id);
   const resolved=secondary1901(s.input),share=s.share.match(/^(\d{1,2})(?:\.(\d{1,20}))?$/);
   const shift=share?.[2]??'';
   if(resolved.status!=='STAGING'||!share||BigInt(share[1]+shift)*BigInt(resolved.share.denominator)!==
      BigInt(resolved.share.numerator)*10n**BigInt(shift.length)||
      BigInt(s.kg)*1000n!==BigInt(resolved.eligibleGrams))return deny('VERIFIED_SECONDARY_SHARE_CONFLICT',r.id);
   confirmations.add(s.documentId);
   for(const material of s.input.materials)materials.add(material.id);
   Object.assign(c,{formId:'APP1_T2',secondaryReportMappingVerified:true});
   Object.assign(c.massInput,{secondaryMode:'confirmed',secondary:s.input});
   Object.assign(r,{secondaryProductKg:decimalUnits(exactKgUnits(r.grossKg)-exactKgUnits(r.exportKg)),secondaryEvidenceVerified:true,
    secondaryDocs:s.input.confirmation.reference,secondaryShare:s.share});
   recycling.set(r.id,{secondaryName:s.name,secondaryCode:s.code,secondaryKg:s.kg,secondaryMappingVerified:true});
  }
  if(entry.prepayment){
   const p=entry.prepayment;
   if(!c.experimentAmounts||p.verified!==true||!evidence.sourceIds.includes(p.documentId)||
      !id(p.transactionId)||!p.reference||paymentDocuments.has(p.documentId)||paymentDocuments.has(p.transactionId))
    return deny('VERIFIED_PREPAYMENT_SCOPE',r.id);
   try{experimentMass(p.kg);}catch{return deny('VERIFIED_PREPAYMENT_SCOPE',r.id);}
   paymentDocuments.add(p.documentId);paymentDocuments.add(p.transactionId);
   Object.assign(r,{prepaidKg:p.kg,paymentEvidenceVerified:true,paymentDocs:p.reference});
   c.experimentAmounts.prepaidKg=p.kg;
  }
  if(entry.securityDocument){
   const s=entry.securityDocument;
   if(!c.experimentAmounts||s.organizationId!==organizationId||s.year!==year||s.rowId!==r.id||
      s.verified!==true||s.financialLedgerVerified!==true||!evidence.sourceIds.includes(s.id)||
      !['bank_guarantee','surety'].includes(s.kind)||!Number.isSafeInteger(s.feeKopecks)||s.feeKopecks<0)
    return deny('VERIFIED_SECURITY_SCOPE',r.id);
   if([...security.values()].some(other=>other.id===s.id))return deny('VERIFIED_SECURITY_REUSED',r.id);
   security.set(r.id,s);
   Object.assign(c.experimentAmounts,{securityScope:'single_position',keyRateBasisPoints:s.rateBasisPoints,guaranteeFeeKopecks:s.feeKopecks});
   c.securityEvidence={...s,documentId:s.id,serverFinancialLedgerVerified:true,scopeVerified:true};
   c.evidence=[{documentId:s.id,kind:s.kind}];
  }
  if(entry.recycling){
   const x=entry.recycling;
   if(x.verified!==true||!Array.isArray(x.documentIds)||!x.documentIds.length||
      !x.documentIds.every(d=>evidence.sourceIds.includes(d)))return deny('VERIFIED_RECYCLING_SCOPE',r.id);
   try{
    if(experimentMass(x.currentKg)!==experimentMass(x.selfRecycledKg)+experimentMass(x.contractRecycledKg))
     return deny('VERIFIED_RECYCLING_MASS',r.id);
    experimentMass(x.priorKg);
   }catch{return deny('VERIFIED_RECYCLING_MASS',r.id);}
   if(experimentMass(x.priorKg)>0n){
    const prior=x.priorCarryover;
    if(x.priorReportVerified!==true||prior?.verified!==true||prior.persistentReservationVerified!==true||
       prior.organizationId!==organizationId||prior.year!==year-1||prior.rowId!==r.id||prior.kg!==x.priorKg||
       !evidence.sourceIds.includes(prior.documentId)||priorReports.has(prior.documentId))
     return deny('VERIFIED_PRIOR_REPORT_REQUIRED',r.id);
    priorReports.add(prior.documentId);
   }
   recycling.set(r.id,{...recycling.get(r.id),...x,...scope,id:'recycle:'+r.id,group:r.group,
    massRowId:r.id,sourceRowId:r.id,calculationRowId:r.id,
    table:c.massInput?Number(c.formId.at(-1)):r.table,sourceVerified:true,recyclingEvidenceVerified:true});
   if(c.massInput)Object.assign(c,{currentKg:x.currentKg,priorKg:x.priorKg,priorReportVerified:x.priorReportVerified});
  }
  if(c.experimentAmounts)c.experimentAmounts.requiredKg=experimentMassJson(
   (experimentMass(r.grossKg,true)-experimentMass(r.exportKg))*BigInt(r.normPercent)/100n);
 }
 return {status:'BOUND',recycling,security,sourceIds:evidence.sourceIds,attachments:evidence.attachments,
  allocationControl:evidence.allocationControl,decisions:evidence.decisions??[],priorExports:evidence.priorExports??[],
  prepaymentKeys:paymentDocuments,guaranteeClaims:evidence.guaranteeClaims,guaranteeReportDocuments:evidence.guaranteeReportDocuments};
}
