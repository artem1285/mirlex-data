import pp2414 from '../../../rop-2414.json' with {type:'json'};
import {historic2024Rate} from './pp2406-legacy-rates.mjs';
import {mapGuaranteeReport} from './guarantee-report-map.mjs';
import {experimentFee1990} from './experiment-core.mjs';
import {lookupRate} from './rate-core.mjs';
import {annualImportReportEdition} from './pp1990-edition.mjs';
// PP1990 app.1 draft, internal short labels; not a certified filing form.
// Derive all numeric values from the authenticated block2 calculation.
import {reportOrganization} from './report-organization.mjs';
import {PP741_TABLES} from './pp741-report.mjs';
import {readMoney,addMoney,moneyJson,subtractMoney} from './exact-money.mjs';
const source='https://rpn.gov.ru/upload/iblock/4f9/qzmyfhszu7ddk3w90p8uk4xloh6uiy8d/Postanovlenie-Pravitelstva-RF-ot-30.12.2024-N-1990-_red.-ot.pdf';
const labels=Object.assign(Object.fromEntries(PP741_TABLES.flatMap(t=>t.columns).map(c=>[c.key,c.label])),{feeMassKg:'Масса для уплаты экосбора, кг',baseRubPerTonne:'Базовая ставка, руб./т',coefficient:'Коэффициент к базовой ставке',rateRubPerTonne:'Ставка экологического сбора, руб./т',feeRub:'Сумма экологического сбора, руб.',secondaryBaseKg:'Масса обязательства без норматива, кг',reductionCoefficient:'Понижающий коэффициент',creditedKg:'Зачтено в счет норматива, кг',prepaidKg:'Масса, по которой уплачен экосбор, кг',paymentDocs:'Документы об уплате сбора',guaranteeFeeRub:'Вознаграждение за гарантию или поручительство, руб.',guaranteeDocs:'Документы о гарантии или поручительстве',keyRatePercent:'Ключевая ставка, %',deductionRub:'Вычет расходов на гарантию или поручительство, руб.',netFeeRub:'Экосбор после вычета, руб.'});
const cols=(a)=>a.map((key,i)=>({number:i+1,key,label:labels[key]||key}));
const ids=PP741_TABLES[0].columns.slice(0,5).map(x=>x.key);
const packs=PP741_TABLES[1].columns.slice(0,6).map(x=>x.key);
const rate=['baseRubPerTonne','coefficient','rateRubPerTonne','feeRub','note'];
export const PP1990_APP1_TABLES=[
 {table:1,columns:cols([...ids,'feeMassKg',...rate])},
 {table:2,columns:cols([...ids.slice(0,3),'secondaryBaseKg','normPercent','secondaryShare','secondaryDocs','reductionCoefficient','requiredKg','creditedKg','feeMassKg',...rate])},
 {table:3,columns:cols([...packs,'feeMassKg',...rate])}];
const groupTitle=(year,group)=>year>=2026&&year<=2027&&pp2414.groups[group]?.name?
 {groupTitle:'Группа № '+group+' "'+pp2414.groups[group].name+'"'}:{};
const orderTables=tables=>{for(const t of tables){t.rows.sort((a,b)=>a.group-b.group);t.rows.forEach((r,i)=>{r.cells[0].value=String(i+1);});}};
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
   target.rows.push({id:d.id,group:d.group,...groupTitle(year,d.group),sourceRefs:[r.massRowId,d.id],cells:target.columns.map(c=>({...c,value:row[c.key]??null}))});
   sums.set(formId,addMoney(sums.get(formId)||[0n,1n],calculated));
  }
  if(settlement.massDetails.some(d=>!used.has(d.id)))return bad('MISSING_CALCULATION_ROWS');
  for(const t of tables){
   const id='APP1_T'+t.table,forms=settlement.forms.filter(f=>f.id===id);
   if(!t.rows.length){if(forms.length&&readMoney(forms[0].exactGrossKopecks)[0]!==0n)return bad('MISSING_CALCULATION_ROWS');continue;}
   if(forms.length!==1)return bad('FORM_TOTAL_MISSING');
   const f=forms[0],total=sums.get(id),gross=readMoney(f.exactGrossKopecks),offset=[BigInt(f.offsetKopecks),1n],payable=readMoney(f.exactPayableKopecks);
   if(!eq(total,gross)||!eq(subtractMoney(gross,offset),payable))return bad('ADJUSTMENT_FORM_MAPPING_REVIEW');
   t.summary={grossRub:rub(gross),offsetRub:rub(offset),offsetDecisionRefs:[...f.decisionRefs],payableRub:rub(payable)};
  }
 }catch(e){return bad(e.message==='REPORT_PRECISION_REVIEW'?e.message:'INVALID_CALCULATION_VALUES');}
 orderTables(tables);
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
   const lookup=year===2024?historic2024Rate({...r.historicalClassification,group:x.group,table:r.table}):
    lookupRate(rateData,year,x.group,r.tyreEvidence);
   if(lookup.status!=='STAGING_RATE')return bad(lookup.reason,r.massRowId);
   const base=parse(lookup.baseRubPerTonne),k=parse(lookup.coefficient),s=[base[0]*k[0],base[1]*k[1]];
   const fee=[required[0]*s[0]*100n,required[1]*s[1]*1000n];
   if(fee[0]%fee[1]!==0n)return bad('MONEY_ROUNDING_REVIEW',r.massRowId);
   const row={...m,number:String(target.rows.length+1),baseRubPerTonne:decimal(base),coefficient:decimal(k),rateRubPerTonne:decimal(s),feeRub:rub(fee)};
   target.rows.push({id:r.massRowId,group:x.group,...groupTitle(year,x.group),sourceRefs:[r.massRowId],cells:target.columns.map(c=>({...c,value:row[c.key]??null}))});
   sums.set(r.table,addMoney(sums.get(r.table)||[0n,1n],fee));
  }
  if(massReport.tables.flatMap(t=>t.rows).some(r=>!used.has(r.id)))return bad('MISSING_CALCULATION_ROWS');
  for(const t of tables)t.summary={payableRub:rub(sums.get(t.table)||[0n,1n])};
 }catch{return bad('INVALID_CALCULATION_VALUES');}
 orderTables(tables);
 if(attachments.some(a=>!a||!nonempty(a.name)||!nonempty(a.documentId)||a.verified!==true))return bad('ATTACHMENT_UNVERIFIED');
 return {status:'STAGING_REPORT_DRAFT',formId:'PP1990_APP2',organizationId,year,releaseDate:massReport.releaseDate,organization:profile,tables,attachments,source:{edition:'2025-12-30',source},officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
}

// PP1990 app.3: annual import fee. The verified source mapping must come
// from the applicable mass/recycling report; note 4 determines blank columns.
const exports3=['exportKg','exporters','exportDocs'];
const components3=['componentsKg','selfComponentsKg','transferredComponentsKg','componentRecipients','componentDocs','endProductNames','endProductCodes'];
const annualTail=['obligationKg','normPercent','requiredKg','prepaidKg','paymentDocs','creditedKg','feeMassKg',...rate.slice(0,4),'guaranteeFeeRub','guaranteeDocs','keyRatePercent','deductionRub','netFeeRub','note'];
export const PP1990_APP3_TABLES=[
 {table:1,columns:cols(['number','name','tnName','tnved','grossKg',...exports3,...components3,...annualTail])},
 {table:2,columns:cols([...packs,'grossKg',...exports3,...annualTail])}
];
// Footnote 4 and notes 15/18–20 (goods), 38/40–42 (packaging):
// the experiment reports supply the annual mass fields and credited recycling.
function experimentReportSources({organizationId,year,rows,massReport,recyclingReport}){
 const index=(report,formId)=>{
  if(report?.formId!==formId||report.status!=='STAGING_REPORT_DRAFT'||report.organizationId!==organizationId||report.year!==year)throw Error('EXPERIMENT_REPORT_SCOPE');
  const result=new Map();
  for(const table of report.tables)for(const row of table.rows){
   const key=formId==='PP750_APP2'?row.id:row.sourceRefs[0];
   if(!nonempty(key)||result.has(key))throw Error('EXPERIMENT_REPORT_SOURCE_DUPLICATE');
   result.set(key,{row,table:table.table,cells:Object.fromEntries(row.cells.map(c=>[c.key,c.value]))});
  }
  return result;
 };
 const masses=index(massReport,'PP750_APP2');
 const recycling=recyclingReport?index(recyclingReport,'PP750_APP3'):new Map();
 if(rows.length!==masses.size||[...recycling.keys()].some(id=>!masses.has(id)))throw Error('EXPERIMENT_REPORT_ROWS_INCOMPLETE');
 return rows.map(r=>{
  const m=masses.get(r?.sourceRowId),u=recycling.get(r?.sourceRowId);
  if(!m||m.table!==r.table||m.row.group!==r.group||
      u&&(u.table!==m.table||u.row.group!==m.row.group||
       !eq(parse(u.cells.requiredKg),parse(m.cells.remainingObligationKg))))
   throw Error('EXPERIMENT_REPORT_ROW_CONFLICT');
  return {...r,...m.cells,organizationId,year,sourceMappingVerified:true,annualImportAggregationVerified:true,sourceVerified:true,
   sourceMode:'omit_per_note4',note4ApplicabilityVerified:true,recyclingReportVerified:!!u,
   experimentMassReportVerified:true,paymentEvidenceVerified:true,creditedKg:u?.cells.creditedKg??'0',
   recyclingSourceRowId:u?.row.id};
 });
}
export function build1990App3Draft({organizationId,year,organization,calculation,rateData,rows,attachments,massReport,recyclingReport,submissionDate,guaranteeReportDocuments=[],serverEvidenceVerified}={}){
 const profile=reportOrganization(organization,organizationId);
 if(!profile||!profile.roles.includes('importer')||serverEvidenceVerified!==true||![2024,2025,2026,2027].includes(year)||calculation?.status!=='STAGING_BLOCK2_BUNDLE'||calculation.organizationId!==organizationId||calculation.year!==year||!Array.isArray(rows)||!rows.length||!Array.isArray(attachments))return bad('REPORT_CONTEXT_REQUIRED');
 const applicableEdition=submissionDate===undefined?null:annualImportReportEdition({year,submissionDate});
 if(submissionDate!==undefined&&!applicableEdition)return bad('PP1990_APPLICABLE_EDITION_REQUIRED');
 const settlement=calculation.results?.settlement;
 if(!settlement||settlement.moneyRoundingReviewRequired===true)return bad('MONEY_ROUNDING_REVIEW');
 if(massReport!==undefined||recyclingReport!==undefined){
  try{rows=experimentReportSources({organizationId,year,rows,massReport,recyclingReport});}
  catch(e){return bad(e.message.startsWith('EXPERIMENT_REPORT_')?e.message:'EXPERIMENT_REPORT_ROW_CONFLICT');}
 }
 if(rows.some(r=>!r))return bad('IMPORT_SOURCE_MAPPING_REQUIRED');
 const grouped=mapGuaranteeReport({organizationId,year,claims:calculation.results.guaranteeClaims||[],documents:guaranteeReportDocuments,rows});
 if(grouped.status!=='STAGING')return bad(grouped.reason);
 const tables=PP1990_APP3_TABLES.map(t=>({...t,rows:[]}));
 const ids=new Set(),sources=new Set(),sums=new Map();
 const usedSecurityIds=new Set(guaranteeReportDocuments.map(d=>d.id));
 try{
  for(let r of rows){
   if(!r||!nonempty(r.calculationRowId)||ids.has(r.calculationRowId)||!nonempty(r.sourceRowId)||sources.has(r.sourceRowId)||r.organizationId!==organizationId||r.year!==year||r.sourceMappingVerified!==true||r.annualImportAggregationVerified!==true||r.sourceVerified!==true||!nonempty(r.name)||!Number.isInteger(r.group)||![1,2].includes(r.table)||!['mass_fields','omit_per_note4'].includes(r.sourceMode))return bad('IMPORT_SOURCE_MAPPING_REQUIRED',r?.calculationRowId);
   if(applicableEdition&&r.sourceMode!=='omit_per_note4')return bad('NOTE4_SOURCE_REQUIRED',r.calculationRowId);
   ids.add(r.calculationRowId);sources.add(r.sourceRowId);
   if(r.table===1&&(!nonempty(r.tnName)||!nonempty(r.tnved))||r.table===2&&![r.materialLetter,r.materialCode,r.okpd,r.tnved].some(nonempty))return bad('PRODUCT_IDENTITY_REQUIRED',r.calculationRowId);
   const detail=settlement.details.filter(d=>d.id===r.calculationRowId);
   if(detail.length!==1||detail[0].status!=='STAGING_CALCULATION')return bad('EXPERIMENT_CALCULATION_REQUIRED',r.calculationRowId);
   const d=detail[0],target=tables.find(t=>t.table===r.table);
   const obligation=parse(r.obligationKg),norm=parse(r.normPercent),required=parse(r.requiredKg);
   if(!Number.isInteger(r.normPercent)||r.normPercent<0||r.normPercent>100||!eq(required,[obligation[0]*norm[0],obligation[1]*norm[1]*100n]))return bad('NORMATIVE_MASS_CONFLICT',r.calculationRowId);
   if(r.sourceMode==='mass_fields'){
    const gross=parse(r.grossKg),exp=parse(r.exportKg),comp=r.table===1?parse(r.componentsKg):[0n,1n];
    if(!eq(subtractMoney(subtractMoney(gross,exp),comp),obligation))return bad('IMPORT_MASS_BALANCE',r.calculationRowId);
    if(exp[0]>0n&&(!nonempty(r.exporters)||!nonempty(r.exportDocs)||r.exportEvidenceVerified!==true))return bad('EXPORT_EVIDENCE_REQUIRED',r.calculationRowId);
    if(r.table===1&&(!eq(addMoney(parse(r.selfComponentsKg),parse(r.transferredComponentsKg)),comp)||comp[0]>0n&&(!nonempty(r.endProductNames)||!nonempty(r.endProductCodes)||r.componentEvidenceVerified!==true)||parse(r.transferredComponentsKg)[0]>0n&&(!nonempty(r.componentRecipients)||!nonempty(r.componentDocs))))return bad('COMPONENT_EVIDENCE_REQUIRED',r.calculationRowId);
   }else if(r.note4ApplicabilityVerified!==true||r.recyclingReportVerified!==true&&r.experimentMassReportVerified!==true)return bad('NOTE4_SOURCE_REQUIRED',r.calculationRowId);
   const security=r.securityDocument;
   if(security!==undefined){
    if(!security||!nonempty(security.id)||usedSecurityIds.has(security.id)||
        security.organizationId!==organizationId||security.year!==year||security.rowId!==r.calculationRowId||
        security.verified!==true||security.financialLedgerVerified!==true||
        !['bank_guarantee','surety'].includes(security.kind)||!nonempty(security.reference)||
        !Number.isSafeInteger(security.feeKopecks)||security.feeKopecks<0||
        !Number.isSafeInteger(security.rateBasisPoints)||security.rateBasisPoints<0||
        grouped.byRow.has(r.calculationRowId))return bad('GUARANTEE_REPORT_DOCUMENT',r.calculationRowId);
    usedSecurityIds.add(security.id);
    r={...r,securityScope:'single_position',guaranteeFeeKopecks:security.feeKopecks,
     keyRateBasisPoints:security.rateBasisPoints,guaranteeDocs:security.reference,guaranteeEvidenceVerified:true};
   }
   const lookup=year===2024?historic2024Rate({...r.historicalClassification,group:r.group,table:r.table}):
    lookupRate(rateData,year,r.group,r.tyreEvidence);
   if(lookup.status!=='STAGING_RATE')return bad(lookup.reason,r.calculationRowId);
   const base=parse(lookup.baseRubPerTonne),k=parse(lookup.coefficient),s=[base[0]*k[0],base[1]*k[1]];
   if(s[0]*100n%s[1]!==0n||s[0]*100n/s[1]>BigInt(Number.MAX_SAFE_INTEGER))return bad('RATE_PRECISION_REVIEW',r.calculationRowId);
   const p=experimentFee1990({requiredKg:r.requiredKg,prepaidKg:r.prepaidKg,creditedKg:r.creditedKg,rateKopecksPerTonne:Number(s[0]*100n/s[1]),guaranteeFeeKopecks:r.guaranteeFeeKopecks,keyRateBasisPoints:r.keyRateBasisPoints,securityScope:r.securityScope,verified:true});
   if(p.status!=='STAGING_CALCULATION'||!eq(readMoney(p.gross),readMoney(d.gross))||!eq(readMoney(p.deduction),readMoney(d.deduction))||!eq(readMoney(p.feeAfterDeduction),readMoney(d.feeAfterDeduction))||p.remainingKgExact!==d.remainingKgExact)return bad('EXPERIMENT_CALCULATION_CONFLICT',r.calculationRowId);
   if(parse(r.prepaidKg)[0]>0n&&(!nonempty(r.paymentDocs)||r.paymentEvidenceVerified!==true))return bad('PAYMENT_EVIDENCE_REQUIRED',r.calculationRowId);
   if(parse(r.creditedKg)[0]>0n&&r.recyclingReportVerified!==true)return bad('RECYCLING_REPORT_REQUIRED',r.calculationRowId);
   if((r.guaranteeFeeKopecks||0)>0&&(!nonempty(r.guaranteeDocs)||r.guaranteeEvidenceVerified!==true))return bad('GUARANTEE_EVIDENCE_REQUIRED',r.calculationRowId);
   const row={...r,number:String(target.rows.length+1),feeMassKg:p.remainingKgExact,baseRubPerTonne:decimal(base),coefficient:decimal(k),rateRubPerTonne:decimal(s),feeRub:rub(readMoney(p.gross)),guaranteeFeeRub:rub([BigInt(r.guaranteeFeeKopecks||0),1n]),keyRatePercent:decimal([BigInt(r.keyRateBasisPoints||0),100n]),deductionRub:rub(readMoney(p.deduction)),netFeeRub:rub(readMoney(p.feeAfterDeduction))};
   let net=readMoney(p.feeAfterDeduction),continuationRows=[];
   const mapped=grouped.byRow.get(r.calculationRowId);
   if(mapped){
    if((r.guaranteeFeeKopecks||0)!==0||r.guaranteeDocs||readMoney(p.deduction)[0]!==0n)return bad('GROUP_GUARANTEE_DUPLICATE_EXPENSE',r.calculationRowId);
    net=subtractMoney(readMoney(p.gross),mapped.deduction);
    row.deductionRub=rub(mapped.deduction);row.netFeeRub=rub(net);
    const lineValues=g=>({guaranteeFeeRub:rub([BigInt(g.feeKopecks),1n]),guaranteeDocs:g.reference,keyRatePercent:decimal([BigInt(g.rateBasisPoints),100n])});
    Object.assign(row,mapped.lines.length?lineValues(mapped.lines[0]):{guaranteeFeeRub:null,guaranteeDocs:null,keyRatePercent:null});
    continuationRows=mapped.lines.slice(1).map(g=>({id:'security:'+g.id,values:lineValues(g)}));
   }
   if(r.sourceMode==='omit_per_note4')for(const key of ['grossKg',...exports3,...components3])row[key]=null;
   target.rows.push({id:r.calculationRowId,group:r.group,...groupTitle(year,r.group),sourceRefs:[...new Set([r.sourceRowId,r.recyclingSourceRowId,r.calculationRowId,security?.id].filter(Boolean))],cells:target.columns.map(c=>({...c,value:row[c.key]??null})),continuationRows});
   sums.set(r.table,addMoney(sums.get(r.table)||[0n,1n],net));
  }
  if(settlement.details.some(d=>d.status==='STAGING_CALCULATION'&&!ids.has(d.id)))return bad('MISSING_CALCULATION_ROWS');
  for(const t of tables){
   const forms=settlement.forms.filter(f=>f.id==='APP3_T'+t.table);
   if(!t.rows.length){if(forms.length&&readMoney(forms[0].exactGrossKopecks)[0]!==0n)return bad('MISSING_CALCULATION_ROWS');continue;}
   if(forms.length!==1)return bad('FORM_TOTAL_MISSING');
   const f=forms[0],gross=readMoney(f.exactGrossKopecks),offset=[BigInt(f.offsetKopecks),1n],payable=readMoney(f.exactPayableKopecks);
   if(!eq(sums.get(t.table),gross)||!eq(subtractMoney(gross,offset),payable))return bad('ADJUSTMENT_FORM_MAPPING_REVIEW');
   t.summary={grossRub:rub(gross),offsetRub:rub(offset),offsetDecisionRefs:[...f.decisionRefs],payableRub:rub(payable)};
  }
 }catch{return bad('INVALID_CALCULATION_VALUES');}
 orderTables(tables);
 if(attachments.some(a=>!a||!nonempty(a.name)||!nonempty(a.documentId)||a.verified!==true))return bad('ATTACHMENT_UNVERIFIED');
 return {status:'STAGING_REPORT_DRAFT',formId:'PP1990_APP3',organizationId,year,organization:profile,tables,attachments,source:{edition:'2025-12-30',source},officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
}
