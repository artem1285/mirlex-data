import {lookupRate} from './rate-core.mjs';
// PP1990 app.1 draft, internal short labels; not a certified filing form.
// Derive all numeric values from the authenticated block2 calculation.
import {reportOrganization} from './report-organization.mjs';
import {PP741_TABLES} from './pp741-report.mjs';
import {readMoney,addMoney,moneyJson,subtractMoney} from './exact-money.mjs';
const source='https://rpn.gov.ru/upload/iblock/4f9/qzmyfhszu7ddk3w90p8uk4xloh6uiy8d/Postanovlenie-Pravitelstva-RF-ot-30.12.2024-N-1990-_red.-ot.pdf';
const cols=(a)=>a.map((key,i)=>({number:i+1,key}));
const ids=PP741_TABLES[0].columns.slice(0,5).map(x=>x.key);
const packs=PP741_TABLES[1].columns.slice(0,6).map(x=>x.key);
const rate=['baseRubPerTonne','coefficient','rateRubPerTonne','feeRub','note'];
export const PP1990_APP1_TABLES=[
 {table:1,columns:cols([...ids,'feeMassKg',...rate])},
 {table:2,columns:cols([...ids.slice(0,3),'secondaryBaseKg','normPercent','secondaryShare','secondaryDocs','reductionCoefficient','requiredKg','creditedKg','feeMassKg',...rate])},
 {table:3,columns:cols([...packs,'feeMassKg',...rate])}];
const bad=(reason,rowId=null)=>({status:'BLOCKED',reason,rowId,officialReportAllowed:false,canFileWithAuthority:false});
const eq=([a,b],[c,d])=>a*d===b*c;
const decimal=([n,d])=>{if(n<0n||d<=0n)throw Error('INVALID_DECIMAL');let s=(n/d).toString(),r=n%d;if(!r)return s;s+='.';const seen=new Set();while(r){if(seen.has(r)||seen.size>=24)throw Error('REPORT_PRECISION_REVIEW');seen.add(r);r*=10n;s+=(r/d).toString();r%=d;}return s;};
const parse=v=>{if(!/^\d+(?:\.\d+)?$/.test(String(v)))throw Error('INVALID_DECIMAL');const [w,f='']=String(v).split('.');return [BigInt(w+f),10n**BigInt(f.length)];};
const rub=([n,d])=>decimal([n,d*100n]);
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
export function build1990App1Draft({organizationId,year,organization,massReport,recyclingReport,calculation,rows,attachments,serverEvidenceVerified}={}){
 const profile=reportOrganization(organization,organizationId);
 if(!profile||serverEvidenceVerified!==true||!Number.isInteger(year)||!Array.isArray(rows)||!rows.length||!Array.isArray(attachments)||massReport?.formId!=='PP741_APP1'||massReport.status!=='STAGING_REPORT_DRAFT'||massReport.organizationId!==organizationId||massReport.year!==year||calculation?.status!=='STAGING_BLOCK2_BUNDLE'||calculation.organizationId!==organizationId||calculation.year!==year)return bad('REPORT_CONTEXT_REQUIRED');
 if(recyclingReport&&(recyclingReport.formId!=='PP742_APP1'||recyclingReport.status!=='STAGING_REPORT_DRAFT'||recyclingReport.organizationId!==organizationId||recyclingReport.year!==year))return bad('RECYCLING_REPORT_SCOPE');
 const settlement=calculation.results?.settlement;
 if(!settlement||settlement.moneyRoundingReviewRequired===true)return bad('MONEY_ROUNDING_REVIEW');
 const tables=PP1990_APP1_TABLES.map(t=>({...t,rows:[]}));
 const used=new Set(),sourceUsed=new Set(),sums=new Map();
 try{
  for(const r of rows){
   if(!r||!nonempty(r.massRowId)||!nonempty(r.calculationRowId)||used.has(r.calculationRowId)||sourceUsed.has(r.massRowId))return bad('SOURCE_ROW_DUPLICATE',r?.calculationRowId);
   used.add(r.calculationRowId);sourceUsed.add(r.massRowId);
   const hit=massReport.tables.flatMap(t=>t.rows.filter(x=>x.id===r.massRowId).map(x=>({t,x})));
   const details=settlement.details.filter(d=>d.id===r.calculationRowId),mds=settlement.massDetails.filter(d=>d.id===r.calculationRowId);
   if(hit.length!==1||details.length!==1||mds.length!==1)return bad('SOURCE_ROW_MISSING',r.calculationRowId);
   const {t,x}=hit[0],d=details[0],md=mds[0],m=Object.fromEntries(x.cells.map(c=>[c.key,c.value]));
   if(d.group!==x.group||md.priorExportReductionGrams!=='0')return bad('HISTORICAL_EXPORT_OR_GROUP_REVIEW',d.id);
   const secondary=md.secondaryFields,table=t.table===2?3:secondary?2:1,formId='APP1_T'+table;
   if(r.table!==table||!eq(parse(m.obligationKg),parse(md.baseKg))||!eq(parse(m.requiredKg),readMoney(md.originalRequiredKg)))return bad('SOURCE_MASS_CONFLICT',d.id);
   const credit=readMoney(d.creditedKgExact),required=readMoney(d.requiredKgExact),feeMass=readMoney(d.feeBasisKgExact);
   if(recyclingReport){
    const hits=recyclingReport.tables.flatMap(t=>t.rows.filter(x=>x.sourceRefs.includes(r.massRowId)).map(x=>({t,x})));
    if(hits.length!==1||hits[0].t.table!==table)return bad('RECYCLING_ROW_MISSING',d.id);
    const rec=Object.fromEntries(hits[0].x.cells.map(c=>[c.key,c.value]));
    if(!eq(parse(rec.requiredKg),required)||!eq(parse(rec.creditedKg),credit)||!eq(parse(rec.feeMassKg),readMoney(d.feeMassKgExact)))return bad('RECYCLING_ROW_CONFLICT',d.id);
   }else if(credit[0]!==0n)return bad('RECYCLING_REPORT_REQUIRED',d.id);
   const target=tables.find(t=>t.table===table);
   const base=parse(d.baseRubPerTonne),k=parse(d.coefficient),rate=[base[0]*k[0],base[1]*k[1]];
   const calculated=readMoney(d.grossFeeKopecks);
   if(!eq(calculated,[feeMass[0]*rate[0]*100n,feeMass[1]*rate[1]*1000n]))return bad('FEE_FORMULA_CONFLICT',d.id);
   const row={...m,number:String(target.rows.length+1),feeMassKg:decimal(feeMass),baseRubPerTonne:decimal(base),coefficient:decimal(k),rateRubPerTonne:decimal(rate),feeRub:rub(calculated)};
   if(secondary){
    if(!nonempty(m.secondaryShare)||!nonempty(m.secondaryDocs))return bad('SECONDARY_CONFIRMATION_REQUIRED',d.id);
    Object.assign(row,{secondaryBaseKg:secondary.baseKg,reductionCoefficient:decimal(readMoney(secondary.coefficient)),requiredKg:decimal(required),creditedKg:decimal(credit)});
   }
   target.rows.push({id:d.id,group:d.group,sourceRefs:[r.massRowId,d.id],cells:target.columns.map(c=>({...c,value:row[c.key]??null}))});
   sums.set(formId,addMoney(sums.get(formId)||[0n,1n],calculated));
  }
  for(const t of tables){
   const id='APP1_T'+t.table,forms=settlement.forms.filter(f=>f.id===id);
   if(!t.rows.length){if(forms.length&&readMoney(forms[0].exactGrossKopecks)[0]!==0n)return bad('MISSING_CALCULATION_ROWS');continue;}
   if(forms.length!==1)return bad('FORM_TOTAL_MISSING');
   const f=forms[0],total=sums.get(id),gross=readMoney(f.exactGrossKopecks),offset=[BigInt(f.offsetKopecks),1n],payable=readMoney(f.exactPayableKopecks);
   if(!eq(total,gross)||!eq(subtractMoney(gross,offset),payable))return bad('ADJUSTMENT_FORM_MAPPING_REVIEW');
   t.summary={grossRub:rub(gross),offsetRub:rub(offset),offsetDecisionRefs:[...f.decisionRefs],payableRub:rub(payable)};
  }
 }catch(e){return bad(e.message==='REPORT_PRECISION_REVIEW'?e.message:'INVALID_CALCULATION_VALUES');}
 if(attachments.some(a=>!a||!nonempty(a.name)||!nonempty(a.documentId)||a.verified!==true))return bad('ATTACHMENT_UNVERIFIED');
 return {status:'STAGING_REPORT_DRAFT',formId:'PP1990_APP1',organizationId,year,organization:profile,tables,attachments,source:{edition:'2025-12-30',source},officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
}

// PP1990 app.2: pre-release fee, not annual settlement and no offsets.
export const PP1990_APP2_TABLES=[
 {table:1,columns:cols(['number','name','tnName','tnved','grossKg','normPercent','requiredKg',...rate])},
 {table:2,columns:cols([...packs,'grossKg','normPercent','requiredKg',...rate])}
];
export function build1990App2Draft({organizationId,year,organization,massReport,rateData,rows,attachments,serverEvidenceVerified}={}){
 const profile=reportOrganization(organization,organizationId);
 if(!profile||!profile.roles.includes('importer')||serverEvidenceVerified!==true||!Number.isInteger(year)||massReport?.formId!=='PP741_APP2'||massReport.status!=='STAGING_REPORT_DRAFT'||massReport.organizationId!==organizationId||massReport.year!==year||!Array.isArray(rows)||!rows.length||!Array.isArray(attachments))return bad('REPORT_CONTEXT_REQUIRED');
 const tables=PP1990_APP2_TABLES.map(t=>({...t,rows:[]}));
 const used=new Set(),sums=new Map();
 try{
  for(const r of rows){
   if(!r||!nonempty(r.massRowId)||used.has(r.massRowId)||r.preReleasePaymentRouteVerified!==true)return bad('PRE_RELEASE_PAYMENT_ROUTE_REQUIRED',r?.massRowId);
   used.add(r.massRowId);
   const hits=massReport.tables.flatMap(t=>t.rows.filter(x=>x.id===r.massRowId).map(x=>({t,x})));
   if(hits.length!==1)return bad('SOURCE_ROW_MISSING',r.massRowId);
   const {t,x}=hits[0],m=Object.fromEntries(x.cells.map(c=>[c.key,c.value]));
   const target=tables.find(t=>t.table===r.table);
   if(!target||r.table!==t.table||r.group!==x.group)return bad('SOURCE_GROUP_CONFLICT',r.massRowId);
   const gross=parse(m.grossKg),norm=parse(m.normPercent),required=parse(m.requiredKg);
   if(!eq(required,[gross[0]*norm[0],gross[1]*norm[1]*100n]))return bad('SOURCE_MASS_CONFLICT',r.massRowId);
   const lookup=lookupRate(rateData,year,x.group,r.tyreEvidence);
   if(lookup.status!=='STAGING_RATE')return bad(lookup.reason,r.massRowId);
   const base=parse(lookup.baseRubPerTonne),k=parse(lookup.coefficient),s=[base[0]*k[0],base[1]*k[1]];
   const fee=[required[0]*s[0]*100n,required[1]*s[1]*1000n];
   if(fee[0]%fee[1]!==0n)return bad('MONEY_ROUNDING_REVIEW',r.massRowId);
   const row={...m,number:String(target.rows.length+1),baseRubPerTonne:decimal(base),coefficient:decimal(k),rateRubPerTonne:decimal(s),feeRub:rub(fee)};
   target.rows.push({id:r.massRowId,group:x.group,sourceRefs:[r.massRowId],cells:target.columns.map(c=>({...c,value:row[c.key]??null}))});
   sums.set(r.table,addMoney(sums.get(r.table)||[0n,1n],fee));
  }
  if(massReport.tables.flatMap(t=>t.rows).some(r=>!used.has(r.id)))return bad('MISSING_CALCULATION_ROWS');
  for(const t of tables)t.summary={payableRub:rub(sums.get(t.table)||[0n,1n])};
 }catch{return bad('INVALID_CALCULATION_VALUES');}
 if(attachments.some(a=>!a||!nonempty(a.name)||!nonempty(a.documentId)||a.verified!==true))return bad('ATTACHMENT_UNVERIFIED');
 return {status:'STAGING_REPORT_DRAFT',formId:'PP1990_APP2',organizationId,year,releaseDate:massReport.releaseDate,organization:profile,tables,attachments,source:{edition:'2025-12-30',source},officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
}
