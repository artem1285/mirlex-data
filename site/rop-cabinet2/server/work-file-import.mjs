import {workingRopClassification} from '../core/working-rop-classification.mjs';
import {validJournalSourceLine} from '../staging/work-account.mjs';
import {duplicatesJournalPayment} from './accounting-nomenclature.mjs';
import {workingSourceGuard} from '../core/pp1990-working-journal.mjs';
import {draftXlsx} from '../core/draft-xlsx.mjs';
import {createHash,createHmac,randomBytes,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {organizationErrors,organizationFields} from '../core/organization-requisites.mjs';

const require=createRequire(new URL('../staging/package.json',import.meta.url));
const WordExtractor=require('word-extractor');
const readExcel=require('read-excel-file/node');
const zip=require('yauzl');
const {SaxesParser}=require('saxes');
const secret=randomBytes(32);
const maxBytes=2*1024*1024;
export const journalRowLimit=500;
export class WorkbookImportError extends Error {
 constructor(reason,context={}){
  super(reason);
  this.reason=reason;
  this.context=context;
 }
}
export const importBodyLimit=3*1024*1024;

export function importFile(data,extensions){
 const extension=typeof data?.name==='string'?data.name.split('.').at(-1).toLowerCase():'';
 if(!extensions.includes(extension)||data.name.length>255||/[\/\\\x00-\x1f\x7f]/.test(data.name)||typeof data?.file!=='string'||
    data.file.length>4*Math.ceil(maxBytes/3)||data.file.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(data.file))return null;
 const buffer=Buffer.from(data.file,'base64');
 return buffer.length&&buffer.length<=maxBytes?{name:data.name,extension,buffer}:null;
}

function checkWorkbookPart(xml,part){
 const parser=new SaxesParser({xmlns:true});
 let currentRow;
 parser.on('closetag',({local})=>{if(local==='row')currentRow=undefined;});
 parser.on('opentag',({local,attributes})=>{
  const attr=name=>attributes[name]?.value;
  if(local==='row')currentRow=Number(attr('r'))||undefined;
  const reject=reason=>{throw new WorkbookImportError(reason,{part,row:currentRow,sheet:local==='sheet'?attr('name'):undefined});};
  if(local==='Relationship'&&attr('TargetMode')?.toLowerCase()==='external')reject('WORKBOOK_EXTERNAL_LINK');
  if(local==='sheet'&&['hidden','veryHidden'].includes(attr('state')))reject('WORKBOOK_HIDDEN_DATA');
  if((['row','col'].includes(local)&&['1','true'].includes(attr('hidden')))||
     (local==='sheetFormatPr'&&['1','true'].includes(attr('zeroHeight'))))reject('WORKBOOK_HIDDEN_DATA');
  if(local==='mergeCell')reject('WORKBOOK_MERGED_CELLS');
  if(local==='f')reject('WORKBOOK_FORMULA');
  if(local==='c'&&attr('t')==='e')reject('WORKBOOK_CELL_ERROR');
  const reference=local==='dimension'?attr('ref'):local==='c'?attr('r'):null;
  if(!reference)return;
  for(const point of reference.split(':')){
   const match=/^([A-Z]{1,2})([1-9]\d{0,6})$/.exec(point);
   if(!match||Number(match[2])>2000)reject('WORKBOOK_RANGE_LIMIT');
  }
 });
 parser.on('doctype',()=>{throw new WorkbookImportError('WORKBOOK_UNSUPPORTED_XML',{part});});
 parser.write(xml).close();
}

function checkZip(buffer,required,{spreadsheet=false}={}){
 return new Promise((resolve,reject)=>{
  zip.fromBuffer(buffer,{lazyEntries:true},(error,archive)=>{
   if(error){reject(error);return;}
   let expanded=0;
   let found=false;
   const names=new Set();
   archive.on('error',reject);
   archive.on('entry',entry=>{
    expanded+=entry.uncompressedSize;
    if(expanded>16*1024*1024||entry.isEncrypted()||names.has(entry.fileName)){
     archive.close();
     reject(new WorkbookImportError('WORKBOOK_ARCHIVE_LIMIT'));
     return;
    }
    found||=entry.fileName===required;
    names.add(entry.fileName);
    if(spreadsheet&&/(?:^|\/)(?:externalLinks|activeX|embeddings|vbaProject[.]bin)(?:\/|$)/i.test(entry.fileName)){
     archive.close();
     reject(new WorkbookImportError('WORKBOOK_ACTIVE_CONTENT',{part:entry.fileName}));
     return;
    }
    if(!spreadsheet||!/[.](?:xml|rels)$/i.test(entry.fileName)){archive.readEntry();return;}
    archive.openReadStream(entry,async (error,stream)=>{
     try{
      if(error)throw error;
      const chunks=[];
      for await(const part of stream)chunks.push(part);
      const xml=Buffer.concat(chunks).toString('utf8');
      checkWorkbookPart(xml,entry.fileName);
      archive.readEntry();
     }catch(failure){archive.close();reject(failure);}
    });
   });
   archive.on('end',()=>found?resolve():reject(Error('Missing document')));
   if(archive.entryCount>256){archive.close();reject(new WorkbookImportError('WORKBOOK_ARCHIVE_LIMIT'));return;}
   archive.readEntry();
  });
 });
}

const labels={
 name:'полное наименование организации|полное наименование|наименование организации или ип|наименование организации|наименование юридического лица|наим\\.? организации|наим\\.?|наименование',
 inn:'инн',kpp:'кпп',ogrn:'огрн\\s*/\\s*огрнип|огрнип|огрн',address:'юридический адрес|адрес места нахождения|юр\\.?\\s*адрес',
 preparerName:'ответственный за отч[её]тность',legalForm:'организационно-правовая форма',
 registrationDocument:'регистрационный документ',okved:'основной оквэд|код оквэд|оквэд',okpo:'окпо',okato:'окато',oktmo:'октмо',
 phone:'контактный телефон|телефон|тел\\.?',preparerPosition:'должность составителя'
};
const labelPattern=new RegExp('^('+Object.values(labels).join('|')+')(?:\\s*[:=–—]\\s*|\\s+|$)(.*)$','iu');
const fieldsByLabel=Object.entries(labels).map(([key,pattern])=>[key,new RegExp('^(?:'+pattern+')$','iu')]);

export function recognizeOrganizationText(text){
 const normalized=text.replace(/^\s*ИНН\s*\/\s*КПП\s*[:=]?\s*(\d{10})\s*[/,;\t ]+\s*(\d{4}[0-9A-Z]{2}\d{3})\s*$/gimu,
  'ИНН: $1\nКПП: $2');
 const lines=normalized.split(/\r\n|[\r\n\u000b]/u);
 const cells=[];
 for(const raw of lines){
  const line=raw.replace(/\u00a0/g,' ');
  if(!/[\t\u0007]/u.test(line)){cells.push({text:line.trim(),table:false});continue;}
  const parts=line.split(/[\t\u0007]/u);
  for(const [index,part] of parts.entries())cells.push({text:part.trim(),table:true,nextInRow:index+1<parts.length});
 }
 const fields={},warnings={},conflicts=new Set();
 for(let index=0;index<cells.length;index++){
  const cell=cells[index];
  const match=labelPattern.exec(cell.text);
  if(!match)continue;
  const [key]=fieldsByLabel.find(([,pattern])=>pattern.test(match[1]));
  let value=match[2].trim();
  const next=cells[index+1];
  if(!value&&next&&(cell.table?cell.nextInRow:!next.table)&&!labelPattern.test(next.text))value=next.text;
  const rule=organizationFields[key];
  if(rule.uppercase)value=value.toUpperCase();
  if(!value||conflicts.has(key))continue;
  if(fields[key]&&fields[key]!==value){
   conflicts.add(key);
   delete fields[key];
   warnings[key]='В документе указаны разные значения.';
  }else fields[key]=value;
 }
 const validation={...fields};
 // Validate an isolated ОГРНИП even when the document omits ИНН.
 if(!validation.inn&&validation.ogrn?.length===15)validation.inn='000000000000';
 for(const [key,error] of Object.entries(organizationErrors(validation))){
  if(Object.hasOwn(fields,key)){
   delete fields[key];
   warnings[key]=error;
  }
 }
 return {fields,warnings};
}

export async function readOrganizationCard({extension,buffer}){
 if(extension==='docx')await checkZip(buffer,'word/document.xml');
 else if(!buffer.subarray(0,8).equals(Buffer.from('d0cf11e0a1b11ae1','hex')))throw Error('Invalid DOC');
 return recognizeOrganizationText((await new WordExtractor().extract(buffer)).getBody());
}

export const operationLabels={production:'Производство товаров',packaging:'Производство упаковки',eaeu:'Поставка из ЕАЭС',
 nonEaeu:'Поставка вне ЕАЭС',export:'Вывоз',secondary:'Вторичное сырьё',recycling:'Утилизация',payment:'Платёж'};
const columns={type:'Вид операции',date:'Дата',name:'Наименование',code:'Код',quantity:'Количество',reference:'Документ'};
const packagingHeading='Маркировка упаковки';
const lineHeading='Строка первичного документа';
export const journalTemplate=()=>draftXlsx([{name:'Журнал операций',rows:[[...Object.values(columns),lineHeading,packagingHeading]]}]);
const lower=value=>String(value??'').trim().toLocaleLowerCase('ru').replaceAll('ё','е');
const types=new Map(Object.entries(operationLabels).flatMap(([key,label])=>[[lower(key),key],[lower(label),key]]));
const identity=op=>JSON.stringify([op.reportYear,op.type,op.date,lower(op.name),op.packagingMark??op.code,
 op.type==='payment'?Number(op.quantity.replace(',','.')):op.quantity,lower(op.reference),op.sourceLine??null]);
const inputQuantity=(value,type)=>{
 const valueText=String(value??'').trim();
 const compact=/^\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d{1,2})?$/u.test(valueText)?
  valueText.replace(/[ \u00a0\u202f]/gu,''):valueText;
 return type==='payment'&&/^\d+,\d{1,2}$/.test(compact)?compact.replace(',','.'):compact;
};
const inputDate=value=>{
 if(value instanceof Date)return Number.isFinite(value.getTime())?value.toISOString().slice(0,10):'';
 const text=String(value??'').trim();
 const parts=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);
 return parts?parts.slice(1).reverse().join('-'):text;
};

export async function prepareJournalImport(buffer,{profile,operations,year,operationYear,normalizeOperation,operationInputError,mapping={},edits={},layouts=[]}){
 await checkZip(buffer,'xl/workbook.xml',{spreadsheet:true});
 const sheets=await readExcel.readSheetNames(buffer);
 if(sheets.length>12)throw new WorkbookImportError('WORKBOOK_SHEET_LIMIT');
 const seen=new Set(operations.map(op=>identity({...op,reportYear:operationYear(op)})));
 const recordSource=workingSourceGuard(operations.filter(op=>operationYear(op)===year));
 const rows=[];
 let sourceRows=0;
 const mappingKeys=new Set(Object.keys(mapping));
 const editKeys=new Set(Object.keys(edits));
 const originalHash=digest(buffer);
 const imported=new Set(operations.filter(op=>op.workbookSource?.sha256===originalHash)
  .map(op=>JSON.stringify([op.workbookSource.sheet,op.workbookSource.row])));
 const payments=operations.filter(op=>op.type==='payment');
 for(const sheet of sheets){
  const values=await readExcel.default(buffer,{sheet});
  const templateHeader=values.slice(0,10).findIndex(row=>row.some(cell=>lower(cell)===lower(columns.type)));
  const explicit=Object.hasOwn(mapping,sheet)?mapping[sheet]:null;
  mappingKeys.delete(sheet);
  const header=explicit?.header??templateHeader;
  const headings=(values[header]??[]).map(lower);
  const indexes=explicit?.columns??Object.fromEntries(Object.entries(columns).map(([key,label])=>[key,headings.indexOf(lower(label))]));
  const lineColumn=explicit?indexes.sourceLine??-1:headings.indexOf(lower(lineHeading));
  const packagingColumn=explicit?indexes.packagingMark??-1:headings.indexOf(lower(packagingHeading));
  const requiredAndMapped=[...Object.keys(columns).map(key=>indexes[key]),...[lineColumn,packagingColumn].filter(index=>index!==-1)];
  const width=values.reduce((max,row)=>Math.max(max,row.length),0);
  if(width)layouts.push({sheet,header:header<0?0:header,indexes:{...indexes,sourceLine:lineColumn,packagingMark:packagingColumn},width,
   headers:values.slice(0,10).map(row=>row.map(cell=>String(cell??'').slice(0,100)))});
  if(explicit&&(!Number.isInteger(header)||header<0||header>=Math.min(10,values.length)||
   Object.keys(indexes).some(key=>!['sourceLine','packagingMark'].includes(key)&&!Object.hasOwn(columns,key))||
   requiredAndMapped.some(index=>!Number.isInteger(index)||index<0||index>=width)||
   new Set(requiredAndMapped).size!==requiredAndMapped.length))
   throw new WorkbookImportError('INVALID_JOURNAL_MAPPING',{sheet});
  if(header<0){
   if(values.some(row=>row.some(cell=>cell!==null&&String(cell).trim())))rows.push({sheet,row:1,error:'В первых десяти строках нет заголовка «Вид операции». Укажите строку заголовков и сопоставьте столбцы.'});
   continue;
  }
  if(!explicit&&(Object.values(indexes).some(index=>index<0)||Object.values(columns).some(label=>headings.filter(x=>x===lower(label)).length!==1))){
   rows.push({sheet,row:header+1,error:'Требуются уникальные колонки: '+Object.values(columns).join(', ')+'.'});
   continue;
  }
  if(!explicit&&(lineColumn!==headings.lastIndexOf(lower(lineHeading))||packagingColumn!==headings.lastIndexOf(lower(packagingHeading)))){
   rows.push({sheet,row:header+1,error:'Необязательные колонки должны быть уникальны.'});continue;
  }
  const selectedColumns=new Set([...Object.values(indexes),lineColumn,packagingColumn]);
  for(const [offset,cells] of values.slice(header+1).entries()){
   if(!cells.some(cell=>cell!==null&&String(cell).trim()))continue;
   if(++sourceRows>journalRowLimit)throw new WorkbookImportError('WORKBOOK_ROW_LIMIT',{sheet,row:header+offset+2});
   const excelRow=header+offset+2;
   const sourceKey=JSON.stringify([sheet,excelRow]);
   const edit=Object.hasOwn(edits,sourceKey)?edits[sourceKey]:undefined;
   editKeys.delete(sourceKey);
   if(edit===null)continue;
   if(edit!==undefined&&(!edit||Array.isArray(edit)||typeof edit!=='object'||
     Object.entries(edit).some(([key,value])=>!['sourceLine','packagingMark',...Object.keys(columns)].includes(key)||typeof value!=='string'||value.length>250)))
    throw new WorkbookImportError('INVALID_JOURNAL_EDIT',{sheet,row:excelRow});
   const raw=Object.fromEntries(Object.entries(indexes).map(([key,index])=>[key,cells[index]??'']));
   Object.assign(raw,edit);
   const type=types.get(lower(raw.type));
   const input={type,date:inputDate(raw.date),name:String(raw.name),code:String(raw.code),
    quantity:inputQuantity(raw.quantity,type),reference:String(raw.reference),packagingMark:String(edit?.packagingMark??cells[packagingColumn]??'')};
   const operation=normalizeOperation(input,profile,year);
   const line=String(edit?.sourceLine??cells[lineColumn]??'').normalize('NFKC').trim().toLowerCase();
   if(operation&&line)operation.sourceLine=line;
   if(operation)operation.importedFromWorkbook=true;
   const item={sheet,row:header+offset+2,input,sourceLine:line,classification:workingRopClassification(operation??input,year)};
   if(!explicit&&cells.some((cell,column)=>cell!=null&&String(cell).trim()&&!selectedColumns.has(column)))
    item.error='В строке заполнены колонки вне шаблона. Перенесите нужные сведения в колонки импорта.';
   else if(!type)item.error='Неизвестный вид операции.';
   else if(type!=='payment'&&![...profile.activities,...profile.flags].includes(type))item.error='Операция недоступна для выбранных видов деятельности.';
   else if(!operation)item.error=operationInputError?.(input,profile,year)??'Проверьте дату и период, код, наименование, количество и документ по правилам журнала.';
   else if(!validJournalSourceLine(line))item.error='Проверьте номер строки первичного документа.';
   else if(duplicatesJournalPayment(operation,payments))item.error='Платёжный документ уже внесён.';
   else if(imported.has(sourceKey))item.error='Эта строка исходной книги уже импортирована.';
   else if(seen.has(identity(operation))||recordSource(operation))item.error='Дубль операции в журнале или файле.';
   else{item.operation=operation;seen.add(identity(operation));if(operation.type==='payment')payments.push(operation);}
   rows.push(item);
  }
 }
 if(mappingKeys.size||editKeys.size)throw new WorkbookImportError('INVALID_JOURNAL_MAPPING');
 return rows;
}

const digest=buffer=>createHash('sha256').update(buffer).digest('hex');

export function journalProof(file,organizationId,year,version,mapping={},edits={}){
 return createHmac('sha256',secret).update(JSON.stringify([organizationId,year,version,file.name,digest(file.buffer),mapping,edits])).digest('hex');
}

export async function saveJournalImport(pool,{organizationId,year,version,subjectId,file,rows}){
 const documentId=randomUUID();
 const sha256=digest(file.buffer);
 const snapshots=rows.map(({operation,sheet,row})=>({...operation,id:randomUUID(),documentId,workbookSource:{sha256,sheet,row}}));
 const result=await pool.query(`with updated as (
  update mirlex2_demo_scenario set operations=operations || $2::jsonb,version=version+1
   where organization_id=$1 and version=$3 returning version
 ), original as (
  insert into mirlex2_act_original(organization_id,report_year,document_id,version,file_name,mime_type,sha256,content,created_by)
   select $1,$4,$5,1,$6,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',$7,$8,$9
   from updated returning document_id
 ) insert into mirlex2_operation_history(organization_id,operation_id,version,snapshot)
   select $1,(snapshot->>'id')::uuid,updated.version,snapshot
   from updated cross join original cross join jsonb_array_elements($2::jsonb) as entries(snapshot)`,
  [organizationId,JSON.stringify(snapshots),version,year,documentId,file.name,sha256,file.buffer,subjectId]);
 return result.rowCount;
}
