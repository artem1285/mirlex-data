import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {draftXlsx,storedZip} from '../core/draft-xlsx.mjs';
import {importFile,prepareJournalImport,readOrganizationCard,recognizeOrganizationText} from '../server/work-file-import.mjs';
import {activities,flags,normalizeOperation,operationInputError,operationYear} from './work-account.mjs';

const headings=['Вид операции','Дата','Наименование','Код','Количество','Документ','Строка первичного документа'];
import {organizationErrors,organizationFields} from '../core/organization-requisites.mjs';

const config={profile:{activities:['production','packaging','eaeu','nonEaeu'],flags:['export','secondary','recycling']},
 year:2026,operations:[],normalizeOperation,operationInputError,operationYear};
const row=(number,quantity='10')=>['production','2026-03-01','Одеяла','13.92.11.110',quantity,'Документ '+number,'1'];
const xlsx=(...sheets)=>draftXlsx(sheets.map(rows=>({name:'Журнал',rows:[headings,...rows]})));
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg='http://schemas.openxmlformats.org/package/2006/relationships';
const rejection=(error,reason)=>assert.equal(error.reason,reason);

test('Excel capacities 1, 100, 499, 500, 501, 1000, 5000 and 10000 rows',async t=>{
 for(const count of [1,100,499,500,501,1000,5000,10000]){
  const buffer=xlsx(Array.from({length:count},(_,i)=>row(i+1)));
  const start=performance.now();
  if(count<=500)assert.equal((await prepareJournalImport(buffer,config)).filter(item=>item.operation).length,count);
  else await assert.rejects(prepareJournalImport(buffer,config),error=>{
   rejection(error,count<=1000?'WORKBOOK_ROW_LIMIT':'WORKBOOK_RANGE_LIMIT');
   if(count<=1000)assert.equal(error.context.row,503);
   return true;
  });
  const accepted=Boolean(importFile({name:'journal.xlsx',file:buffer.toString('base64')},['xlsx']));
  assert.equal(accepted,count<=1000);
  t.diagnostic(JSON.stringify({rows:count,bytes:buffer.length,apiFileAccepted:accepted,parserMs:Math.round(performance.now()-start)}));
 }
});

test('Excel spacing, date formats, blank rows and uncertain amounts',async()=>{
 const rows=await prepareJournalImport(xlsx(
  [['payment','31.12.2027','Оплата','','1\u202f234,56','А','1'],[],
   [...row(1,'1 234').slice(0,1),'2026-12-31',...row(1,'1 234').slice(2)],
   [...row(2).slice(0,1),'02/03/2026',...row(2).slice(2)],
   row(3,'1,000'),row(4,'1.000'),row(5,'0001'),
   [...row(6).slice(0,1),'29.02.2026',...row(6).slice(2)],
   [...row(7).slice(0,1),'2025-12-31',...row(7).slice(2)],
   [...row(8).slice(0,1),'2026-01-01',...row(8).slice(2)]
  ]),config);
 assert.deepEqual(rows.map(item=>[item.row,item.operation?.quantity??null]),
  [[3,'1234.56'],[5,'1234'],[6,null],[7,null],[8,null],[9,null],[10,null],[11,null],[12,'10']]);
});

test('Excel headers and sources are checked across files, sheets and corrections',async()=>{
 const a=row(1);
 const b=[...a.slice(0,4),'20',a[5],'2'];
 const changed=[...a.slice(0,4),'30',a[5],'1'];
 const otherCode=[...a.slice(0,3),'13.92.11.120',a[4],a[5],'1'];
 const prior=(await prepareJournalImport(xlsx([a]),config))[0].operation;
 const existing={...config,operations:[{...prior,id:'existing'}]};
 const rows=await prepareJournalImport(xlsx([a,b],[changed,b,otherCode]),existing);
 const [extra]=await prepareJournalImport(xlsx([[...a,'Сведения вне шаблона']]),config);
 assert.match(extra.error,/колонки вне шаблона/);
 assert.deepEqual(rows.map(item=>Boolean(item.operation)),[false,true,false,false,false]);
 assert.match(rows[4].error,/Дубль|код/iu);
 const headers=await prepareJournalImport(draftXlsx([
  {name:'Тест',rows:[['Заголовок','Дата']]},
  {name:'Тест',rows:[[...headings,'Код'],row(1)]}
 ]),config);
 assert.match(headers[0].error,/нет заголовка/);
 assert.match(headers[1].error,/уникальные колонки/);
});

function officeBook({sheet='',sheetAttributes='',extra=[],relationships='' }={}){
 return storedZip([
  ['xl/workbook.xml','<workbook xmlns="'+ns+'" xmlns:r="'+office+'"><sheets><sheet name="Журнал" sheetId="1" r:id="rId1" '+sheetAttributes+'/></sheets></workbook>'],
  ['xl/_rels/workbook.xml.rels','<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+office+'/worksheet" Target="worksheets/sheet1.xml"/>'+relationships+'</Relationships>'],
  ['xl/worksheets/sheet1.xml','<worksheet xmlns="'+ns+'">'+sheet+'</worksheet>'],...extra
 ]);
}

test('Excel native date cells and dot decimal amounts preserve the date and value',async()=>{
 const cell=(value,index,line)=>'<c r="'+String.fromCharCode(65+index)+line+'" t="inlineStr"><is><t>'+value+'</t></is></c>';
 const serial=(Date.UTC(2026,2,1)-Date.UTC(1899,11,30))/86400000;
 const byCell=['payment','','Платёж','','12.34','Банк','1'].map((value,index)=>index===1?
  '<c r="B2" s="1"><v>'+serial+'</v></c>':cell(value,index,2));
 const buffer=officeBook({
  sheet:'<sheetData><row r="1">'+headings.map((value,index)=>cell(value,index,1)).join('')+
   '</row><row r="2">'+byCell.join('')+'</row></sheetData>',
  relationships:'<Relationship Id="rId2" Type="'+office+'/styles" Target="styles.xml"/>',
  extra:[['xl/styles.xml','<styleSheet xmlns="'+ns+'"><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>']]
 });
 const [result]=await prepareJournalImport(buffer,config);
 assert.equal(result.operation?.date,'2026-03-01',result.error);
 assert.equal(result.operation.quantity,'12.34');
});

test('Excel rejects formulas, hidden data, merges, external references and malformed structures',async()=>{
 for(const [fixture,reason] of [
  [{sheet:'<sheetData><row r="2"><c r="A2"><f>1+1</f><v>2</v></c></row></sheetData>'},'WORKBOOK_FORMULA'],
  [{sheet:'<sheetData><row r="2"><c r="A2" t="e"><v>#REF!</v></c></row></sheetData>'},'WORKBOOK_CELL_ERROR'],
  [{sheet:'<sheetData><row r="4" hidden="1"/></sheetData>'},'WORKBOOK_HIDDEN_DATA'],
  [{sheetAttributes:'state="veryHidden"'},'WORKBOOK_HIDDEN_DATA'],
  [{extra:[['xl/vbaProject.bin','inert fixture']]},'WORKBOOK_ACTIVE_CONTENT'],
  [{sheet:'<mergeCells><mergeCell ref="A9:B9"/></mergeCells>'},'WORKBOOK_MERGED_CELLS'],
  [{relationships:'<Relationship Id="rId2" Type="'+office+'/hyperlink" Target="https://example.invalid/" TargetMode="External"/>'},'WORKBOOK_EXTERNAL_LINK'],
  [{extra:[['xl/worksheets/sheet1.xml','']]},'WORKBOOK_ARCHIVE_LIMIT'],
  [{extra:[['data.xml','x'.repeat(16*1024*1024)]]},'WORKBOOK_ARCHIVE_LIMIT'],
  [{extra:[['data.xml','<!DOCTYPE test><test/>']]},'WORKBOOK_UNSUPPORTED_XML'],
  [{extra:Array.from({length:255},(_,i)=>['test/'+i,''])},'WORKBOOK_ARCHIVE_LIMIT']
 ]){
  await assert.rejects(prepareJournalImport(officeBook(fixture),config),error=>{rejection(error,reason);return true;});
 }
 await assert.rejects(prepareJournalImport(Buffer.from('not a workbook'),config));
 await assert.rejects(prepareJournalImport(xlsx([row(1)]).subarray(0,80),config));
 const normal=xlsx([row(1)]);
 for(const name of ['journal.docx','../journal.xlsx','journal.xlsx\u0000']){
  assert.equal(importFile({name,file:normal.toString('base64')},['xlsx']),null);
 }
 const small=gzipSync(Buffer.alloc(2*1024*1024+1));
 assert.equal(importFile({name:'journal.xlsx',file:small.toString('base64')},['xlsx']).buffer.length,small.length);
 await assert.rejects(prepareJournalImport(small,config));
});

test('Word DOC and DOCX text, separated tables, aliases and missing or contradictory fields',async()=>{
 const buffer=await readFile(new URL('./acceptance/fixtures/organization-card.doc',import.meta.url));
 assert.equal((await readOrganizationCard({extension:'doc',buffer})).fields.inn,'0199999992');
 const alternate=await readFile(new URL('./acceptance/fixtures/organization-card-alternate.doc',import.meta.url));
 const oldWord=await readOrganizationCard({extension:'doc',buffer:alternate});
 assert.deepEqual(oldWord.fields,{name:'ООО Карточка с таблицей',kpp:'0199AB001',phone:'+7 900 000 00 00'});
 assert.match(oldWord.warnings.inn,/разные значения/);
 const wordNs='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
 const paragraph=text=>'<w:p><w:r><w:t>'+text+'</w:t></w:r></w:p>';
 const table=rows=>'<w:tbl>'+rows.map(parts=>'<w:tr>'+parts.map(text=>'<w:tc>'+paragraph(text)+'</w:tc>').join('')+'</w:tr>').join('')+'</w:tbl>';
 const body=table([['КПП','0199ab001'],['Юр. адрес','']])+paragraph('Посторонний текст')+
  table([['Наим.','ООО Тест'],['КПП','0199AB001']])+paragraph('ИНН: 0199999992')+paragraph('ИНН: 7707083893')+
  paragraph('Тел.: +7 900 000 00 00');
 const docx=storedZip([['[Content_Types].xml','<Types><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
  ['word/document.xml','<w:document xmlns:w="'+wordNs+'"><w:body>'+body+'</w:body></w:document>']]);
 const {fields,warnings}=await readOrganizationCard({extension:'docx',buffer:docx});
 assert.deepEqual(fields,{name:'ООО Тест',kpp:'0199AB001',phone:'+7 900 000 00 00'});
 assert.match(warnings.inn,/разные значения/);
 assert.deepEqual(recognizeOrganizationText('ОГРН\n1260199999993\nИНН / КПП: 0199999992 / 0199AB001').fields,
  {ogrn:'1260199999993',inn:'0199999992',kpp:'0199AB001'});
 await assert.rejects(readOrganizationCard({extension:'docx',buffer}));
 await assert.rejects(readOrganizationCard({extension:'doc',buffer:docx}));
});


test('Organization DOCX preserves Cyrillic runs, separates the bank and accepts varied labels',async()=>{
 const p=text=>'<w:p><w:r><w:t>'+text+'</w:t></w:r></w:p>';
 const row=(...values)=>'<w:tr>'+values.map(value=>'<w:tc>'+p(value)+'</w:tc>').join('')+'</w:tr>';
 const content=p('Полное и сокращённое наименование организации ООО «Тестовая ёлка»; сокращённое наименование: ООО «ТЁ»')+
  '<w:tbl>'+row('Идентификационный номер налогоплательщика (ИНН)','0199999992')+
  row('ИНН / КПП','0199999992','0199ab001')+row('Основной государственный регистрационный номер (ОГРН)','1260199999993')+
  row('ОКВЭД','13.92')+row('ОКПО','01234567')+row('ОКАТО','12345678')+row('ОКТМО','12345678')+'</w:tbl>'+
  '<w:p><w:r><w:t>Юридический адрес:</w:t><w:tab/><w:t>г. Ор</w:t></w:r><w:r><w:t>ёл, ул. Тестовая &amp; дом 1</w:t></w:r></w:p>'+
  p('Номер контактного телефона   +7 (900) 000-00-00')+p('Адрес электронной почты: office@example.invalid')+
  p('Генеральный директор: Тестовый Директор')+p('Банковские реквизиты')+
  '<w:tbl>'+row('Наименование','АО Учебный банк')+row('ИНН','7707083893')+row('КПП','770701001')+
  row('ОГРН','1027700132195')+'</w:tbl>';
 const xml='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+content+'</w:body></w:document>';
 const types='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
 const cp1251=new Map(Array.from({length:256},(_,byte)=>[new TextDecoder('windows-1251').decode(Uint8Array.of(byte)),byte]));
 const encoded=Buffer.from(Array.from('<?xml version="1.0" encoding="windows-1251"?>'+xml,char=>{
  assert.ok(cp1251.has(char));
  return cp1251.get(char);
 }));
 for(const bytes of [Buffer.from(xml),Buffer.concat([Buffer.from([255,254]),Buffer.from(xml,'utf16le')]),encoded]){
  const result=await readOrganizationCard({extension:'docx',buffer:storedZip([['[Content_Types].xml',types],['word/document.xml',bytes]])});
  assert.deepEqual(result,{fields:{name:'ООО «Тестовая ёлка»',shortName:'ООО «ТЁ»',inn:'0199999992',kpp:'0199AB001',ogrn:'1260199999993',
   okved:'13.92',okpo:'01234567',okato:'12345678',oktmo:'12345678',address:'г. Орёл, ул. Тестовая & дом 1',
   phone:'+7 (900) 000-00-00',email:'office@example.invalid'},warnings:{}});
 }
 const bank=recognizeOrganizationText('Банк: Учебный\nИНН 7707083893\nКПП 770701001\nРеквизиты организации\nОКВЭД 13.92');
 assert.deepEqual(bank.fields,{okved:'13.92'});
 const combined=recognizeOrganizationText('Полное наименование: Общество «Ёлка» Сокращённое наименование: ООО «Ёлка»\nБанк: Учебный\nИНН 7707083893\nОКВЭД: 13.92');
 assert.deepEqual(combined.fields,{name:'Общество «Ёлка»',shortName:'ООО «Ёлка»',okved:'13.92'});
 const damaged=recognizeOrganizationText('Полное наименование: ООО Ёлка\nЮридический адрес: г. Ор\uFFFDл');
 assert.deepEqual(damaged.fields,{name:'ООО Ёлка'});
 assert.match(damaged.warnings.address,/повреждённый символ/);
});

test('Required organization fields distinguish legal entities from individual entrepreneurs',()=>{
 const ip={name:'Иван Иванов',inn:'500100732259',ogrn:'304500116000157',address:'Тестовый адрес',preparerName:'Иван Иванов'};
 assert.deepEqual(organizationErrors(ip),{});
 assert.ok(organizationErrors({...ip,kpp:'0199AB001'}).kpp);
 assert.ok(organizationErrors({...ip,inn:'0199999992',ogrn:'1260199999993'}).kpp);
 assert.deepEqual(Object.keys(organizationErrors({})).sort(),['address','inn','kpp','name','ogrn','preparerName']);
});

test('All organization fields and all journal operation types exercise boundary validation',()=>{
 const requisites={name:'Общество с ограниченной ответственностью «Модуль»',shortName:'ООО «Модуль»',inn:'0199999992',kpp:'0199AB001',ogrn:'1260199999993',address:'ул. Тестовая, д. 1',
  preparerName:'Анна О’Коннор',legalForm:'ООО',registrationDocument:'Лист записи № 1',okved:'13.92',
  okpo:'01234567',okato:'12345678',oktmo:'12345678',phone:'+7 (999) 000-00-00',email:'office@example.invalid',preparerPosition:'Эколог'};
 assert.deepEqual(Object.keys(requisites).sort(),Object.keys(organizationFields).sort());
 assert.deepEqual(organizationErrors(requisites),{});
 for(const [name,rule] of Object.entries(organizationFields)){
  assert.ok(organizationErrors({...requisites,[name]:'Я'.repeat(rule.max+1)})[name],name);
  assert.ok(organizationErrors({...requisites,[name]:requisites[name]+'\u0000'})[name],name);
  assert.equal(Boolean(organizationErrors({...requisites,[name]:' '})[name]),Boolean(rule.required||name==='kpp'),name);
 }
 const roles=[...activities,...flags,'payment'];
 for(const type of roles){
  const values={type,date:'2026-01-01',name:'  Строка «№ 1»  ',reference:'  № 1 / A-B & C <документ>  ',
   code:type==='production'?'13.92.11.110':type==='packaging'?'16.24.11.110':'',quantity:type==='payment'?'0.01':'1'};
  const valid=normalizeOperation(values,config.profile,2026);
  assert.equal(valid.reference,'№ 1 / A-B & C <документ>');
  const invalid={
   name:['','a'.repeat(151),'Тест\nстрока','Тест\ud800'],
   reference:['','a'.repeat(151),'Док\u0000умент'],
   code:['1'.repeat(26),'13.92\n.11.110'],
   quantity:['','0','-1','1e3','1,23','100000000'],
   date:['','1.1.2026','2026-02-29','2025-12-31','2026-13-01','2026-04-31']
  };
  for(const [field,candidates] of Object.entries(invalid))for(const value of candidates)
   assert.equal(normalizeOperation({...values,[field]:value},config.profile,2026),null,[type,field,value].join(' / '));
  assert.ok(normalizeOperation({...values,date:'2026-12-31',quantity:type==='payment'?'99999999.99':'99999999'},config.profile,2026));
  assert.equal(Boolean(normalizeOperation({...values,date:'2027-12-31'},config.profile,2026)),type==='payment');
 }
});

test('Five and ten thousand populated compact rows reach the workbook range guard',async()=>{
 for(const count of [5000,10000]){
  const content=Array.from({length:count},(_,index)=>'<row r="'+(index+1)+'"><c r="A'+(index+1)+'"><v>1</v></c></row>').join('');
  const buffer=officeBook({sheet:'<sheetData>'+content+'</sheetData>'});
  assert.ok(importFile({name:'stress.xlsx',file:buffer.toString('base64')},['xlsx']));
  await assert.rejects(prepareJournalImport(buffer,config),error=>{rejection(error,'WORKBOOK_RANGE_LIMIT');return true;});
 }
});
