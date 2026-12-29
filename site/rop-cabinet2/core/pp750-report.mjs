import {experiment750} from './experiment-core.mjs';
import pp2414 from '../../../rop-2414.json' with {type:'json'};
import {recyclerReportLines} from './recycler-report-lines.mjs';
// PP750 consolidated 30.05.2026, appendices 2 and 3. Internal drafts only.
import {reportOrganization} from './report-organization.mjs';
import {experimentMass as mass,experimentMassJson as fmt,experimentMassScale as scale} from './experiment-mass.mjs';
const source={edition:'2026-05-30',url:'https://rpn.gov.ru/upload/iblock/f3c/auycq8r4ns2guj6hkte944ecnupjfupt/Postanovlenie-Pravitelstva-RF-ot-01.06.2024-N-750-_red.-ot.pdf'};
const goods=['number','name','tnName','tnved'],packs=['number','name','materialLetter','materialCode','okpd','tnved'];
const flow=['grossKg','outsideExperimentKg','experimentKg','exportKg','priorExportKg','exporters','exportDocs'];
const comp=['componentsKg','selfComponentsKg','transferredComponentsKg','componentRecipients','componentDocs','endProductNames','endProductCodes'];
const tail=['obligationKg','normPercent','requiredKg','prepaidKg','paymentDocs','remainingObligationKg','note'];
const rec=['requiredKg','currentKg','registryNumber','selfRecycledKg','contractRecycledKg','outputName','outputOkpd','outputKg','actRefs','contractRefs','priorKg','creditedKg','futureKg','feeMassKg','note'];
// Numbered field/footnote alignment checked against PP750 app.2–3 and
// PP650 amendments of 30.05.2026. Labels are shortened for internal drafts.
const labels={number:'№ п/п',name:'Наименование товара, упаковки',tnName:'Наименование позиции ТН ВЭД ЕАЭС',tnved:'Код ТН ВЭД ЕАЭС',materialLetter:'Буквенное обозначение материала',materialCode:'Цифровой код материала',okpd:'Код ОКПД 2',grossKg:'Ввезено всего, кг',outsideExperimentKg:'Ввезено вне периода предварительного исполнения, кг',experimentKg:'Ввезено в период предварительного исполнения, кг',exportKg:'Вывезено за отчетный год, кг',priorExportKg:'Вывоз товаров прошлых периодов, по которым уплачен экосбор, кг',exporters:'Лица, осуществившие вывоз',exportDocs:'Документы о вывозе',componentsKg:'Сырье и комплектующие, всего, кг',selfComponentsKg:'Использовано самостоятельно, кг',transferredComponentsKg:'Передано другим лицам, кг',componentRecipients:'Получатели сырья и комплектующих',componentDocs:'Документы о передаче',endProductNames:'Наименования конечных товаров',endProductCodes:'Коды ОКПД 2 конечных товаров',obligationKg:'Масса обязательства без норматива, кг',normPercent:'Норматив утилизации, %',requiredKg:'Масса с нормативом, кг',prepaidKg:'Масса, по которой уплачен экосбор, кг',paymentDocs:'Документы об уплате экосбора',remainingObligationKg:'Остаток обязательства, кг',currentKg:'Утилизировано в отчетном периоде, кг',registryNumber:'Номер реестровой записи утилизатора',selfRecycledKg:'Утилизировано самостоятельно, кг',contractRecycledKg:'Утилизировано другими лицами, кг',outputName:'Наименование произведенной продукции',outputOkpd:'Код ОКПД 2 продукции',outputKg:'Масса произведенной продукции, кг',actRefs:'Реквизиты актов утилизации',contractRefs:'Реквизиты договоров с утилизаторами',priorKg:'Превышение норматива прошлого периода, кг',creditedKg:'Зачтено в отчетном периоде, кг',futureKg:'Превышение норматива для будущего периода, кг',feeMassKg:'Масса для уплаты экосбора, кг',note:'Примечание'};
const table=(a,t,keys)=>({id:'750:'+a+':'+t,appendix:a,table:t,columns:keys.map((key,i)=>({number:i+1,key,label:labels[key]}))});
export const PP750_TABLES=[table(2,1,[...goods,...flow,...comp,...tail]),table(2,2,[...packs,...flow,...tail]),table(3,1,[...goods,...rec]),table(3,2,[...packs,...rec])];
const str=v=>typeof v==='string'&&v.trim().length>0;
const bad=(reason,rowId=null)=>({status:'BLOCKED',reason,rowId,officialReportAllowed:false,canFileWithAuthority:false});
const min=(a,b)=>a<b?a:b,max=(a,b)=>a>b?a:b;
// Use the same pre-release dates as the experiment route. Shipment lines
// must already be linked to the annual row by the protected data source.
function shipmentMasses(shipments,{organizationId,year,row,used}){
 if(!Array.isArray(shipments)||!shipments.length)throw Error('SHIPMENT_EVIDENCE_REQUIRED');
 let inside=0n,outside=0n;
 for(const shipment of shipments){
  if(!shipment||!str(shipment.id)||used.has(shipment.id)||shipment.organizationId!==organizationId||
     shipment.annualRowId!==row.id||shipment.verified!==true||shipment.origin!=='import_non_eaeu'||
     shipment.releaseDate?.slice(0,4)!==String(year)||
     (row.table===2)!==(shipment.kind==='packaging_of_goods'))throw Error('SHIPMENT_EVIDENCE_REQUIRED');
  const route=experiment750(shipment);
  const aggregatedPackaging=row.table===2&&route.annualPackagingAggregationReview===true;
  if(route.status!=='APPLICABLE'&&!aggregatedPackaging)throw Error('SHIPMENT_ROUTE_CONFLICT');
  used.add(shipment.id);
  const kg=mass(shipment.kg);
  if(route.beforeRelease)inside+=kg;
  else outside+=kg;
 }
 return {grossKg:fmt(inside+outside),outsideExperimentKg:fmt(outside),experimentKg:fmt(inside)};
}
export function build750Draft({organizationId,year,appendix,organization,rows,attachments,massReport,serverEvidenceVerified}={}){
 const profile=reportOrganization(organization,organizationId);
 if(!profile||!profile.roles.includes('importer')||serverEvidenceVerified!==true||![2024,2025,2026,2027].includes(year)||![2,3].includes(appendix)||!Array.isArray(rows)||!rows.length||!Array.isArray(attachments))return bad('REPORT_CONTEXT_REQUIRED');
 if(appendix===3&&(massReport?.formId!=='PP750_APP2'||massReport.status!=='STAGING_REPORT_DRAFT'||massReport.organizationId!==organizationId||massReport.year!==year))return bad('MASS_REPORT_REQUIRED');
 const tables=PP750_TABLES.filter(t=>t.appendix===appendix).map(t=>({...t,rows:[]}));
 const ids=new Set(),refs=new Set(),usedAllocations=new Set(),usedShipments=new Set();
 for(const r of rows){
  if(!r||!str(r.id)||ids.has(r.id)||r.organizationId!==organizationId||r.year!==year||r.sourceVerified!==true||!Number.isInteger(r.group)||r.group<1||![1,2].includes(r.table)||!str(r.sourceRowId)||refs.has(r.sourceRowId))return bad('ROW_SCOPE_OR_DUPLICATE',r?.id);
  ids.add(r.id);refs.add(r.sourceRowId);
  const target=tables.find(t=>t.table===r.table);
  let row={...r,number:String(target.rows.length+1)};
  try{
   if(appendix===2){
    if(r.experimentAnnualRouteVerified!==true||r.origin!=='import_non_eaeu'||!str(r.name)||r.table===1&&(!str(r.tnved)||!str(r.tnName))||r.table===2&&![r.materialLetter,r.materialCode,r.okpd,r.tnved].some(str)||r.shipments===undefined&&r.periodSplitVerified!==true||r.normVerified!==true)return bad('IMPORT_SCOPE_REQUIRED',r.id);
    if(r.shipments!==undefined){
     let split;
     try{split=shipmentMasses(r.shipments,{organizationId,year,row:r,used:usedShipments});}
     catch(e){return bad(e.message,r.id);}
     if(Object.entries(split).some(([key,value])=>r[key]!=null&&mass(r[key])!==mass(value)))return bad('SHIPMENT_MASS_CONFLICT',r.id);
     Object.assign(row,split);
    }
    const gross=mass(row.grossKg),outside=mass(row.outsideExperimentKg),inside=mass(row.experimentKg),exp=mass(r.exportKg),priorExp=mass(r.priorExportKg),c=r.table===1?mass(r.componentsKg):0n;
    if(gross!==outside+inside||exp+c>gross||exp>0n&&c>0n&&r.disjointMassVerified!==true||!Number.isInteger(r.normPercent)||r.normPercent<0||r.normPercent>100)return bad('MASS_BALANCE_CONFLICT',r.id);
    if(priorExp>0n&&r.priorExportFeePaidVerified!==true)return bad('PRIOR_EXPORT_FEE_EVIDENCE_REQUIRED',r.id);
    if((exp>0n||priorExp>0n)&&(!str(r.exporters)||!str(r.exportDocs)||r.exportEvidenceVerified!==true))return bad('EXPORT_EVIDENCE_REQUIRED',r.id);
    if(r.table===1&&(mass(r.selfComponentsKg)+mass(r.transferredComponentsKg)!==c||c>0n&&(r.componentEvidenceVerified!==true||!str(r.endProductNames)||!str(r.endProductCodes))||mass(r.transferredComponentsKg)>0n&&(!str(r.componentRecipients)||!str(r.componentDocs))))return bad('COMPONENT_EVIDENCE_REQUIRED',r.id);
    const obligation=gross-exp-c,raw=obligation*BigInt(r.normPercent);
    if(raw%100n!==0n)return bad('DERIVED_MASS_PRECISION_REVIEW',r.id);
    const required=raw/100n,paid=mass(r.prepaidKg);
    if(paid>required||paid>0n&&(inside===0n||!str(r.paymentDocs)||r.paymentEvidenceVerified!==true))return bad('PREPAID_MASS_CONTROL',r.id);
    Object.assign(row,{obligationKg:fmt(obligation),requiredKg:fmt(required),remainingObligationKg:fmt(required-paid)});
   }else{
    const hit=massReport.tables.flatMap(t=>t.rows.filter(x=>x.id===r.sourceRowId).map(x=>({t,x})));
    if(hit.length!==1||hit[0].t.table!==r.table||hit[0].x.group!==r.group||r.recyclingEvidenceVerified!==true)return bad('RECYCLING_SOURCE_REQUIRED',r.id);
    const m=Object.fromEntries(hit[0].x.cells.map(c=>[c.key,c.value])),required=mass(m.remainingObligationKg,true),current=mass(r.currentKg),prior=mass(r.priorKg),self=mass(r.selfRecycledKg),other=mass(r.contractRecycledKg);
    if(self+other!==current||prior>0n&&r.priorReportVerified!==true)return bad('RECYCLING_MASS_CONTROL',r.id);
    if(r.recyclerLines===undefined&&current>0n&&(!str(r.registryNumber)||!str(r.actRefs)||!str(r.outputName)||!str(r.outputOkpd)||mass(r.outputKg)===0n||other>0n&&!str(r.contractRefs)))return bad('RECYCLING_DOCUMENTS_REQUIRED',r.id);
    // One logical source row; multiple recycler details are rendered as separate lines.
    const credited=min(current+prior,required);
    row={...m,...row,number:String(target.rows.length+1),requiredKg:fmt(required),creditedKg:fmt(credited),futureKg:fmt(max(current-required,0n)),feeMassKg:fmt(required-credited)};
    for(const k of (r.table===1?goods:packs).slice(1))row[k]=m[k];
   }
   let continuationRows=[],allocationIds=[];
   if(appendix===3&&r.recyclerLines!==undefined){
    const mapped=recyclerReportLines({organizationId,year,obligationId:r.sourceRowId,group:r.group,currentKg:r.currentKg,selfRecycledKg:r.selfRecycledKg,contractRecycledKg:r.contractRecycledKg,lines:r.recyclerLines,usedAllocations});
    if(mapped.status!=='STAGING')return bad(mapped.reason,r.id);
    Object.assign(row,mapped.first);continuationRows=mapped.continuationRows;allocationIds=mapped.allocationIds;
   }
   const cells=target.columns.map(c=>({...c,value:row[c.key]??null}));
   if(cells.some(c=>c.value!==null&&!['string','number'].includes(typeof c.value)))return bad('INVALID_CELL',r.id);
   const groupName=appendix===2&&year>=2026?pp2414.groups[r.group]?.name:null;
   target.rows.push({id:r.id,group:r.group,...(groupName?{groupTitle:'Группа № '+r.group+' \"'+groupName+'\"'}:{}),sourceRefs:[...new Set([r.sourceRowId,...(appendix===2&&r.shipments?r.shipments.map(s=>s.id):[])])],cells,continuationRows,allocationIds});
  }catch{return bad('INVALID_REPORT_MASS',r.id);}
 }
 if(appendix===2)for(const table of tables){table.rows.sort((a,b)=>a.group-b.group);table.rows.forEach((row,index)=>{row.cells[0].value=String(index+1);});}
 if(attachments.some(a=>!a||!str(a.name)||!str(a.documentId)||a.verified!==true||a.organizationId!==organizationId))return bad('ATTACHMENT_UNVERIFIED');
 return {status:'STAGING_REPORT_DRAFT',formId:'PP750_APP'+appendix,organizationId,year,organization:profile,source,tables,attachments,officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
}
