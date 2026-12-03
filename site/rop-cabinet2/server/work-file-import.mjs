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
export const importBodyLimit=3*1024*1024;

export function importFile(data,extensions){
 const extension=typeof data?.name==='string'?data.name.split('.').at(-1).toLowerCase():'';
 if(!extensions.includes(extension)||data.name.length>255||/[\/\\\x00-\x1f\x7f]/.test(data.name)||typeof data?.file!=='string'||
    data.file.length>4*Math.ceil(maxBytes/3)||data.file.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(data.file))return null;
 const buffer=Buffer.from(data.file,'base64');
 return buffer.length&&buffer.length<=maxBytes?{name:data.name,extension,buffer}:null;
}

function checkWorksheetSize(xml){
 const parser=new SaxesParser();
 parser.on('opentag',({name,attributes})=>{
  const tag=name.split(':').at(-1);
  const reference=tag==='dimension'?attributes.ref:tag==='c'?attributes.r:null;
  if(!reference)return;
  for(const point of reference.split(':')){
   const match=/^([A-Z]{1,2})([1-9]\d{0,3})$/.exec(point);
   if(!match||Number(match[2])>2000)throw Error('Worksheet dimensions exceed import limits');
  }
 });
 parser.on('doctype',()=>{throw Error('Unexpected XML declaration');});
 parser.write(xml).close();
}

function checkZip(buffer,required,{spreadsheet=false}={}){
 return new Promise((resolve,reject)=>{
  zip.fromBuffer(buffer,{lazyEntries:true},(error,archive)=>{
   if(error){reject(error);return;}
   let expanded=0;
   let found=false;
   archive.on('error',reject);
   archive.on('entry',entry=>{
    expanded+=entry.uncompressedSize;
    if(expanded>16*1024*1024||entry.isEncrypted()){
     archive.close();
     reject(Error('Unsupported archive'));
     return;
    }
    found||=entry.fileName===required;
    if(!spreadsheet||!entry.fileName.endsWith('.xml')){archive.readEntry();return;}
    archive.openReadStream(entry,async (error,stream)=>{
     try{
      if(error)throw error;
      const chunks=[];
      for await(const part of stream)chunks.push(part);
      const xml=Buffer.concat(chunks).toString('utf8');
      if(/<(?:[\w.-]+:)?worksheet[\s>]/.test(xml))checkWorksheetSize(xml);
      archive.readEntry();
     }catch(failure){archive.close();reject(failure);}
    });
   });
   archive.on('end',()=>found?resolve():reject(Error('Missing document')));
   if(archive.entryCount>256){archive.close();reject(Error('Unsupported archive'));return;}
   archive.readEntry();
  });
 });
}

const labels={
 name:'полное наименование организации|полное наименование|наименование организации или ип|наименование организации|наименование юридического лица|наименование',
 inn:'инн',kpp:'кпп',ogrn:'огрн\\s*/\\s*огрнип|огрнип|огрн',address:'юридический адрес|адрес места нахождения',
 preparerName:'ответственный за отч[её]тность',legalForm:'организационно-правовая форма',
 registrationDocument:'регистрационный документ',okved:'основной оквэд|оквэд',okpo:'окпо',okato:'окато',oktmo:'октмо',
 phone:'контактный телефон|телефон',preparerPosition:'должность составителя'
};
const labelPattern=new RegExp('^('+Object.values(labels).join('|')+')(?:\\s*[:=–—]\\s*|\\s+|$)(.*)$','iu');
const fieldsByLabel=Object.entries(labels).map(([key,pattern])=>[key,new RegExp('^(?:'+pattern+')$','iu')]);

export function recognizeOrganizationText(text){
 const normalized=text.replace(/^\s*ИНН\s*\/\s*КПП\s*[:=]?\s*(\d{10})\s*[/,;\t ]+\s*(\d{4}[0-9A-Z]{2}\d{3})\s*$/gimu,
  'ИНН: $1\nКПП: $2');
 const cells=normalized.split(/[\r\n\t\u0007\u000b]+/u).map(cell=>cell.replace(/\u00a0/g,' ').trim()).filter(Boolean);
 const fields={},warnings={},conflicts=new Set();
 for(let index=0;index<cells.length;index++){
  const match=labelPattern.exec(cells[index]);
  if(!match)continue;
  const [key]=fieldsByLabel.find(([,pattern])=>pattern.test(match[1]));
  let value=match[2].trim();
  if(!value&&cells[index+1]&&!labelPattern.test(cells[index+1]))value=cells[++index];
  if(!value||conflicts.has(key))continue;
  if(fields[key]&&fields[key]!==value){
   conflicts.add(key);
   delete fields[key];
   warnings[key]='В документе указаны разные значения.';
  }else fields[key]=value;
 }
 for(const [key,value] of Object.entries(fields)){
  const rule=organizationFields[key];
  fields[key]=rule.uppercase?value.toUpperCase():value;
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
const lineHeading='Строка первичного документа';
export const journalTemplate=()=>draftXlsx([{name:'Журнал операций',rows:[[...Object.values(columns),lineHeading]]}]);
const lower=value=>String(value??'').trim().toLocaleLowerCase('ru').replaceAll('ё','е');
const types=new Map(Object.entries(operationLabels).flatMap(([key,label])=>[[lower(key),key],[lower(label),key]]));
const identity=op=>JSON.stringify([op.reportYear,op.type,op.date,lower(op.name),op.code,
 op.type==='payment'?Number(op.quantity.replace(',','.')):op.quantity,lower(op.reference),op.sourceLine??null]);
const inputDate=value=>{
 if(value instanceof Date)return value.toISOString().slice(0,10);
 const text=String(value??'').trim();
 const parts=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);
 return parts?parts.slice(1).reverse().join('-'):text;
};

export async function prepareJournalImport(buffer,{profile,operations,year,operationYear,normalizeOperation}){
 await checkZip(buffer,'xl/workbook.xml',{spreadsheet:true});
 const sheets=await readExcel.readSheetNames(buffer);
 if(sheets.length>12)throw Error('Too many sheets');
 const seen=new Set(operations.map(op=>identity({...op,reportYear:operationYear(op)})));
 const recordSource=workingSourceGuard(operations.filter(op=>operationYear(op)===year));
 const rows=[];
 for(const sheet of sheets){
  const values=await readExcel.default(buffer,{sheet});
  const header=values.slice(0,10).findIndex(row=>row.some(cell=>lower(cell)===lower(columns.type)));
  if(header<0){
   if(values.some(row=>row.some(cell=>cell!==null)))rows.push({sheet,row:1,error:'В первых десяти строках нет заголовка «Вид операции».'});
   continue;
  }
  const headings=values[header].map(lower);
  const indexes=Object.fromEntries(Object.entries(columns).map(([key,label])=>[key,headings.indexOf(lower(label))]));
  if(Object.values(indexes).some(index=>index<0)||Object.values(columns).some(label=>headings.filter(x=>x===lower(label)).length!==1)){
   rows.push({sheet,row:header+1,error:'Требуются уникальные колонки: '+Object.values(columns).join(', ')+'.'});
   continue;
  }
  const lineColumn=headings.indexOf(lower(lineHeading));
  if(lineColumn!==headings.lastIndexOf(lower(lineHeading))){
   rows.push({sheet,row:header+1,error:'Колонка «'+lineHeading+'» должна быть уникальна.'});continue;
  }
  for(const [offset,cells] of values.slice(header+1).entries()){
   if(!cells.some(cell=>cell!==null))continue;
   if(rows.length>=500)throw Error('Too many rows');
   const raw=Object.fromEntries(Object.entries(indexes).map(([key,index])=>[key,cells[index]??'']));
   const type=types.get(lower(raw.type));
   const input={type,date:inputDate(raw.date),name:String(raw.name),code:String(raw.code),
    quantity:String(raw.quantity).trim(),reference:String(raw.reference)};
   const operation=normalizeOperation(input,profile,year);
   const line=String(cells[lineColumn]??'').normalize('NFKC').trim().toLowerCase();
   if(operation&&line)operation.sourceLine=line;
   if(operation)operation.importedFromWorkbook=true;
   const item={sheet,row:header+offset+2,input};
   if(!type)item.error='Неизвестный вид операции.';
   else if(type!=='payment'&&![...profile.activities,...profile.flags].includes(type))item.error='Операция недоступна для выбранных видов деятельности.';
   else if(!operation)item.error='Проверьте дату и период, код, наименование, количество и документ по правилам журнала.';
   else if(line&&!/^[\p{L}\p{N}._/-]{1,40}$/u.test(line))item.error='Проверьте номер строки первичного документа.';
   else if(seen.has(identity(operation))||recordSource(operation))item.error='Дубль операции в журнале или файле.';
   else{item.operation=operation;seen.add(identity(operation));}
   rows.push(item);
  }
 }
 return rows;
}

const digest=buffer=>createHash('sha256').update(buffer).digest('hex');

export function journalProof(file,organizationId,year,version){
 return createHmac('sha256',secret).update(JSON.stringify([organizationId,year,version,file.name,digest(file.buffer)])).digest('hex');
}

export async function saveJournalImport(pool,{organizationId,year,version,subjectId,file,rows}){
 const documentId=randomUUID();
 const snapshots=rows.map(({operation})=>({...operation,id:randomUUID(),documentId}));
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
  [organizationId,JSON.stringify(snapshots),version,year,documentId,file.name,digest(file.buffer),file.buffer,subjectId]);
 return result.rowCount;
}
