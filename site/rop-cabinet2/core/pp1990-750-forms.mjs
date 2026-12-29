import {readFileSync} from 'node:fs';
import {expandReportRows} from './report-detail-rows.mjs';
import {reportOrganizationFields} from './pp741-layout.mjs';

const headings=JSON.parse(readFileSync(new URL('../data/pp1990-750-table-headings.json',import.meta.url),'utf8'));
const footnotes=JSON.parse(readFileSync(new URL('../data/pp1990-750-footnotes.json',import.meta.url),'utf8'));
const titles={
 PP1990_APP1:'Расчет суммы экологического сбора по товарам, упаковке, произведенным на территории Российской Федерации или ввезенным из государств — членов Евразийского экономического союза',
 PP1990_APP2:'Расчет суммы экологического сбора по товарам, упаковке, ввезенным из государств, не являющихся членами Евразийского экономического союза',
 PP1990_APP3:'Расчет суммы экологического сбора по товарам, упаковке, ввезенным из государств, не являющихся членами Евразийского экономического союза, за отчетный период',
 PP750_APP2:'Отчетность о массе товаров, упаковки, ввезенных из государств, не являющихся членами Евразийского экономического союза',
 PP750_APP3:'Отчетность о выполнении самостоятельной утилизации отходов от использования товаров'
};
const isApplication=id=>['PP1990_APP4','PP1990_APP6','PP1990_APP8'].includes(id);
export const supports1990Or750Form=id=>Object.hasOwn(titles,id)||isApplication(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({
 '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[char]);
const paragraph=(label,value)=>'<p>'+esc(label)+' '+esc(value)+'</p>';
const profileText=profile=>[profile.legalForm,profile.name,'ИНН '+profile.inn,
 profile.kpp?'КПП '+profile.kpp:null,profile.address].filter(Boolean).join(', ');
const attachments=documents=>'<h3>Перечень прилагаемых документов</h3><ol>'+
 documents.map(d=>'<li>'+esc(d.name)+'</li>').join('')+'</ol>';

function applicationBody(draft){
 const f=draft.fields;
 let content='<p>В Федеральную службу по надзору в сфере природопользования</p>';
 if(draft.formId==='PP1990_APP4')content+=paragraph('От',profileText(f.applicant));
 content+='<h1>'+esc(draft.title)+'</h1>';
 if(draft.formId==='PP1990_APP4'){
  content+='<p>В соответствии с пунктом 14 Правил взимания экологического сбора, утвержденных постановлением Правительства Российской Федерации от 30 декабря 2024 г. № 1990 «О порядке взимания экологического сбора», прошу провести сверку расчетов уплаченных сумм взимания экологического сбора.</p>';
 }else{
  const sum=f.amount.rubles+' рублей '+f.amount.kopecks+' копеек';
  const act=f.reconciliation.date+' № '+f.reconciliation.number;
  const payer=[f.payer.legalForm,f.payer.name].filter(Boolean).join(' ');
  const applicant=profileText(f.applicant);
  if(draft.formId==='PP1990_APP6'){
   content+='<p>'+esc(applicant)+' по результатам совместной сверки расчетов в соответствии с актом совместной сверки расчетов суммы экологического сбора от '+esc(act)+
    ' просит зачесть в счет предстоящих платежей излишне уплаченную (взысканную) сумму экологического сбора, уплаченную '+esc(payer)+' в размере '+esc(sum)+'.</p>';
  }else{
   const bank=[f.bank.account,f.bank.settlementAccount,f.bank.name,f.bank.correspondentAccount].filter(Boolean).join(', ');
   const payments=f.payments.map(p=>'№ '+p.number+' от '+p.date).join(', ');
   const calculation=f.calculationReference?' и исчисленного '+esc(f.calculationReference):'';
   content+='<p>'+esc(applicant)+' просит вернуть по следующим реквизитам: '+esc(bank)+
    ' сумму, излишне уплаченного (взысканного) экологического сбора, подтвержденного актом совместной сверки расчетов суммы экологического сбора от '+
    esc(act)+', уплаченного '+esc(payer)+' по платежным документам '+esc(payments)+calculation+
    ' в связи с '+esc(f.reason)+' в размере '+esc(sum)+'.</p>';
  }
 }
 return content+attachments(draft.attachments)+paragraph('Подпись ____________________',f.signerName)+
  paragraph('Дата',f.applicationDate)+reportFootnotes(draft);
}

function reportTable(table,bands,scrollable=false){
 if(!bands||bands.flatMap(b=>b.columns).length!==table.columns.length)throw Error('FORM_COLUMNS');
 for(const [i,column] of table.columns.entries())if(column.number!==i+1)throw Error('FORM_COLUMNS');
 const rows=expandReportRows(table);
 const tables=bands.map((band,index)=>{
  const header=band.header.map(r=>'<tr>'+r.map(cell=>'<th'+
   (cell.rowspan?' rowspan="'+cell.rowspan+'"':'')+(cell.colspan?' colspan="'+cell.colspan+'"':'')+
   '>'+esc(cell.text)+'</th>').join('')+'</tr>').join('');
  let group;
  const body=rows.map(row=>{
   if(row.cells.length!==table.columns.length||row.cells.some((c,i)=>c.key!==table.columns[i].key))throw Error('FORM_COLUMNS');
   const groupHeader=row.group!==group&&row.group!=null?
    '<tr><th colspan="'+band.columns.length+'">'+esc(row.groupTitle||'Группа № '+row.group)+'</th></tr>':'';
   group=row.group;
   return groupHeader+'<tr>'+band.columns.map(n=>'<td>'+esc(row.cells[n-1].value)+'</td>').join('')+'</tr>';
  }).join('');
  const grid='<table'+(scrollable?' style="--form-table-min:'+band.columns.length*82+'px"':'')+'><thead>'+
   header+'<tr>'+band.columns.map(n=>'<th>'+n+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table>';
  return '<section><h3>Таблица '+table.table+(index?' (продолжение)':'')+'</h3>'+
   (scrollable?'<div class="mx-form-table-scroll" tabindex="0" aria-label="Таблица '+table.table+'">'+grid+'</div>':grid)+'</section>';
 }).join('');
 const summary=table.summary;
 if(!summary)return tables;
 return tables+(summary.offsetRub==null?'':paragraph('Сумма излишне уплаченного (взысканного) экологического сбора, в отношении которой принято решение о зачете, рублей',summary.offsetRub)+
  paragraph('Реквизиты решения о зачете',summary.offsetDecisionRefs?.join(', ')))+
  paragraph('Итоговая сумма экологического сбора, подлежащая уплате, рублей',summary.payableRub);
}

function reportFootnotes(draft){
 const {notes,prospective}=footnotes[draft.formId];
 const applies=draft.applicableEdition?.effectiveFrom==='2027-01-01';
 return '<section><h2>Сноски к форме</h2>'+notes.map(note=>{
  const number=note.match(/^<(\d+)>/)?.[1];
  return '<p>'+esc(applies&&prospective?.[number]||note)+'</p>';
 }).join('')+'</section>';
}

function reportBody(draft){
 const o=draft.organization;
 const bands=headings[draft.formId];
 if(draft.tables.length!==bands.length)throw Error('FORM_TABLES');
 const year=draft.formId==='PP1990_APP2'?'':paragraph('Отчетный год',draft.year);
 if(draft.formId==='PP750_APP2'||draft.formId==='PP750_APP3'){
  const mass=draft.formId==='PP750_APP2';
  const captions=mass?['1. Информация о товарах, упаковке, ввезенных из государств, не являющихся членами Евразийского экономического союза <2>',
   '2. Информация об упаковке товаров, ввезенных на территорию Российской Федерации <24>']:[
   '1. Информация о товарах, упаковке, ввезенных на территорию Российской Федерации, из государств, не являющихся членами Евразийского экономического союза <2>',
   '2. Информация об упаковке товаров, ввезенных на территорию Российской Федерации <17>'];
  return '<h1>'+esc(titles[draft.formId])+'</h1>'+year+
   '<h2>Раздел I. Общие сведения &lt;1&gt;</h2>'+reportOrganizationFields(o,false).map(([label,value])=>paragraph(label,value)).join('')+
   '<h2>Раздел II. Информация о товарах, упаковке, '+(mass?'ввезенных на территорию Российской Федерации':'отходы от использования которых подлежат утилизации')+'</h2>'+
   draft.tables.map((table,i)=>'<h3>'+esc(captions[i])+'</h3>'+reportTable(table,bands[i],true)).join('')+
   '<h3>К настоящей отчетности прилагаются следующие документы &lt;'+(mass?38:28)+'&gt;</h3><table><thead><tr><th>№ п/п</th><th>Наименование прилагаемого документа</th></tr></thead><tbody>'+
   draft.attachments.map((d,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(d.name)+'</td></tr>').join('')+'</tbody></table>'+
   '<p>Полноту и достоверность сведений, представленных в документе и прилагаемых к нему документах, подтверждаю.</p>'+
   paragraph('Должностное лицо, ответственное за представление отчетности (Ф.И.О.)',draft.signatory?.name??draft.organization?.signerName)+
   paragraph('Дата',draft.signatory?.date)+reportFootnotes(draft);
 }
 const app1=draft.formId==='PP1990_APP1',app3=draft.formId==='PP1990_APP3';
 const captions=app1?[
  '1. Расчет суммы экологического сбора в отношении товаров, упаковки, произведенных на территории Российской Федерации, при производстве которых не использовалось вторичное сырье, произведенное на территории Российской Федерации, товаров, упаковки, ввезенных на территорию Российской Федерации из государств - членов Евразийского экономического союза <2>',
  '2. Расчет суммы экологического сбора в отношении товаров, упаковки, произведенных на территории Российской Федерации, при производстве которых использовалось вторичное сырье, произведенное на территории Российской Федерации <2>, <14>',
  '3. Расчет суммы экологического сбора в отношении упаковки товаров, ввезенных на территорию Российской Федерации из государств - членов Евразийского экономического союза <26>'
 ]:[
  '1. Расчет суммы экологического сбора в отношении товаров, упаковки, ввезенных на территорию Российской Федерации из государств, не являющихся государствами - членами Евразийского экономического союза'+(app3?', за отчетный период':'')+' <2>',
  '2. Расчет суммы экологического сбора в отношении упаковки товаров, ввезенных на территорию Российской Федерации из государств, не являющихся членами Евразийского экономического союза'+(app3?', за отчетный период <35>':' <13>')
 ];
 const sectionI=app1?'Раздел I. Общие сведения <1>':'Раздел I. Общие сведения об импортере товаров, упаковки, в том числе товаров в упаковке <1>';
 return '<h1>'+esc(titles[draft.formId])+'</h1>'+year+
  '<h2>'+esc(sectionI)+'</h2>'+
  (app1?paragraph('Расчет представляется в (Росприроднадзор или его территориальный орган)',draft.recipient):'')+
  reportOrganizationFields(o,app1).map(([label,value])=>paragraph(label.replace('отчетность','расчет'),value)).join('')+
  '<h2>Раздел II. Расчет суммы экологического сбора</h2>'+draft.tables.map((table,i)=>'<h3>'+esc(captions[i])+'</h3>'+reportTable(table,bands[i],true)).join('')+
  '<h3>К настоящему расчету прилагаются следующие документы</h3><table><thead><tr><th>№ п/п</th><th>Наименование прилагаемого документа</th></tr></thead><tbody>'+
  draft.attachments.map((d,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(d.name)+'</td></tr>').join('')+'</tbody></table>'+
  '<p>Полноту и достоверность сведений, представленных в документе и прилагаемых к нему документах, подтверждаю.</p>'+
  paragraph('Должностное лицо, ответственное за представление расчета (Ф.И.О.)',draft.signatory?.name??draft.organization?.signerName)+
  paragraph('Дата',draft.signatory?.date)+reportFootnotes(draft);
}

export function print1990Or750Form(prepared){
 const draft=prepared?.draft;
 if(prepared?.status!=='STAGING_PREPARED_REPORT'||draft?.formId!==prepared.formId||
    draft.organizationId!==prepared.organizationId||!supports1990Or750Form(draft.formId)||
    (draft.year!==undefined&&draft.year!==prepared.year))
  return {status:'BLOCKED',reason:'PREPARED_FORM_REQUIRED'};
 try{
  const [,act,appendix]=draft.formId.match(/^PP(\d+)_APP(\d+)$/);
  const title=titles[draft.formId]??draft.title;
  const body=isApplication(draft.formId)?applicationBody(draft):reportBody(draft);
  const edition=draft.applicableEdition?.edition??draft.source?.edition;
  const appendixCaption=act==='1990'?'к Правилам взимания экологического сбора':
   'к Положению о проведении эксперимента в отношении отдельных групп товаров, в том числе товаров в упаковке';
  const content='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title>'+
   '<style>body{font:13px serif}h1{text-align:center}table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{border:1px solid;padding:4px;overflow-wrap:anywhere}thead{display:table-header-group}tr{break-inside:avoid}@media print{@page{size:'+ (isApplication(draft.formId)?'A4':'A3 landscape') +';margin:12mm}section+section{break-before:page}}@media screen{.mx-form-table-scroll{max-width:100%;overflow-x:auto}.mx-form-table-scroll>table{min-width:var(--form-table-min)}}@media print{.mx-form-table-scroll{overflow:visible}}</style>'+
   '<p><strong>ЧЕРНОВИК MIRLEX — НЕ ДЛЯ ПОДАЧИ.</strong></p>'+
   paragraph('Приложение № '+appendix+' '+appendixCaption,edition?'(редакция '+edition+')':'')+body+'</html>';
  return {status:'DOCUMENT_READY',fileName:draft.formId+'-'+prepared.year+'.html',content,
   mime:'text/html;charset=utf-8',requiresSignature:true,canFileWithAuthority:false};
 }catch{return {status:'BLOCKED',reason:'FORM_LAYOUT_MISMATCH'};}
}
