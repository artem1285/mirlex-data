import {pp868Titles} from './pp868-report.mjs';
import {exportFormTitles} from './pp1486-report.mjs';
import {pp741Layout,pp742Layout,reportOrganizationFields} from './pp741-layout.mjs';
import {expandReportRows} from './report-detail-rows.mjs';
import {splitDraftTable} from './draft-print-layout.mjs';
import {draftXlsx} from './draft-xlsx.mjs';
// Block 3.10: printable HTML and spreadsheet XML (Excel-compatible draft).
// Deliberately not an official form, signed document, or import schema of RPN.
import {buildDraftRevision,snapshotDigest} from './draft-revisions.mjs';
const esc=v=>xmlSafeText(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function xmlSafeText(value){
 const s=String(value??'');
 for(let i=0;i<s.length;i++){
  const c=s.charCodeAt(i);
  if(c<32&&c!==9&&c!==10&&c!==13||c===0xFFFE||c===0xFFFF)throw Error('INVALID_XML_CHARACTER');
  if(c>=0xD800&&c<=0xDBFF){const n=s.charCodeAt(++i);if(!(n>=0xDC00&&n<=0xDFFF))throw Error('INVALID_XML_SURROGATE');}
  else if(c>=0xDC00&&c<=0xDFFF)throw Error('INVALID_XML_SURROGATE');
 }
 return s;
}
const show=v=>xmlSafeText(v==null?'':typeof v==='object'?JSON.stringify(v):String(v));
const warning='ЧЕРНОВИК MIRLEX — НЕ ДЛЯ ПОДАЧИ. Требуется сверка официальной формы.';
const bad=reason=>({status:'BLOCKED',reason,officialReportAllowed:false,canFileWithAuthority:false});
function flatten(v,prefix='',out=[]){
 if(v===null||typeof v!=='object'){out.push([prefix,show(v)]);return out;}
 for(const [k,x] of Object.entries(v))flatten(x,prefix?prefix+'.'+k:k,out);
 return out;
}
export function exportRevisionMetadata(revision){
 if(!revision||!Number.isSafeInteger(revision.version)||revision.version<1||!/^[a-f0-9]{64}$/.test(revision.digest)||!(revision.previousDigest===null||/^[a-f0-9]{64}$/.test(revision.previousDigest)))throw Error('INVALID_REVISION_METADATA');
 return [['Редакция',String(revision.version)],['Контрольная сумма SHA-256',revision.digest],['Предыдущая редакция SHA-256',revision.previousDigest??'Первая редакция'],['Статус','Черновик — не для подачи']];
}
function sheets(d,revision){
 const layout=d.footnotes?(pp741Layout(d)??pp742Layout(d)):null;
 const information=pp868Titles[d.formId];
 const production=/^PP1991_(ROP|SHARE)_PRODUCTION$/.test(d.formId);
 const rop=d.formId==='PP1991_ROP_PRODUCTION';
 const productionTitle=rop?'Заявление о подтверждении производства товаров (продукции) с использованием вторичного сырья':'Заявление о подтверждении производства продукции (товаров) с использованием доли вторичного сырья';
 const sectionI=production?[[productionTitle],['Приложение № 1 к соответствующим Правилам ПП № 1991'],['Раздел I. Общие сведения <1>'],...reportOrganizationFields({...d.organization,roles:['producer']},true),['7. Идентификационный номер в реестре подтверждений',d.technicalConfirmation?.registryNumber],['8. Реквизиты заключения о технической возможности',d.technicalConfirmation?.reference],['Дата заявления',d.applicationDate],...(rop?[['Срок представления',String(d.year+1)+'-03-15']]:[]),['Примечание','Техническое досье не заменяет заключение Минпромторга']]:null;
 const result=[{name:'Сведения',rows:[[warning],...(revision?exportRevisionMetadata(revision):[['Статус','Текущий предпросмотр, версия не сохранена']]),['Форма',d.formId],['Год',d.year],...(layout?[[layout.title],layout.period,['Раздел I. Общие сведения <1>'],...layout.fields]:sectionI??flatten(d.organization||{},'Организация')),...flatten(d.fields||{},'Сведения'),...flatten(Object.fromEntries(['title','applicationDate','releaseDate','technicalConfirmation','actNumber','actDate','original'].filter(k=>d[k]!=null).map(k=>[k,d[k]])),'Документ'),...flatten(d.source||{},'Источник'),...flatten(d.applicableEdition||{},'Применимая редакция'),...flatten(d.footnotes?[]:d.attachments||[],'Приложения')]}];
 const groups=d.forms?d.forms.map(f=>({name:f.formId,tables:[f.table]})):d.sites?d.sites.map((s,i)=>({name:'Площадка '+(i+1),tables:[s]})):[{name:d.formId,tables:d.tables||[]}];
 for(const g of groups)for(const [i,t] of g.tables.entries()){
  if(!Array.isArray(t.columns)||!Array.isArray(t.rows))throw Error('TABLE_SHAPE');
  const cols=t.columns;
  const physicalRows=expandReportRows(t).map(row=>{
   if(!['PP741_APP1','PP741_APP2'].includes(d.formId)||!d.footnotes)return row;
   // Point 7: exports show whole kilograms. Stored exact values feed related reports.
   return {...row,cells:row.cells.map(cell=>{
    if(cell.key!=='requiredKg'||typeof cell.value!=='string'||!/^\d+(?:\.\d{1,2})?$/.test(cell.value))return cell;
    const [whole,fraction='']=cell.value.split('.');
    return {...cell,value:(BigInt(whole)+(Number(fraction.padEnd(2,'0'))>=50?1n:0n)).toString()};
   })};
  });
  if(cols.some((c,j)=>c.number!==j+1||typeof c.key!=='string')||new Set(cols.map(c=>c.key)).size!==cols.length)throw Error('COLUMN_SHAPE');
  let lastGroup=null;const rows=physicalRows.flatMap(r=>{if(!Array.isArray(r.cells)||r.cells.length!==cols.length||r.cells.some((c,j)=>c.number!==cols[j].number||c.key!==cols[j].key))throw Error('ROW_SHAPE');const values=r.cells.map(c=>show(c.value));
   if(r.group!=null&&r.group!==lastGroup){lastGroup=r.group;return [[r.groupTitle||'Группа № '+String(r.group)],values];}return [values];});
  const exportTitle=exportFormTitles[g.name];
  const captions=information?['Приложение № '+d.formId.at(-1)+' к Положению ПП № 868',information,'Отчётный год '+d.year]:production?['Приложение № 1 · ПП № 1991',productionTitle,'Раздел II. Информация о продукции (товаре), произведенной с использованием вторичного сырья']:layout?[layout.section,layout.captions[i],'Таблица '+t.table]:exportTitle?
   ['Приложение № '+g.name.at(-1)+' к Правилам подтверждения факта вывоза (ПП № 1486)',exportTitle,'']:null;
  const columnGroups=production?[[rop?5:4,rop?15:13,'Сведения о вторичном сырье, использованном при производстве товара']]:layout?.columnGroups[i]??(exportTitle?[[5,g.name==='PP1486_APP3'?5:6,t.massHeader]]:[]);
  const groupRow=columnGroups.length?[cols.map(c=>columnGroups.find(([from])=>from===c.number)?.[2]??'')]:[];
  result.push({captions,columnGroups,name:(g.name||'Таблица')+' '+(t.table??i+1),scrollable:Boolean(information)||production||d.formId.startsWith('PP742_')||Boolean(exportTitle),printBands:splitDraftTable(d.sites?'ACT762':g.name||d.formId,{...t,rows:physicalRows}),rows:[[warning],...(captions?captions.map(caption=>[caption]):[]),...(t.massHeader?[[t.massHeader]]:[]),...groupRow,...(layout?[cols.map(c=>c.statutoryHeading||c.label||c.key),cols.map(c=>String(c.number))]:[cols.map(c=>String(c.number)),cols.map(c=>c.statutoryHeading||c.label||c.key)]),...rows,...flatten(Object.fromEntries(['siteAddress','siteCadastralNumber','siteOktmo'].filter(k=>t[k]!=null).map(k=>[k,t[k]])),'Площадка'),...flatten(t.summary||{},'Итого')]});
  if(exportTitle&&Array.isArray(t.notes))result.push({name:'Сноски '+g.name,rows:[[warning],...t.notes.map(note=>['<'+note.number+'>',note.text])]});
 }
 if(d.formId==='ACT762'&&Array.isArray(d.accountingRows))result.push({name:'Источники сведений',rows:[
  [warning],['Источники сведений'],
  ['Строка акта','Документ учёта','Операция','Источник резерва','Редакция конвертера','Принято, кг','Продукция, кг','Вторсырьё, кг'],
  ...d.accountingRows.map(r=>[r.rowId,r.documentId,r.operationId,r.reservationSourceId,r.converterEdition,r.acceptedKg,r.productKg,r.secondaryUsedKg])
 ]});
 if(information&&(d.issues?.length||d.tables?.some(t=>t.rows.some(r=>r.missing?.length))))result.push({name:'Недостающие сведения',rows:[[warning],...(d.issues??[]).map(i=>[i.operationId,i.reason]),...(d.tables??[]).flatMap(t=>t.rows.filter(r=>r.missing?.length).map(r=>[r.id,r.missing.map(k=>t.columns.find(c=>c.key===k)?.label??k).join('; ')]))]});
 if(d.footnotes){
  if(information)result.push({name:'Подпись и дата',rows:[[warning],['Должностное лицо, ответственное за предоставление информации',d.organization?.signerName??''],['Дата',''],['Сведения о сертификате электронной подписи','']]});
  else if(Array.isArray(d.attachments))result.push({name:'Прилагаемые документы',rows:[
   [warning],
   ...(layout?[[layout.attachmentsCaption]]:[]),
   ['№ п/п','Наименование прилагаемого документа'],
   ...d.attachments.map((attachment,index)=>[String(index+1),attachment.name]),
   [information?'Должностное лицо, ответственное за предоставление информации':'Должностное лицо, ответственное за представление отчётности',d.signatory?.name??d.organization?.signerName??''],
   ['Дата',d.signatory?.date??''],...(information?[['Сведения о сертификате электронной подписи','']]:[])
  ]});
  result.push({name:'Сноски',rows:[[warning],...Object.entries(d.footnotes).map(([number,note])=>['<'+number+'>',note])]});
 }
 return result;
}
function printTable(t){
 const heading=t.captions
  ?'<h2>'+esc(t.captions[0])+'</h2><h3>'+esc(t.captions[1])+'</h3><p>'+esc(t.captions[2])+'</p>'
  :'<h2>'+esc(t.name)+'</h2>';
 const plain=rows=>'<table>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')+'</table>';
 if(!t.printBands||(!t.captions&&t.printBands.length===1))return heading+plain(t.rows);
 const parts=t.printBands.map((b,i)=>{
  let group=null;
  const rows=b.rows.map(r=>{
   let g='';
   if(r.group!==null&&r.group!==group){group=r.group;g='<tr><th colspan="'+b.columns.length+'">'+esc(r.groupTitle||'Группа № '+group)+'</th></tr>';}
   return g+'<tr>'+r.cells.map(c=>'<td>'+esc(show(c.value))+'</td>').join('')+'</tr>';
  }).join('');
  const groups=t.columnGroups?.filter(([from,to])=>from>=b.from&&to<=b.to)??[];
  let grouped='';
  if(groups.length){
   const spans=[];
   let column=b.from;
   for(const [from,to,label] of groups){
    if(from>column)spans.push('<td colspan="'+(from-column)+'"></td>');
    spans.push('<th scope="colgroup" colspan="'+(to-from+1)+'">'+esc(label)+'</th>');
    column=to+1;
   }
   if(column<=b.to)spans.push('<td colspan="'+(b.to-column+1)+'"></td>');
   grouped='<tr>'+spans.join('')+'</tr>';
  }
  const grid='<table'+(t.scrollable?' style="--form-table-min:'+b.columns.length*82+'px"':'')+'><thead>'+grouped+'<tr>'+b.columns.map(c=>'<th>'+esc(c.statutoryHeading||c.label||c.key)+'</th>').join('')+'</tr><tr>'+b.columns.map(c=>'<th>'+c.number+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table>';
  return '<section class="'+(i?'continuation':'')+'">'+heading+'<p>Графы '+b.from+'–'+b.to+'</p>'+
   (t.scrollable?'<div class="mx-form-table-scroll" tabindex="0" aria-label="Графы '+b.from+'–'+b.to+'">'+grid+'</div>':grid)+'</section>';
 });
 const extra=t.rows.filter(r=>r[0]&&typeof r[0]==='string'&&(/^(Итого|Площадка)\./.test(r[0])));
 return parts.join('')+(extra.length?plain(extra):'');
}
export function renderPreparedReportPreview(prepared){
 if(prepared?.status!=='STAGING_PREPARED_REPORT'||prepared.canFileWithAuthority!==false||prepared.officialReportAllowed!==false)return null;
 try{return sheets({...prepared.draft,formId:prepared.formId,year:prepared.year},null).map(t=>printTable(t)).join('');}
 catch{return null;}
}
export function exportPreparedReport({prepared,revision,format}={}){
 if(prepared?.status!=='STAGING_PREPARED_REPORT'||prepared.officialReportAllowed!==false||prepared.canFileWithAuthority!==false||!revision||revision.persisted!==true||revision.organizationId!==prepared.organizationId||revision.year!==prepared.year||!['html','xls','xlsx','json'].includes(format))return bad('EXPORT_CONTEXT_REQUIRED');
 try{
  const previous=revision.version===1?null:{...revision,version:revision.version-1,digest:revision.previousDigest};
  const verified=buildDraftRevision({organizationId:prepared.organizationId,year:prepared.year,reportId:revision.reportId,previous,body:prepared,sourceIds:prepared.sourceIds});
  if(verified.digest!==revision.digest)return bad('REVISION_CONTENT_MISMATCH');
  const tables=sheets({...prepared.draft,formId:prepared.formId,year:prepared.year},revision);
  let content,mime,extension=format;
  if(format==='json'){const payload={schema:'mirlex.report-draft.v2',prepared,revision};content=JSON.stringify({payload,digest:snapshotDigest(payload)},null,2);mime='application/json';}
  else if(format==='html'){content='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(prepared.formId)+'</title><style>body{font:13px Arial;color:#111}table{border-collapse:collapse;width:100%;margin-bottom:20px}td{border:1px solid #aaa;padding:5px;vertical-align:top;overflow-wrap:anywhere}h2{font-size:16px}@page{size:A4 landscape;margin:12mm}@media print{body{font-size:10px}tr{break-inside:avoid}.continuation{break-before:page}}thead{display:table-header-group}th{border:1px solid #aaa;padding:4px;overflow-wrap:anywhere}@media screen{.mx-form-table-scroll{max-width:100%;overflow-x:auto}.mx-form-table-scroll>table{min-width:var(--form-table-min)}}@media print{.mx-form-table-scroll{overflow:visible}}</style><h1>'+esc(warning)+'</h1>'+tables.map(t=>printTable(t)).join('')+'</html>';mime='text/html;charset=utf-8';}
  else if(format==='xlsx'){content=draftXlsx(tables).toString('base64');mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';}
  else {extension='xml';content='<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'+tables.map((t,i)=>'<Worksheet ss:Name="Лист '+(i+1)+'"><Table>'+t.rows.map(r=>'<Row>'+r.map(c=>'<Cell><Data ss:Type="String">'+esc(c)+'</Data></Cell>').join('')+'</Row>').join('')+'</Table></Worksheet>').join('')+'</Workbook>';mime='application/xml;charset=utf-8';}
  return {status:'STAGING_EXPORT_PACKAGE',fileName:prepared.formId+'-'+prepared.year+'-v'+revision.version+'-draft.'+extension,mime,content,encoding:format==='xlsx'?'base64':'utf8',officialReportAllowed:false,canFileWithAuthority:false};
 }catch{return bad('UNSAFE_EXPORT_CONTENT');}
}
