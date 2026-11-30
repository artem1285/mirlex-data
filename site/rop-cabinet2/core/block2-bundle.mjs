// MIRLEX Cabinet 2 — isolated calculation bundle. SERVER-ONLY STAGING.
// This module joins existing validated calculation primitives. It does NOT submit
// official reports, authorize clients, reserve claims, or certify legal evidence.
import {calculateRoutedCabinet} from './routed-cabinet.mjs';
import {priorExportCandidate} from './export-adjustment.mjs';
import {expandPriorExports} from './mixed-export.mjs';
import {validateActShape} from './act762-shape.mjs';
import {check742Act} from './pp742-rules.mjs';
import {checkRegistryEvidence} from './recycler-evidence.mjs';
import {assessAllocation} from './allocation-guard.mjs';
import {allocateGuarantee} from './guarantee1990.mjs';
import {experimentMass} from './experiment-mass.mjs';
import {readMoney} from './exact-money.mjs';
import {settleAdjustments} from './settlement-adjustments.mjs';
import {aggregateMass,massGrams} from './mass-rounding.mjs';
import {assessShare} from './mandatory-share.mjs';
import {lookupRate,compareCosts} from './rate-core.mjs';

const deny = (reason, at='bundle') => ({
 status:'BLOCKED',reason,at,publicationAllowed:false,
 officialReportAllowed:false,canFileWithAuthority:false
});
const integerText = x => typeof x==='string' && /^\d{1,20}$/.test(x);
const safeId = x => typeof x==='string' && /^[a-zA-Z0-9._:-]{1,160}$/.test(x);
const isArray = x => x===undefined || Array.isArray(x);
const validYear = y => Number.isInteger(y) && y>=2024 && y<=2030;

function verifyCollection(rows,scope,name) {
 const ids=new Set();
 for(const x of rows) {
  if(!x || !safeId(x.id) || ids.has(x.id) ||
     x.organizationId!==scope.organizationId || x.year!==scope.year)
   return name+'_SCOPE_OR_DUPLICATE';
  ids.add(x.id);
 }
 return null;
}
function currentCreditedMass(row) {
 if(row.route==='PP742_APP1')return row.currentKg;
 if(row.route==='PP750')return row.experimentAmounts?.creditedKg;
 return null;
}
function verifyClaimLinks(input) {
 const claims=input.allocationControl;
 const needs=input.rows.some(r=> {
  const x=currentCreditedMass(r);
  return x!==0 && x!=='0';
 });
 if(!claims) return needs?'RECYCLING_ALLOCATION_CONTROL_REQUIRED':null;
 const result=assessAllocation(claims);
 if(result.status!=='STAGING_ALLOCATION_CONSISTENT') return result.reason;
 const expected=new Map(input.rows.map(r=>[r.id,currentCreditedMass(r)]));
 const sums=new Map();
 for(const a of claims.allocations){
  if(!expected.has(a.obligationId) || a.reportingYear!==input.year)
   return 'ORPHAN_OR_OTHER_YEAR_RECYCLING_CLAIM';
  const s=a.kg;
  if(typeof s!=='string' || !/^\d{1,12}(?:\.\d{1,3})?$/.test(s))
   return 'INVALID_CLAIM_MASS';
  const [whole,fraction='']=s.split('.');
  const g=BigInt(whole)*1000n+BigInt(fraction.padEnd(3,'0'));
  sums.set(a.obligationId,(sums.get(a.obligationId)||0n)+g);
 }
 for(const [id,value] of expected){
  if(value==null) return 'UNSUPPORTED_CLAIM_ROUTE';
  let expectedGrams;try{expectedGrams=massGrams(String(value),'kg');}catch{return 'INVALID_CLAIM_MASS';}
  if((sums.get(id)||0n)!==expectedGrams)return 'RECYCLING_CLAIM_MASS_MISMATCH';
 }
 return null;
}

/**
 * input must be assembled from authenticated, organization-scoped server records.
 * Returns a coherent INTERNAL staging bundle, not a production or filing result.
 * Apply monetary adjustments only when server-supplied legal mapping and
 * persistent reservation are confirmed; unconfirmed candidates remain separate.
 */
export function calculateBlock2Bundle(input,rateData,shareCatalog=null) {
 if(!input || !safeId(input.organizationId) || !validYear(input.year) ||
    input.serverEvidenceVerified!==true || !Array.isArray(input.rows) ||
    !input.rows.length || !Array.isArray(input.decisions) ||
    !['priorExports','actChecks','guaranteeClaims','massEntries','shareChecks','costQuotes'].every(k=>isArray(input[k])))
  return deny('SERVER_CONTEXT_REQUIRED');
 const conflict=verifyCollection(input.rows,input,'rows');
 if(conflict)return deny(conflict,'rows');
 const claimProblem=verifyClaimLinks(input);
 if(claimProblem)return deny(claimProblem,'allocations');
 // A guarantee/surety fee must never be treated as a self-declared discount.
 // Both source document and the financial expense must be bound to the exact row.
 const individualSecurityIds=new Set();
 for(const row of input.rows){
  if(row.route!=='PP750')continue;
  const amount=row.experimentAmounts;
  if(!amount||!Number.isSafeInteger(amount.guaranteeFeeKopecks??0)||
      (amount.guaranteeFeeKopecks??0)<0)return deny('SECURITY_AMOUNT_INVALID','guarantee');
  if((amount.guaranteeFeeKopecks??0)===0)continue;
  const s=row.securityEvidence;
  if(!s || s.verified!==true || s.serverFinancialLedgerVerified!==true ||
     s.scopeVerified!==true || s.organizationId!==input.organizationId ||
     s.year!==input.year || s.rowId!==row.id || !safeId(s.documentId) ||
     !['bank_guarantee','surety'].includes(s.kind) ||
     s.feeKopecks!==amount.guaranteeFeeKopecks ||
     !Array.isArray(row.evidence) ||
     !row.evidence.some(e=>e.documentId===s.documentId&&
      e.kind===s.kind))
    return deny('SECURITY_EVIDENCE_OR_EXPENSE_UNVERIFIED','guarantee');
  if(individualSecurityIds.has(s.documentId))return deny('GUARANTEE_SOURCE_REUSED','guarantee');
  individualSecurityIds.add(s.documentId);
 }
 if(input.rows.some(r=>r.verifiedPriorExportReduction!==undefined))return deny('UNMAPPED_PRIOR_EXPORT_REDUCTION','priorExports');

 const results={
  settlement:null,priorExports:[],actChecks:[],guaranteeClaims:null,
  massAggregation:null,shareChecks:[],costQuotes:[]
 };
 const adjustments=[],massReductions=new Map();
 let massBoundRows=input.rows;
 if((input.massEntries||[]).length||input.rows.some(r=>r.massEntryMapping!==undefined)){
  const entries=input.massEntries||[];
  if(entries.some(r=>!r||r.organizationId!==input.organizationId||r.year!==input.year))
   return deny('MASS_SOURCE_SCOPE','massEntries');
  const aggregation=aggregateMass(entries);
  if(aggregation.status!=='STAGING')return deny(aggregation.reason,'massEntries');
  results.massAggregation=aggregation;
  const byKey=new Map(aggregation.rows.map(x=>[JSON.stringify(x.key),x])),used=new Set();
  massBoundRows=[];
  for(const row of input.rows){
   const map=row.massEntryMapping;
   if(map===undefined){massBoundRows.push(row);continue;}
   if(row.route!=='PP742_APP1'||!row.massInput||map?.mappingVerified!==true||
      map.reportForm!=='741:1'||map.reportTable!==String(row.massInput.table).slice(1)||
      !safeId(map.reportRowKey)||!map.fields||typeof map.fields!=='object'||
      !Object.keys(map.fields).length||!Object.hasOwn(map.fields,'grossKg')||
      Object.keys(map.fields).some(k=>!['grossKg','exportKg','componentsKg'].includes(k)))
    return deny('MASS_ROUNDING_MAPPING_REQUIRED','massEntries');
   const massInput={...row.massInput};
   for(const [field,sourceField] of Object.entries(map.fields)){
    const key=JSON.stringify([input.organizationId,input.year,map.reportForm,map.reportTable,map.reportRowKey,sourceField]);
    const entry=byKey.get(key);
    if(!entry||used.has(key))return deny('MASS_SOURCE_MISSING_OR_REUSED','massEntries');
    if(massInput[field]!=null&&massInput[field]!==entry.roundedKg)return deny('ROUNDED_MASS_INPUT_CONFLICT','massEntries');
    used.add(key);massInput[field]=entry.roundedKg;
   }
   massBoundRows.push({...row,massInput});
  }
 }
 const usedExportSources=new Set(),usedExportAllocations=new Set(),usedPriorIds=new Set(),priorLotTotals=new Map();
 const exportDecisionIds=new Set();
 const expanded=expandPriorExports(input.priorExports||[],input.organizationId,input.year);
 if(expanded.status!=='STAGING')return deny(expanded.reason,'priorExports');
 for(const p of expanded.claims) {
  if(!p || !safeId(p.id) || usedPriorIds.has(p.id) || p.organizationId!==input.organizationId ||
     p.year!==input.year || p.calculationYear!==input.year ||
     p.lot?.organizationId!==input.organizationId)
   return deny('PRIOR_EXPORT_SCOPE','priorExports');
  if(!Array.isArray(p.allocations))return deny('PRIOR_LOT_MASS_INVALID','priorExports');
  for(const a of p.allocations){
   if(!a?.id || !a.sourceKey || usedExportAllocations.has(a.id) ||
      usedExportSources.has(a.sourceKey))
    return deny('EXPORT_EVIDENCE_REUSED','priorExports');
   usedExportAllocations.add(a.id);usedExportSources.add(a.sourceKey);
  }
  usedPriorIds.add(p.id);
  // One original lot may be exported in several documents; check the combined
  // amount across all candidates, not only each individual PP1486 claim.
  if(!safeId(p.lot.id)||!integerText(p.lot.originalMassGrams)||
     !integerText(p.lot.previouslyExportedGrams)||
     !Array.isArray(p.allocations)||
     p.allocations.some(a=>!integerText(a?.grams)))
   return deny('PRIOR_LOT_MASS_INVALID','priorExports');
  const key=p.lot.id;
  const prior=priorLotTotals.get(key);
  const base=BigInt(p.lot.originalMassGrams||'0');
  const already=BigInt(p.lot.previouslyExportedGrams||'0');
  const grams=(p.allocations||[]).reduce((sum,a)=>sum+BigInt(a.grams||'0'),0n);
  if(prior && (prior.base!==base || prior.already!==already ||
     prior.productKey!==p.lot.productKey || prior.settlement!==p.lot.settlement ||
     prior.originalPaidKopecks!==p.lot.originalPaidKopecks || prior.paymentReference!==p.lot.paymentReference || prior.actReference!==p.lot.actReference || prior.originalYear!==p.lot.year))
   return deny('PRIOR_LOT_INCONSISTENT','priorExports');
  const cumulative=(prior?.cumulative||0n)+grams;
  if(!base || cumulative+already>base)return deny('PRIOR_LOT_OVERALLOCATED','priorExports');
  priorLotTotals.set(key,{base,already,cumulative,productKey:p.lot.productKey,
   settlement:p.lot.settlement,originalPaidKopecks:p.lot.originalPaidKopecks,paymentReference:p.lot.paymentReference,actReference:p.lot.actReference,originalYear:p.lot.year});
  const r=priorExportCandidate(p);
  if(r.status!=='STAGING_CANDIDATE')return deny(r.reason,'priorExports');
  let applied=false,offsetDecisionId=null;
  if(p.application!==undefined){
   const a=p.application;
   if(!a||a.legalMappingVerified!==true||a.persistentReservationVerified!==true||
     !input.rows.some(x=>x.formId===a.formId&&x.productKey===p.lot.productKey))
    return deny('PRIOR_EXPORT_APPLICATION_SCOPE','priorExports');
   if(r.kind==='fee_reduction'){
    // Where a prior export is recognized via PP1990 reconciliation and an
    // approved offset decision, report it in the statutory offset field only.
    // The preview-only direct reduction must not also be applied.
    if(a.offsetDecisionId!==undefined){
     const ds=input.decisions.filter(d=>d?.id===a.offsetDecisionId);
     const d=ds[0],amount=readMoney(r.candidateKopecks);
     if(ds.length!==1||!safeId(a.offsetDecisionId)||exportDecisionIds.has(a.offsetDecisionId)||
        d.status!=='approved'||d.verified!==true||d.organizationId!==input.organizationId||
        d.applicableYear!==input.year||d.targetForm!==a.formId||
        d.exportClaimId!==p.id||d.exportReconciliationVerified!==true||
        !Number.isSafeInteger(d.availableKopecks)||d.availableKopecks<0||
        BigInt(d.availableKopecks)*amount[1]!==amount[0])
      return deny('PRIOR_EXPORT_OFFSET_MAPPING_REQUIRED','priorExports');
     exportDecisionIds.add(d.id);offsetDecisionId=d.id;
    }else{
     if(input.decisions.some(d=>d?.status==='approved'&&d.exportClaimId===p.id))
      return deny('PRIOR_EXPORT_OFFSET_MAPPING_REQUIRED','priorExports');
     adjustments.push({id:'export:'+p.id,organizationId:input.organizationId,year:input.year,
      formId:a.formId,kind:'prior_export_fee',amount:r.candidateKopecks,
      legalMappingVerified:true,persistentReservationVerified:true});
    }
   }else if(r.kind==='recycling_mass_reduction'){
    const target=input.rows.find(x=>x.id===a.rowId&&x.formId===a.formId&&x.productKey===p.lot.productKey);
    if(!target||target.route!=='PP742_APP1'||a.reportingPeriodVerified!==true||
       target.massInput?.secondaryMode!=='none')
     return deny('PRIOR_EXPORT_MASS_APPLICATION_SCOPE','priorExports');
    const old=massReductions.get(target.id)||{grams:0n,claimIds:[]};
    old.grams+=BigInt(r.candidateGrams);old.claimIds.push(p.id);
    massReductions.set(target.id,old);
   }else return deny('PRIOR_EXPORT_APPLICATION_SCOPE','priorExports');
   applied=true;
  }
  results.priorExports.push({id:p.id,...r,appliedToPayable:applied,offsetDecisionId,parentLotId:p.parentLot?.id||null});
 }

 const effectiveRows=massBoundRows.map(r=>{
  const m=massReductions.get(r.id);
  if(!m)return r;
  return {...r,verifiedPriorExportReduction:{grams:m.grams.toString(),
   claimIds:m.claimIds,legalMappingVerified:true,persistentReservationVerified:true}};
 });
 // Apply approved offsets only after all export and guarantee corrections.
 const base=calculateRoutedCabinet({...input,rows:effectiveRows,decisions:[]},rateData);
 if(base.status!=='STAGING_SETTLEMENT')return deny(base.reason||'ROUTED_CALCULATION_FAILED','settlement');
 results.settlement=base;
 const actIds=new Set();
 for(const v of input.actChecks||[]) {
  if(!v || !safeId(v.id) || actIds.has(v.id) || v.organizationId!==input.organizationId ||
     v.year!==input.year)return deny('ACT_SCOPE','actChecks');
  actIds.add(v.id);
  const shape=validateActShape(v.act);
  if(shape.status!=='STAGING_SHAPE_PASS')return deny('ACT_SHAPE_REVIEW','actChecks');
  const period=check742Act(v.period||{});
  if(period.status!=='PRELIMINARY_PASS')return deny(period.reason,'actChecks');
  // Official registry verification is required; shape and dates alone never credit kg.
  const registry=checkRegistryEvidence({act:v.act,record:v.registry,asOf:v.asOf});
  if(registry.status!=='STAGING_EVIDENCE_MATCH')
   return deny(registry.reason,'actChecks');
  results.actChecks.push({id:v.id,status:'STAGING_ACT_REVIEW_PASS',creditedKg:null});
 }

 if((input.guaranteeClaims||[]).length){
  const g=input.guaranteeClaims;
  const seen=new Set(),guaranteeSourceIds=new Set(individualSecurityIds),guaranteedRows=new Set();
  const rowSet=new Set(input.rows.filter(r=>r.route==='PP750').map(r=>r.id));
  for(const c of g){
   if(!c || !safeId(c.id) || seen.has(c.id) ||
      c.organizationId!==input.organizationId ||
      c.year!==input.year || !Array.isArray(c.rows) ||
      c.rows.some(r=>!r||!rowSet.has(r.id))||!Array.isArray(c.guarantees))
    return deny('GUARANTEE_EXPERIMENT_SCOPE','guaranteeClaims');
   seen.add(c.id);
   for(const g of c.guarantees||[]){
    if(!g?.id || guaranteeSourceIds.has(g.id))return deny('GUARANTEE_SOURCE_REUSED','guaranteeClaims');
    guaranteeSourceIds.add(g.id);
   }
   for(const x of c.rows){
    if(guaranteedRows.has(x.id))return deny('GUARANTEE_ROW_REUSED','guaranteeClaims');
    guaranteedRows.add(x.id);
   }
   // No guarantee deduction is silently merged into the annual settlement.
   const candidate=allocateGuarantee({
    organizationId:input.organizationId,year:input.year,
    verified:c.verified,rows:c.rows,guarantees:c.guarantees
   });
   if(candidate.status!=='STAGING')return deny(candidate.reason,'guaranteeClaims');
   results.guaranteeClaims ??= [];
   let applied=false;
   if(c.application!==undefined){
    if(c.application?.legalMappingVerified!==true||c.application?.persistentReservationVerified!==true)
     return deny('GUARANTEE_APPLICATION_EVIDENCE','guaranteeClaims');
    for(const g of c.guarantees){
     if(g.financialLedgerVerified!==true||g.documentVerified!==true)
      return deny('GUARANTEE_DOCUMENT_UNVERIFIED','guaranteeClaims');
    }
    for(const x of c.rows){
     const row=input.rows.find(r=>r.id===x.id),p=base.details.find(d=>d.id===x.id);
     const m=row?.experimentAmounts;
     try{
      const gross=x.grossKopecksExact?readMoney(x.grossKopecksExact):[BigInt(x.grossKopecks),1n],actual=readMoney(p?.gross);
      if(!m||row.formId!=='APP3_'+x.table||(m.guaranteeFeeKopecks||0)!==0||
         experimentMass(m.requiredKg,true)!==experimentMass(x.requiredKg,true)||
         experimentMass(m.prepaidKg)!==experimentMass(x.prepaidKg)||
         experimentMass(m.creditedKg)!==experimentMass(x.creditedKg)||
         actual[0]*gross[1]!==gross[0]*actual[1])
       return deny('GUARANTEE_BASE_MISMATCH','guaranteeClaims');
     }catch{return deny('GUARANTEE_BASE_MISMATCH','guaranteeClaims');}
    }
    for(const x of candidate.rows){
     const row=input.rows.find(r=>r.id===x.rowId);
     adjustments.push({id:'guarantee:'+c.id+':'+x.rowId,organizationId:input.organizationId,
      year:input.year,formId:row.formId,rowId:x.rowId,kind:'guarantee',amount:x.deduction,
      legalMappingVerified:true,persistentReservationVerified:true});
    }
    applied=true;
   }
   results.guaranteeClaims.push({id:c.id,...candidate,appliedToPayable:applied});
  }
 }


 const shareIds=new Set();
 for(const c of input.shareChecks||[]){
  if(!c || !safeId(c.id) || shareIds.has(c.id) || c.organizationId!==input.organizationId ||
     c.year!==input.year || !shareCatalog)
   return deny('SHARE_SCOPE_OR_CATALOG','shareChecks');
  shareIds.add(c.id);
  const s=assessShare(shareCatalog,c);
  if(s.status==='BLOCKED')return deny(s.reason,'shareChecks');
  results.shareChecks.push({id:c.id,...s,appliedAsRopCoefficient:false});
 }

 const quoteIds=new Set();
 for(const c of input.costQuotes||[]){
  if(!c || !safeId(c.id) || quoteIds.has(c.id) || c.organizationId!==input.organizationId ||
     c.year!==input.year)return deny('COST_SCOPE','costQuotes');
  quoteIds.add(c.id);
  const rate=lookupRate(rateData,input.year,c.group,c.tyreEvidence);
  if(rate.status!=='STAGING_RATE')return deny(rate.reason,'costQuotes');
  const x=compareCosts(rate,c.remainingKg,c.plannedCreditedKg,
                       c.quoteRubPerCreditedTonne,c.additionalRub||0);
  if(x.status!=='PRELIMINARY')return deny(x.reason,'costQuotes');
  results.costQuotes.push({id:c.id,...x,appliedToPayable:false});
 }
 if(adjustments.length||input.decisions.length){
  const adjusted=settleAdjustments({settlement:base,rows:input.rows,adjustments,
   organizationId:input.organizationId,year:input.year,decisions:input.decisions});
  if(adjusted.status!=='STAGING_SETTLEMENT')return deny(adjusted.reason,'adjustments');
  results.settlement=adjusted;
 }
 return {
  status:'STAGING_BLOCK2_BUNDLE',
  organizationId:input.organizationId,year:input.year,
  results,
  validation:{
   originAndExperimentRoutes:'STAGING_PASS',
   annualMassAndSecondary:'STAGING_PASS',
   carryoverAndFee:'STAGING_PASS',
   priorExport:results.priorExports.some(x=>x.appliedToPayable)?'VERIFIED_ADJUSTMENT_APPLIED':'CANDIDATE_NOT_APPLIED',
   actAndRegistry:results.actChecks.length?'STAGING_CHECKED':'NOT_PROVIDED',
   recyclingClaims:input.allocationControl?'STAGING_RECONCILED':'NO_CURRENT_CLAIMS',
   guarantee:results.guaranteeClaims?.some(x=>x.appliedToPayable)?'VERIFIED_ADJUSTMENT_APPLIED':'CANDIDATE_NOT_APPLIED',
   offsets:'SERVER_DECISIONS_ONLY',
   massRounding:input.rows.some(r=>r.massEntryMapping!==undefined)?'VERIFIED_ROW_MAPPING_APPLIED':'TECHNICAL_AGGREGATION_ONLY',
   comparison:'INFORMATION_ONLY'
  },
  publicationAllowed:false,officialReportAllowed:false,
  canFileWithAuthority:false,requiresAuthenticatedBackend:true,
  requiresPersistentClaimReservation:true,requiresStatutoryFormVerification:true,
  requiresOfficialRoundingReview:true
 };
}
