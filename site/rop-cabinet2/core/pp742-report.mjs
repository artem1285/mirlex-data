import pp2414 from '../../../rop-2414.json' with {type:'json'};
import pp742Form from '../data/pp742-form.v2026-05-30.json' with {type:'json'};
import {recyclerReportLines} from './recycler-report-lines.mjs';
// PP742 edition 30.05.2026, section II. Indexed internal draft columns,
// not a certified reproduction of the signed form.
import {reportOrganization} from './report-organization.mjs';
import {PP741_TABLES} from './pp741-report.mjs';
export const PP742_SOURCE=Object.freeze({edition:pp742Form.edition,source:'https://rpn.gov.ru/upload/iblock/aec/dmff46lqqtvpu1umnalo3a3lbd9pzpqn/Postanovlenie-Pravitelstva-RF-ot-31.05.2024-N-742-_red.-ot.pdf',legalReleaseAllowed:false});
const keys=(table,n)=>PP741_TABLES.find(t=>t.id===table).columns.slice(0,n).map(c=>[c.key,c.label]);
const required=[['requiredKg','Масса с учётом норматива, кг']];
const recycling=[['currentKg','Утилизировано всего, кг'],['registryNumber','Номер записи утилизатора'],['selfRecycledKg','Самостоятельно, кг'],['contractRecycledKg','Другими лицами, кг'],['outputName','Наименование продукции'],['outputOkpd','ОКПД 2 продукции'],['outputKg','Масса продукции, кг'],['actRefs','Реквизиты актов'],['contractRefs','Реквизиты договоров']];
const tail=[['priorKg','Превышение норматива прошлого периода, кг'],['creditedKg','Зачтено, кг'],['futureKg','Превышение текущего периода, кг'],['feeMassKg','Масса для экосбора, кг'],['note','Примечание']];
const secondary=[...keys('741:1:1',3),['obligationKg','Масса без норматива, кг'],['secondaryName','Вторичное сырьё'],['secondaryCode','Код вторичного сырья'],['secondaryKg','Масса вторичного сырья, кг'],['secondaryDocs','Документы о вторсырье'],['secondaryShare','Доля вторсырья'],['normPercent','Норматив, %'],['originalRequiredKg','Масса с нормативом, кг'],['coefficient','Понижающий коэффициент'],['adjustedNormPercent','Норматив с коэффициентом'],['requiredKg','Масса с нормативом и коэффициентом, кг']];
const imported=[...keys('741:2:1',5),...PP741_TABLES[0].columns.slice(10,14).map(c=>[c.key,c.label]),...PP741_TABLES[0].columns.slice(14,21).map(c=>[c.key,c.label]),...PP741_TABLES[0].columns.slice(30,33).map(c=>[c.key,c.label])];
function t(appendix,table,cols){
 const id='742:'+appendix+':'+table;
 const headings=pp742Form.tables[id];
 if(headings?.length!==cols.length)throw Error('PP742_COLUMN_COUNT_MISMATCH');
 return Object.freeze({id,appendix,table,columns:Object.freeze(cols.map(([key,label],i)=>
  Object.freeze({number:i+1,key,label,statutoryHeading:headings[i]})))});
}
export const PP742_TABLES=Object.freeze([t(1,1,[...keys('741:1:1',5),...required,...recycling,...tail]),t(1,2,[...secondary,...recycling,...tail]),t(1,3,[...keys('741:1:2',6),...required,...recycling,...tail]),t(2,1,[...imported,...recycling,...tail]),t(2,2,[...keys('741:1:2',14),...recycling,...tail])]);
const text=x=>typeof x==='string'&&x.trim().length>0;
const fail=(reason,rowId=null)=>({status:'BLOCKED',reason,rowId,officialReportAllowed:false,canFileWithAuthority:false});
function mass(x){
 if(typeof x!=='string'||!/^\d{1,20}(?:\.\d{1,12})?$/.test(x))throw Error('INVALID_MASS');
 const [w,f='']=x.split('.');return [BigInt(w+f),10n**BigInt(f.length)];
}
function read(x){
 if(!x||!/^\d{1,100}$/.test(x.numerator)||!/^\d{1,100}$/.test(x.denominator)||BigInt(x.denominator)===0n)throw Error('INVALID_EXACT_VALUE');
 return [BigInt(x.numerator),BigInt(x.denominator)];
}
const eq=([a,b],[c,d])=>a*d===b*c;
const add=([a,b],[c,d])=>[a*d+c*b,b*d];
const sub=([a,b],[c,d])=>[a*d-c*b,b*d];
const min=(a,b)=>a[0]*b[1]<=b[0]*a[1]?a:b;
const zero=[0n,1n];
const max=(a,b)=>a[0]*b[1]>=b[0]*a[1]?a:b;
function format([n,d]){
 let q=n/d,r=n%d,s=q.toString();if(!r)return s;s+='.';
 const seen=new Set();while(r){if(seen.has(r)||seen.size>=24)throw Error('FRACTIONAL_REPORT_PRECISION_REVIEW');seen.add(r);r*=10n;s+=(r/d).toString();r%=d;}
 return s;
}
export function build742Draft({organizationId,year,appendix,organization,massReport,rows,calculation,attachments,signatory,serverEvidenceVerified}={}){
 const profile=reportOrganization(organization,organizationId);
 if(!profile||serverEvidenceVerified!==true||!Number.isInteger(year)||year<2026||year>2030||![1,2].includes(appendix)||!Array.isArray(rows)||!rows.length||!Array.isArray(attachments))return fail('REPORT_CONTEXT_REQUIRED');
 if(appendix===2&&year<2028)return fail('APPENDIX2_SUSPENDED_UNTIL_2028');
 if(appendix===1&&(massReport?.status!=='STAGING_REPORT_DRAFT'||massReport.formId!=='PP741_APP1'||massReport.organizationId!==organizationId||massReport.year!==year||calculation?.status!=='STAGING_BLOCK2_BUNDLE'||calculation.organizationId!==organizationId||calculation.year!==year))return fail('SOURCE_REPORT_OR_CALCULATION_REQUIRED');
 const tables=PP742_TABLES.filter(x=>x.appendix===appendix).map(x=>({...x,rows:[]}));
 const used=new Set(),sourceUsed=new Set(),usedAllocations=new Set(),usedCalculationRows=new Set(),usedImportDocuments=new Set();
 for(const r of rows){
  if(!r||!text(r.id)||used.has(r.id)||r.organizationId!==organizationId||r.year!==year||r.sourceVerified!==true||r.recyclingEvidenceVerified!==true||!text(r.massRowId)||sourceUsed.has(r.massRowId))return fail('ROW_SCOPE_OR_DUPLICATE',r?.id);
  used.add(r.id);sourceUsed.add(r.massRowId);
  let row,table,requiredMass,detail;
  try{
   if(appendix===1){
    const hits=massReport.tables.flatMap(t=>t.rows.filter(x=>x.id===r.massRowId).map(x=>({t,x})));
    if(hits.length!==1)return fail('SOURCE_MASS_ROW_REQUIRED',r.id);
    const {t,x}=hits[0],source=Object.fromEntries(x.cells.map(c=>[c.key,c.value]));
    if(r.group!==x.group)return fail('SOURCE_GROUP_CONFLICT',r.id);
    const matches=calculation.results?.settlement?.details?.filter(d=>d.id===r.calculationRowId)||[];
    const masses=calculation.results?.settlement?.massDetails?.filter(d=>d.id===r.calculationRowId)||[];
    if(usedCalculationRows.has(r.calculationRowId))return fail('CALCULATION_ROW_REUSED',r.id);
    if(matches.length!==1||masses.length!==1)return fail('CALCULATION_ROW_REQUIRED',r.id);
    usedCalculationRows.add(r.calculationRowId);
    detail=matches[0];const md=masses[0];
    if(md.priorExportReductionGrams!=='0')return fail('HISTORICAL_EXPORT_FORM_MAPPING_REVIEW',r.id);
    const secondary=md.secondaryFields;
    table=t.table===2?3:secondary?2:1;
    if(r.table!==table||detail.group!==r.group)return fail('FORM_ROUTE_CONFLICT',r.id);
    row={...source};
    requiredMass=read(detail.requiredKgExact);
    if(secondary){
     if(!eq(mass(source.obligationKg),mass(secondary.baseKg))||!eq(mass(source.requiredKg),read(secondary.originalRequiredKg))||!eq(requiredMass,read(secondary.adjustedRequiredKg))||!text(r.secondaryName)||!text(r.secondaryCode)||!text(r.secondaryKg)||!text(source.secondaryDocs)||r.secondaryMappingVerified!==true)return fail('SECONDARY_REPORT_MAPPING_REQUIRED',r.id);
     Object.assign(row,{secondaryName:r.secondaryName,secondaryCode:r.secondaryCode,secondaryKg:r.secondaryKg,originalRequiredKg:format(read(secondary.originalRequiredKg)),coefficient:format(read(secondary.coefficient)),adjustedNormPercent:format(read(secondary.adjustedNormPercent))});
    }else if(!eq(requiredMass,mass(source.requiredKg)))return fail('NORMATIVE_MASS_CONFLICT',r.id);
   }else{
    // Prospective route, only from verified annual aggregation of PP741 app.2.
    if(r.annualImportAggregationVerified!==true||r.origin!=='import_non_eaeu'||![1,2].includes(r.table)||!r.importMassFields||!Number.isInteger(r.group))return fail('IMPORT_AGGREGATION_REQUIRED',r.id);
    // Source-document identifiers are required for an auditable prospective annual aggregate.
    // Never trust a boolean aggregation flag without unique, organization-owned source evidence.
    if(r.sourceDocumentOwnershipVerified!==true||!Array.isArray(r.importSourceDocumentIds)||!r.importSourceDocumentIds.length||r.importSourceDocumentIds.some(x=>typeof x!=='string'||!/^[A-Za-z0-9._:-]{1,160}$/.test(x))||new Set(r.importSourceDocumentIds).size!==r.importSourceDocumentIds.length)return fail('IMPORT_SOURCE_DOCUMENTS_REQUIRED',r.id);
    if(r.importSourceDocumentIds.some(x=>usedImportDocuments.has(x)))return fail('IMPORT_SOURCE_DOCUMENT_REUSED',r.id);
    for(const x of r.importSourceDocumentIds)usedImportDocuments.add(x);
    table=r.table;row={...r.importMassFields};
    if(!text(row.name)||table===1&&(!text(row.tnved)||!text(row.tnName))||table===2&&![row.materialLetter,row.materialCode,row.okpd,row.tnved].some(text))return fail('IMPORT_IDENTITY_REQUIRED',r.id);
    const gross=mass(row.grossKg),exp=mass(row.exportKg),priorExp=mass(row.priorExportKg),comp=table===1?mass(row.componentsKg):zero,ob=sub(sub(gross,exp),comp);
    if(ob[0]<0n||!Number.isInteger(row.normPercent)||row.normPercent<0||row.normPercent>100)return fail('IMPORT_MASS_CONTROL',r.id);
    if(priorExp[0]>0n&&r.priorExportFeePaidVerified!==true)return fail('PRIOR_EXPORT_FEE_EVIDENCE_REQUIRED',r.id);
    if((exp[0]>0n||priorExp[0]>0n)&&(!text(row.exportDocs)||!text(row.exporters)||r.exportEvidenceVerified!==true))return fail('EXPORT_EVIDENCE_REQUIRED',r.id);
    if(exp[0]>0n&&comp[0]>0n&&r.disjointMassVerified!==true)return fail('DEDUCTION_OVERLAP_UNVERIFIED',r.id);
    if(table===1&&(!eq(add(mass(row.selfComponentsKg),mass(row.transferredComponentsKg)),comp)||comp[0]>0n&&(!text(row.endProductNames)||!text(row.endProductCodes))))return fail('COMPONENT_CONTROL',r.id);
    if(table===1&&mass(row.transferredComponentsKg)[0]>0n&&
       (!text(row.componentRecipients)||!text(row.componentDocs)))return fail('COMPONENT_TRANSFER_DOCUMENTS_REQUIRED',r.id);
    row.obligationKg=format(ob);requiredMass=[ob[0]*BigInt(row.normPercent),ob[1]*100n];
   }
   const current=mass(r.currentKg),prior=mass(r.priorKg),self=mass(r.selfRecycledKg),contract=mass(r.contractRecycledKg);
   if(!eq(add(self,contract),current)||prior[0]>0n&&r.priorReportVerified!==true)return fail('RECYCLING_MASS_CONTROL',r.id);
   if(r.recyclerLines===undefined&&current[0]>0n&&(!text(r.registryNumber)||!text(r.actRefs)||!text(r.outputName)||!text(r.outputOkpd)||mass(r.outputKg)[0]===0n||contract[0]>0n&&!text(r.contractRefs)))return fail('RECYCLING_DOCUMENTS_REQUIRED',r.id);
   const credit=min(add(current,prior),requiredMass),future=max(sub(current,appendix===1&&table===2?mass(row.originalRequiredKg):requiredMass),zero),fee=sub(requiredMass,credit);
   if(detail&&(!eq(credit,read(detail.creditedKgExact))||!eq(future,read(detail.nextYearCandidateKgExact))||!eq(fee,read(detail.feeMassKgExact))))return fail('CALCULATION_MASS_CONFLICT',r.id);
   const target=tables.find(t=>t.table===table);
   Object.assign(row,{number:String(target.rows.length+1),requiredKg:format(requiredMass),currentKg:r.currentKg,priorKg:r.priorKg,selfRecycledKg:r.selfRecycledKg,contractRecycledKg:r.contractRecycledKg,creditedKg:format(credit),futureKg:format(future),feeMassKg:format(fee),registryNumber:r.registryNumber,outputName:r.outputName,outputOkpd:r.outputOkpd,outputKg:r.outputKg,actRefs:r.actRefs,contractRefs:r.contractRefs,note:r.note});
   let continuationRows=[],allocationIds=[];
   if(r.recyclerLines!==undefined){
    const mapped=recyclerReportLines({organizationId,year,obligationId:r.calculationRowId||r.massRowId,group:r.group,currentKg:r.currentKg,selfRecycledKg:r.selfRecycledKg,contractRecycledKg:r.contractRecycledKg,lines:r.recyclerLines,usedAllocations});
    if(mapped.status!=='STAGING')return fail(mapped.reason,r.id);
    Object.assign(row,mapped.first);continuationRows=mapped.continuationRows;allocationIds=mapped.allocationIds;
   }
   const cells=target.columns.map(c=>({number:c.number,key:c.key,value:row[c.key]??null}));
   if(cells.some(c=>c.value!==null&&!['string','number'].includes(typeof c.value)))return fail('INVALID_CELL',r.id);
   const groupName=year<=2027?pp2414.groups[r.group]?.name:null;
   target.rows.push({id:r.id,group:r.group,...(groupName?{groupTitle:'Группа № '+r.group+' \"'+groupName+'\"'}:{}),sourceRefs:[r.massRowId],cells,continuationRows,allocationIds});
  }catch(e){return fail(e.message==='FRACTIONAL_REPORT_PRECISION_REVIEW'?e.message:'INVALID_REPORT_MASS',r.id);}
 }
 for(const table of tables){table.rows.sort((a,b)=>a.group-b.group);table.rows.forEach((row,index)=>{row.cells[0].value=String(index+1);});}
 if(signatory!=null&&(!text(signatory.name)||!/^\d{4}-\d{2}-\d{2}$/.test(signatory.date??'')||
    !Number.isFinite(Date.parse(signatory.date))||new Date(signatory.date).toISOString().slice(0,10)!==signatory.date))
  return fail('SIGNATORY_FIELDS_INVALID');
 if(attachments.some(a=>!a||!text(a.name)||!text(a.documentId)||a.verified!==true))return fail('ATTACHMENT_UNVERIFIED');
 return {status:'STAGING_REPORT_DRAFT',formId:'PP742_APP'+appendix,organizationId,year,organization:profile,title:'Отчетность о выполнении самостоятельной утилизации отходов от использования товаров',
  ...(signatory==null?{}:{signatory:{name:signatory.name,date:signatory.date}}),source:PP742_SOURCE,tables,attachments,footnotes:structuredClone(pp742Form.footnotes[appendix]),officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
}
