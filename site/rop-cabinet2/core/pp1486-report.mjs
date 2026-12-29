// PP1486 attachments: source-document rows, not credited ROP mass.
import {exportAllocations} from './export1486.mjs';
import {massGrams} from './mass-rounding.mjs';
const labels={declarationNumber:'Номер декларации на товары',tnved:'Код ТН ВЭД ЕАЭС',tnvedName:'Наименование позиции ТН ВЭД ЕАЭС',description:'Описание товара',grossKg:'Масса брутто, кг',netKg:'Масса нетто, кг',additionalQuantity:'Количество в дополнительной единице измерения',cn23RegistrationNumber:'Регистрационный номер CN 23',postalTrackingNumber:'Почтовый идентификатор',statFormRegistrationNumber:'Регистрационный номер статистической формы'};
// Headings and note numbers from the supplied PP1486 appendices 1–3.
// Keep statutory document mass distinct from allocated ROP mass.
const fullTnved='единой Товарной номенклатуры внешнеэкономической деятельности Евразийского экономического союза (ТН ВЭД ЕАЭС)';
const statutoryLabels={
 declarationNumber:'Регистрационный номер декларации на товары <1>',
 cn23RegistrationNumber:'Регистрационный номер таможенной декларации CN 23 <1>',
 postalTrackingNumber:'Номер отправления из таможенной декларации CN 23 <2>',
 statFormRegistrationNumber:'Регистрационный номер статистической формы учета перемещения товаров <1>',
 description:'Описание и характеристика товара, упаковки <3>',
 grossKg:'вес брутто (кг)',netKg:'вес нетто (кг)',
 additionalQuantity:'Количество товаров, упаковки в дополнительных единицах измерения <4>'
};
function statutoryHeading(key,appendix){
 const note=appendix===2?3:2;
 if(key==='tnved')return 'Код '+fullTnved+' <'+note+'>';
 if(key==='tnvedName')return 'Наименование позиции '+fullTnved+' <'+note+'>';
 return statutoryLabels[key]||labels[key];
}
const commodityNote='Код и наименование каждого товара или упаковки берутся из ТН ВЭД ЕАЭС.';
const quantityNote='Количество приводится в дополнительных единицах по ТН ВЭД ЕАЭС.';
const sourceNotes={
 1:['Регистрационный номер полной ДТ при экспорте или реэкспорте берётся из графы А (решение КТС от 20.05.2010 № 257).',
  commodityNote,'Описание берётся из графы 31 ДТ «Грузовые места и описание товаров» (решение КТС № 257).',quantityNote],
 2:['Регистрационный номер CN 23 присваивает таможенный орган.',
  'Номер почтового отправления берётся из CN 23 и соответствует 13-символьному буквенно-цифровому штрихкоду.',
  commodityNote,quantityNote],
 3:['Номер присваивается при регистрации статистической формы таможенным органом.',
  commodityNote,'Описание берётся из графы 12 статистической формы по ПП № 891.',
  'Количество в дополнительной единице приводится, если она предусмотрена ЕТТ ЕАЭС для этого товара.']
};
export const exportFormTitles={
 PP1486_APP1:'Сведения о таможенных декларациях на товары, по которым осуществлен выпуск товаров в таможенной процедуре экспорта или реэкспорта и товары были вывезены из Российской Федерации',
 PP1486_APP2:'Сведения о таможенных декларациях CN 23',
 PP1486_APP3:'Сведения о статистических формах учета перемещения товаров'
};
const schema=[
 [1,'DT',['declarationNumber','tnved','tnvedName','description','grossKg','netKg','additionalQuantity'],'aaf1f62f0492d45c9d120135f3995428985adfe5'],
 [2,'CN23',['cn23RegistrationNumber','postalTrackingNumber','tnved','tnvedName','grossKg','netKg','additionalQuantity'],'0d79ac84e8c296cb7fcae33f1534f43e94c411ed'],
 [3,'STAT',['statFormRegistrationNumber','tnved','tnvedName','description','netKg','additionalQuantity'],'a199b0065d6bacce0670d2b6841ec43a7c910d1f']
].map(([appendix,type,keys,url])=>({appendix,type,title:exportFormTitles['PP1486_APP'+appendix],notes:sourceNotes[appendix].map((text,index)=>({number:index+1,text})),massHeader:'Данные о массе товаров, упаковки, которые были вывезены из Российской Федерации',columns:keys.map((key,i)=>({key,number:i+1,label:labels[key],statutoryHeading:statutoryHeading(key,appendix)})),source:'https://www.consultant.ru/document/cons_doc_LAW_489920/'+url+'/'}));
export const PP1486_TABLES=schema;
const str=v=>typeof v==='string'&&v.trim().length>0;
const bad=reason=>({status:'BLOCKED',reason,officialReportAllowed:false,canFileWithAuthority:false});
export function build1486Drafts({organizationId,year,lots,exports,documents,serverEvidenceVerified}={}){
 if(!str(organizationId)||!Number.isInteger(year)||year<2025||year>2030||serverEvidenceVerified!==true||!Array.isArray(documents)||!documents.length||!Array.isArray(exports)||!exports.length)return bad('REPORT_CONTEXT_REQUIRED');
 let allocation;try{allocation=exportAllocations({organizationId,lots,exports});}catch{return bad('INVALID_EXPORT_CONTEXT');}
 if(allocation.status!=='STAGING')return bad(allocation.reason);
 const byId=new Map(),used=new Set(),totals=new Map(),tables=schema.map(t=>({...t,rows:[]}));
 try{
  for(const d of documents){
   if(!d||!str(d.id)||byId.has(d.id)||d.organizationId!==organizationId||d.verified!==true||d.fieldMappingVerified!==true||!str(d.sourceLineKey)||!Array.isArray(d.transferDocumentRefs)||!/^\d{10}$/.test(d.tnved||'')||!str(d.tnvedName))return bad('DOCUMENT_SCOPE_OR_MAPPING');
   const t=tables.find(x=>x.type===d.type);if(!t)return bad('DOCUMENT_ROUTE_CONFLICT');
   const key=t.columns[0].key;if(!str(d[key])||d.type==='CN23'&&!/^[A-Za-z0-9]{13}$/.test(d.postalTrackingNumber||'')||d.type!=='CN23'&&!str(d.description))return bad('DOCUMENT_REQUIRED_FIELDS');
   const net=massGrams(d.netKg,'kg');
   const gross=d.type==='STAT'?net:massGrams(d.grossKg,'kg');
   if(net>gross||gross===0n||typeof d.additionalUnitApplicable!=='boolean'||d.additionalUnitApplicable&&!str(d.additionalQuantity))return bad('DOCUMENT_MASS_OR_UNIT');
   const identity=JSON.stringify([d.type,d[key],d.sourceLineKey]);if(used.has(identity))return bad('DUPLICATE_DOCUMENT_LINE');used.add(identity);
   byId.set(d.id,{d,t,key,gross});
  }
  for(const a of allocation.allocations){
   const e=exports.find(x=>x.id===a.id),item=byId.get(e.documentRowId);
   if(!item||item.t.appendix!==a.appendix||e.documentNumber!==item.d[item.key]||a.exportYear!==year||e.documentMassMappingVerified!==true||e.thirdParty&&!item.d.transferDocumentRefs.length)return bad('EXPORT_DOCUMENT_LINK_REQUIRED');
   const total=(totals.get(item.d.id)||0n)+BigInt(a.grams);if(total>item.gross)return bad('DOCUMENT_MASS_EXCEEDED');totals.set(item.d.id,total);
  }
  for(const {d,t} of byId.values()){
   if(!totals.has(d.id))return bad('UNALLOCATED_DOCUMENT');
   t.rows.push({id:d.id,sourceRefs:[d.sourceLineKey],cells:t.columns.map(c=>({...c,value:d[c.key]??null}))});
  }
 }catch{return bad('INVALID_DOCUMENT_VALUES');}
 return {status:'STAGING_EXPORT_DRAFTS',organizationId,year,forms:tables.filter(t=>t.rows.length).map(t=>({formId:'PP1486_APP'+t.appendix,table:t})),allocation,officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
}

// Preparation before authority confirmation is deliberately separate from allocation.
// The caller must load original document rows from its authorized organization context.
// Nothing returned by this function is an approved deduction or evidence snapshot.
export function build1486UnconfirmedDrafts({organizationId,year,documents}={}){
 if(!str(organizationId)||!Number.isInteger(year)||year<2025||year>2030||!Array.isArray(documents)||!documents.length)return bad('REPORT_CONTEXT_REQUIRED');
 const tables=schema.map(t=>({...t,rows:[]})),ids=new Set(),sources=new Set();
 try{
  for(const d of documents){
   if(!d||!str(d.id)||ids.has(d.id)||d.organizationId!==organizationId||!str(d.sourceLineKey)||!str(d.tnvedName)||!/^\d{10}$/.test(d.tnved||''))return bad('DOCUMENT_SCOPE_OR_MAPPING');
   const date=d.actualExportDate;
   if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||Number(date.slice(0,4))!==year)return bad('EXPORT_PERIOD_MISMATCH');
   const t=tables.find(x=>x.type===d.type);
   if(!t||(d.type==='STAT'?d.destination!=='EAEU':d.destination!=='NON_EAEU'))return bad('DOCUMENT_ROUTE_CONFLICT');
   if(typeof d.thirdParty!=='boolean'||(d.thirdParty&&(!Array.isArray(d.transferDocumentRefs)||!d.transferDocumentRefs.length||!d.transferDocumentRefs.every(str))))return bad('TRANSFER_EVIDENCE_REQUIRED');
   const key=t.columns[0].key;
   if(!str(d[key])||(d.type==='CN23'&&!/^[A-Za-z0-9]{13}$/.test(d.postalTrackingNumber||''))||(d.type!=='CN23'&&!str(d.description)))return bad('DOCUMENT_REQUIRED_FIELDS');
   const net=massGrams(d.netKg,'kg'),gross=d.type==='STAT'?net:massGrams(d.grossKg,'kg');
   if(net>gross||gross===0n||typeof d.additionalUnitApplicable!=='boolean'||(d.additionalUnitApplicable&&!str(d.additionalQuantity)))return bad('DOCUMENT_MASS_OR_UNIT');
   const identity=JSON.stringify([d.type,d[key],d.sourceLineKey]);
   if(sources.has(identity))return bad('DUPLICATE_DOCUMENT_LINE');
   ids.add(d.id);sources.add(identity);
   t.rows.push({id:d.id,sourceRefs:[d.sourceLineKey],cells:t.columns.map(c=>({...c,value:d[c.key]??null}))});
  }
 }catch{return bad('INVALID_DOCUMENT_VALUES');}
 return {status:'STAGING_UNCONFIRMED_EXPORT_DRAFTS',organizationId,year,forms:tables.filter(t=>t.rows.length).map(t=>({formId:'PP1486_APP'+t.appendix,table:t})),officialReportAllowed:false,canFileWithAuthority:false,publicationAllowed:false,requiresOfficialLayoutReview:true};
}
