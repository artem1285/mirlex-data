import {reportOrganization} from './report-organization.mjs';
import {aggregateMass,massGrams} from './mass-rounding.mjs';
import {experiment750} from './experiment-core.mjs';
import pp2414 from '../../../rop-2414.json' with {type:'json'};
import pp2394 from '../data/pp2394-original.staging.json' with {type:'json'};
import pp741Form from '../data/pp741-form.v2026-05-30.json' with {type:'json'};
// PP741 appendices 1 and 2, section II. Indexed columns are transcribed
// from supplied forms and RPN consolidated edition 30.05.2026.
// Internal draft with source headings for export and stable field keys.
export const PP741_SOURCE=Object.freeze({
 edition:pp741Form.edition,source:'https://rpn.gov.ru/upload/iblock/40c/irwfaerra5afqsr7vje8w68xg6k5cr04/Postanovlenie-Pravitelstva-RF-ot-31.05.2024-N-741-_red.-ot.pdf',
 amendment:'650 от 30.05.2026',legalReleaseAllowed:false
});
function t(id,appendix,table,columns){
 const headings=pp741Form.tables[id];
 if(headings?.length!==columns.length)throw new Error('PP741_COLUMN_COUNT_MISMATCH');
 return Object.freeze({id,appendix,table,columns:Object.freeze(columns.map(([key,label],i)=>
  Object.freeze({number:i+1,key,label,statutoryHeading:headings[i]})
 ))});
}
export const PP741_TABLES=Object.freeze([
 t('741:1:1',1,1,[
 ['number','№ п/п'],['name','Наименование товара'],['okpd','ОКПД 2'],['tnName','Наименование позиции ТН ВЭД ЕАЭС'],['tnved','ТН ВЭД ЕАЭС'],
 ['grossKg','Масса товара всего, кг'],['defectiveKg','Масса брака, кг'],['secondaryProductKg','Масса продукции из вторсырья, кг'],['secondaryShare','Доля вторсырья'],['secondaryDocs','Документы о вторсырье'],
 ['exportKg','Вывоз текущего периода, кг'],['priorExportKg','Вывоз товара прошлых периодов с уплаченным экосбором, кг'],['exporters','Лица, осуществившие вывоз'],['exportDocs','Документы вывоза'],
 ['componentsKg','Масса товара для использования как сырьё и комплектующие, кг'],['selfComponentsKg','Использовано самостоятельно, кг'],['transferredComponentsKg','Передано другим лицам, кг'],['componentRecipients','Получатели товара'],['componentDocs','Документы передачи'],['endProductNames','Наименования конечной продукции'],['endProductCodes','Коды конечной продукции'],
 ['inputName','Иной используемый товар: наименование ОКПД 2'],['inputOkpd','Иной используемый товар: код ОКПД 2'],['inputTnName','Иной используемый товар: наименование ТН ВЭД'],['inputTnved','Иной используемый товар: код ТН ВЭД'],
 ['inputKg','Масса используемого товара всего, кг'],['ownInputKg','Собственный используемый товар, кг'],['receivedInputKg','Принятый от других лиц товар, кг'],['inputSuppliers','Поставщики используемого товара'],['inputDocs','Документы приёма'],
 ['obligationKg','Масса, в отношении которой возникает обязанность утилизации, кг'],['normPercent','Норматив, %'],['requiredKg','Масса с учётом норматива, кг'],['note','Примечание']]),
 t('741:1:2',1,2,[['number','№ п/п'],['name','Наименование упаковки'],['materialLetter','Буквенное обозначение материала'],['materialCode','Цифровой код материала'],['okpd','ОКПД 2'],['tnved','ТН ВЭД ЕАЭС'],['grossKg','Масса упаковки ввезённых товаров, кг'],['exportKg','Вывоз текущего периода, кг'],['priorExportKg','Вывоз упаковки прошлых периодов с уплаченным экосбором, кг'],['exporters','Лица, осуществившие вывоз'],['exportDocs','Документы вывоза'],['obligationKg','Масса упаковки, в отношении которой возникает обязанность, кг'],['normPercent','Норматив, %'],['requiredKg','Масса с учётом норматива, кг'],['note','Примечание']]),
 t('741:2:1',2,1,[['number','№ п/п'],['name','Наименование товара, упаковки'],['tnName','Наименование позиции ТН ВЭД ЕАЭС'],['tnved','ТН ВЭД ЕАЭС'],['grossKg','Масса ввезённого товара, упаковки, кг'],['normPercent','Норматив, %'],['requiredKg','Масса с учётом норматива, кг'],['note','Примечание']]),
 t('741:2:2',2,2,[['number','№ п/п'],['name','Наименование упаковки'],['materialLetter','Буквенное обозначение материала'],['materialCode','Цифровой код материала'],['okpd','ОКПД 2'],['tnved','ТН ВЭД ЕАЭС'],['grossKg','Масса упаковки ввезённых товаров, кг'],['normPercent','Норматив, %'],['requiredKg','Масса с учётом норматива, кг'],['note','Примечание']])
]);
const text=x=>typeof x==='string'&&x.trim().length>0;
const int=x=>typeof x==='string'&&/^\d{1,20}$/.test(x);
const exact=(n,d=100n)=>{const a=n/d,b=n%d;return b===0n?a.toString():a+'.'+b.toString().padStart(2,'0').replace(/0+$/,'');};
const fail=(reason,rowId=null)=>({status:'BLOCKED',reason,rowId,officialReportAllowed:false});
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const annualMassFields=['grossKg','exportKg','priorExportKg'];
const productMassFields=['componentsKg','defectiveKg','secondaryProductKg','selfComponentsKg',
 'transferredComponentsKg','inputKg','ownInputKg','receivedInputKg'];

const massFields=(row,appendix)=>appendix===2?['grossKg']:row.table===1?[...annualMassFields,...productMassFields]:annualMassFields;

export function validate741MassMapping(row,appendix){
 const map=row.massEntryMapping;
 const allowed=massFields(row,appendix);
 if(map?.mappingVerified!==true||map.reportForm!=='741:'+appendix||map.reportTable!==String(row.table)||
  !text(map.reportRowKey)||!map.fields||!Object.hasOwn(map.fields,'grossKg')||
  Object.entries(map.fields).some(([field,source])=>!allowed.includes(field)||!text(source)))
  return 'MASS_ROUNDING_MAPPING_REQUIRED';
 for(const field of allowed){
  if(row[field]!=null&&!Object.hasOwn(map.fields,field)){
   if(massGrams(row[field],'kg')!==0n)return 'MASS_SOURCE_MAPPING_INCOMPLETE';
  }
 }
 return null;
}

export function build741Draft({organizationId,year,appendix,releaseDate,importDate,organization,rows,attachments,signatory,massEntries,serverEvidenceVerified}={}){
 if(!text(organizationId)||!Number.isInteger(year)||year<2026||year>2030||![1,2].includes(appendix)||serverEvidenceVerified!==true||!organization||organization.id!==organizationId||!text(organization.name)||!/^\d{10}(?:\d{2})?$/.test(organization.inn||'')||!Array.isArray(rows)||!rows.length||!Array.isArray(attachments))return fail('REPORT_CONTEXT_REQUIRED');
 const profile=reportOrganization(organization,organizationId);
 if(!profile)return fail('ORGANIZATION_FIELDS_REQUIRED');
 if(appendix===2&&(!date(releaseDate)||Number(releaseDate.slice(0,4))!==year))return fail('RELEASE_DATE_REQUIRED');
 if(appendix===2&&importDate!=null&&!date(importDate))
  return fail('IMPORT_DATE_INVALID');
 // Aggregate primary documents within the annual report or one customs release.
 const reportForm='741:'+appendix;
 const sources=new Map();
 if(massEntries!==undefined){
  if(!Array.isArray(massEntries)||massEntries.some(entry=>
   entry?.organizationId!==organizationId||entry.year!==year||entry.reportForm!==reportForm||
   (appendix===2&&entry.releaseDate!==releaseDate)
  ))return fail('MASS_SOURCE_SCOPE');
  const aggregation=aggregateMass(massEntries);
  if(aggregation.status!=='STAGING')return fail(aggregation.reason);
  for(const entry of aggregation.rows)sources.set(JSON.stringify(entry.key.slice(3)),entry);
 }
 const tables=PP741_TABLES.filter(x=>x.appendix===appendix).map(x=>({...x,rows:[]}));
 const ids=new Set();
 for(let r of rows){
  const exactMass=new Map();
  if(r?.massEntryMapping!==undefined){
   const map=r.massEntryMapping;
   let mappingError;
   try{mappingError=validate741MassMapping(r,appendix);}catch{return fail('INVALID_MASS',r.id);}
   if(mappingError)return fail(mappingError,r.id);
   r={...r};
   for(const field of massFields(r,appendix)){
    if(r[field]!=null&&!Object.hasOwn(map.fields,field))r[field]='0';
   }
   for(const [field,sourceField] of Object.entries(map.fields)){
    const key=JSON.stringify([map.reportTable,map.reportRowKey,sourceField]);
    if(!sources.has(key))return fail('MASS_SOURCE_MISSING_OR_REUSED',r.id);
    const {roundedKg,exactGrams}=sources.get(key);
    exactMass.set(field,BigInt(exactGrams));
    if(r[field]!=null){
     let supplied;
     try{supplied=massGrams(r[field],'kg');}catch{return fail('INVALID_MASS',r.id);}
     if(supplied!==BigInt(exactGrams)&&r[field]!==roundedKg)return fail('ROUNDED_MASS_INPUT_CONFLICT',r.id);
    }
    r[field]=roundedKg;
    sources.delete(key);
   }
   if(appendix===1){
    const grams=field=>exactMass.get(field)??0n;
    const exported=grams('exportKg');
    const components=r.table===1?grams('componentsKg'):0n;
    const gross=grams('grossKg');
    if(exported+components>gross)return fail('NEGATIVE_OBLIGATION',r.id);
    if(exported>0n&&components>0n&&r.disjointMassVerified!==true)
     return fail('DEDUCTION_OVERLAP_UNVERIFIED',r.id);
    if(r.table===1&&(grams('defectiveKg')>gross||grams('secondaryProductKg')>gross||
       grams('selfComponentsKg')+grams('transferredComponentsKg')!==components||
       grams('ownInputKg')+grams('receivedInputKg')!==grams('inputKg')))
     return fail('MASS_CONTROL_MISMATCH',r.id);
   }
  }
  if(!r||!text(r.id)||ids.has(r.id)||r.organizationId!==organizationId||r.year!==year||r.sourceVerified!==true||r.classificationVerified!==true||!text(r.name)||!Number.isInteger(r.group)||r.group<1||!int(r.grossKg)||!Number.isInteger(r.normPercent)||r.normPercent<0||r.normPercent>100)return fail('ROW_REQUIRED_FIELDS',r?.id);
  ids.add(r.id);
  if(![1,2].includes(r.table)||!['production_rf','import_eaeu','import_non_eaeu'].includes(r.origin))return fail('ROW_ROUTE_REQUIRED',r.id);
  if(r.table===2&&(r.origin==='production_rf'||![r.materialLetter,r.materialCode,r.okpd,r.tnved].some(text)))return fail('PACKAGING_IDENTITY_REQUIRED',r.id);
  if(r.table===1&&(r.origin==='production_rf'?!text(r.okpd):!text(r.tnved)||!text(r.tnName)))return fail('PRODUCT_IDENTITY_REQUIRED',r.id);
  if(appendix===1&&(r.annual741RouteVerified!==true||r.origin==='import_non_eaeu'&&(year>=2028||r.experimentAnnualRoute!==false)))return fail('ANNUAL_ROUTE_UNVERIFIED',r.id);
  if(appendix===2){
   if(r.origin!=='import_non_eaeu'||r.preRelease741RouteVerified!==true||r.releaseDate!==releaseDate)return fail('PRE_RELEASE_ROUTE_UNVERIFIED',r.id);
   if(year<2028){const scope=experiment750({...r.shipment,origin:r.origin,releaseDate});if(scope.status!=='APPLICABLE'||!scope.beforeRelease)return fail('PRE_RELEASE_EXPERIMENT_SCOPE',r.id);}
  }
  if(!profile.roles.includes(r.origin==='production_rf'?'producer':'importer'))return fail('ORGANIZATION_ROLE_CONFLICT',r.id);
  const positive=field=>(exactMass.get(field)??BigInt(r[field]))>0n;
  const target=tables.find(x=>x.table===r.table);
  const row={...r,number:null};
  const gross=BigInt(r.grossKg);let obligation=gross;
  if(appendix===1){
   if(!int(r.exportKg)||!int(r.priorExportKg)||!int(r.table===1?r.componentsKg:'0'))return fail('MASS_FIELDS_REQUIRED',r.id);
   if(positive('priorExportKg')&&r.priorExportFeePaidVerified!==true)return fail('PRIOR_EXPORT_FEE_EVIDENCE_REQUIRED',r.id);
   if((positive('exportKg')||positive('priorExportKg'))&&(!text(r.exportDocs)||!text(r.exporters)||r.exportEvidenceVerified!==true))return fail('EXPORT_EVIDENCE_REQUIRED',r.id);
   const comp=r.table===1?BigInt(r.componentsKg):0n;
   if(gross<BigInt(r.exportKg)+comp)return fail('NEGATIVE_OBLIGATION',r.id);
   if(positive('exportKg')&&comp>0n&&r.disjointMassVerified!==true)return fail('DEDUCTION_OVERLAP_UNVERIFIED',r.id);
   obligation=gross-BigInt(r.exportKg)-comp;
   if(r.table===1){
    for(const k of ['defectiveKg','secondaryProductKg','selfComponentsKg','transferredComponentsKg','inputKg','ownInputKg','receivedInputKg'])if(!int(r[k]))return fail('MASS_FIELDS_REQUIRED',r.id);
    if(BigInt(r.defectiveKg)>gross||BigInt(r.secondaryProductKg)>gross||BigInt(r.selfComponentsKg)+BigInt(r.transferredComponentsKg)!==comp||BigInt(r.ownInputKg)+BigInt(r.receivedInputKg)!==BigInt(r.inputKg))return fail('MASS_CONTROL_MISMATCH',r.id);
    if(positive('secondaryProductKg')&&(r.origin!=='production_rf'||!text(r.secondaryDocs)||r.secondaryEvidenceVerified!==true||typeof r.secondaryShare!=='string'||! /^(?:0(?:\.\d+)?|1(?:\.0+)?)$/.test(r.secondaryShare)))return fail('SECONDARY_EVIDENCE_REQUIRED',r.id);
    if(positive('componentsKg')&&(!text(r.endProductNames)||!text(r.endProductCodes)||r.componentEvidenceVerified!==true))return fail('COMPONENT_EVIDENCE_REQUIRED',r.id);
    if(positive('transferredComponentsKg')&&(!text(r.componentRecipients)||!text(r.componentDocs)))return fail('COMPONENT_TRANSFER_REQUIRED',r.id);
    if(positive('receivedInputKg')&&(!text(r.inputSuppliers)||!text(r.inputDocs)))return fail('INPUT_DOCUMENT_REQUIRED',r.id);
    if(positive('inputKg')&&(!text(r.inputOkpd)&&!text(r.inputTnved)))return fail('INPUT_IDENTITY_REQUIRED',r.id);
   }
   row.obligationKg=obligation.toString();
  }
  row.requiredKg=exact(obligation*BigInt(r.normPercent));
  if(r.requiredKg!=null&&r.requiredKg!==row.requiredKg)return fail('REQUIRED_MASS_CONFLICT',r.id);
  const cells=target.columns.map(c=>({number:c.number,key:c.key,value:row[c.key]??null}));
  if(cells.some(c=>c.value!==null&&!['string','number'].includes(typeof c.value)))return fail('INVALID_CELL',r.id);
  if(!Array.isArray(r.sourceRefs)||!r.sourceRefs.length||r.sourceRefs.some(x=>!text(x)))return fail('SOURCE_REFERENCES_REQUIRED',r.id);
  const catalogName=pp2414.groups[r.group]?.name;
  const catalogTitle=catalogName?'Группа № '+r.group+' "'+catalogName+'"':null;
  // Form footnotes use the PP2394 lists. Require agreement with the PP2414
  // group register and use only the reconciled edition, through 2026.
  const groupTitle=year===2026&&catalogTitle===pp2394.groups[r.group]?catalogTitle:undefined;
  target.rows.push({id:r.id,group:r.group,...(groupTitle?{groupTitle}:{}),sourceRefs:[...r.sourceRefs],cells});
 }
 if(sources.size)return fail('UNMAPPED_MASS_SOURCE');
 for(const table of tables){
  table.rows.sort((a,b)=>a.group-b.group);
  table.rows.forEach((row,index)=>{row.cells[0].value=String(index+1);});
 }
 if(signatory!=null&&(!text(signatory.name)||!date(signatory.date)))return fail('SIGNATORY_FIELDS_INVALID');
 if(attachments.some(a=>!a||!text(a.name)||!text(a.documentId)||a.verified!==true))return fail('ATTACHMENT_UNVERIFIED');
 return {status:'STAGING_REPORT_DRAFT',formId:'PP741_APP'+appendix,organizationId,year,releaseDate:appendix===2?releaseDate:null,organization:profile,...(appendix===2&&importDate!=null?{importDate}:{}),source:PP741_SOURCE,tables,attachments,footnotes:pp741Form.footnotes[appendix],...(signatory==null?{}:{signatory:{name:signatory.name,date:signatory.date}}),officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
}
