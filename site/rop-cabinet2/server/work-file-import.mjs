import {workingRopClassification} from '../core/working-rop-classification.mjs';
import {validJournalSourceLine} from '../staging/work-account.mjs';
import {duplicatesJournalPayment,insertJournalNomenclature,journalNomenclature} from './accounting-nomenclature.mjs';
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

function checkZip(buffer,required,{spreadsheet=false,readRequired=false}={}){
 return new Promise((resolve,reject)=>{
  zip.fromBuffer(buffer,{lazyEntries:true},(error,archive)=>{
   if(error){reject(error);return;}
   let expanded=0;
   let found=false,content;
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
    const capture=readRequired&&entry.fileName===required;
    if(!capture&&(!spreadsheet||!/[.](?:xml|rels)$/i.test(entry.fileName))){archive.readEntry();return;}
    archive.openReadStream(entry,async (error,stream)=>{
     try{
      if(error)throw error;
      const chunks=[];
      for await(const part of stream)chunks.push(part);
      const bytes=Buffer.concat(chunks);
      if(capture)content=bytes;
      else checkWorkbookPart(bytes.toString('utf8'),entry.fileName);
      archive.readEntry();
     }catch(failure){archive.close();reject(failure);}
    });
   });
   archive.on('end',()=>found&&(!readRequired||names.has('[Content_Types].xml'))?
    resolve(content):reject(Error('Missing document')));
   if(archive.entryCount>256){archive.close();reject(new WorkbookImportError('WORKBOOK_ARCHIVE_LIMIT'));return;}
   archive.readEntry();
  });
 });
}

const labels={
 name:'полное и сокращ[её]нное наименование(?: организации| юридического лица)?|полное фирменное наименование(?: организации)?|полное наименование организации|полное наименование|наименование организации или ип|наименование организации|наименование юридического лица|наим\\.? организации|наим\\.?|наименование',
 shortName:'сокращ[её]нное (?:фирменное )?наименование(?: организации)?|сокр\\. наим\\.',
 inn:'инн налогоплательщика|идентификационный номер налогоплательщика(?: \\(инн\\))?|инн',kpp:'код причины постановки на уч[её]т(?: \\(кпп\\))?|кпп',ogrn:'огрн\\s*/\\s*огрнип|основной государственный регистрационный номер(?: \\(огрн\\))?|огрнип|огрн',address:'адрес \\(место нахождения\\)|адрес места жительства|юридический адрес(?: организации)?|адрес места нахождения|юр\\.?\\s*адрес',
 preparerName:'ответственный за отч[её]тность',legalForm:'организационно-правовая форма',
 registrationDocument:'регистрационный документ',okved:'основной оквэд|код оквэд|оквэд',okpo:'окпо',okato:'окато',oktmo:'октмо',
 phone:'конт\\.?\\s*лицо\\s*:\\s*тел\\.?|номер контактного телефона|номер телефона|контактный телефон|телефон(?: / факс)?|тел\\.?',email:'адрес электронной почты|электронная почта|e-mail|email|эл\\.?\\s*почта',preparerPosition:'должность составителя'
};
const labelPattern=new RegExp('^('+Object.values(labels).join('|')+')(?:\\s*[:=–—]\\s*|\\s+|$)(.*)$','iu');
const fieldsByLabel=Object.entries(labels).map(([key,pattern])=>[key,new RegExp('^(?:'+pattern+')$','iu')]);

const bankHeading=/^(?:банковские реквизиты|реквизиты банка|обслуживающий банк|банк получателя|наименование банка|(?:инн|кпп|огрн) банка|банк|бик)(?:$|\s|[:=–—])/iu;
const partyHeading=/^(?:реквизиты (?:организации|предприятия|ип)|сведения об организации|карточка (?:организации|предприятия))\s*[:=–—]?$/iu;
const shortName=/(?:\s|^)(?:сокращ[её]нное (?:фирменное )?наименование|сокр\. наим\.)\s*[:=–—]?\s*/iu;

export function recognizeOrganizationText(text){
 const fields={},warnings={},conflicts=new Set();
 const rows=text.replace(/[\p{Zs}]/gu,' ').split(/\r\n|[\r\n\u000b]/u)
  .map(line=>line.split(/[\t\u0007]/u).map(cell=>cell.trim().replace(/ +/g,' ')));
 function add(key,value){
  if(organizationFields[key].uppercase)value=value.toUpperCase();
  if(!value||conflicts.has(key))return;
  if(fields[key]&&fields[key]!==value){
   conflicts.add(key);
   delete fields[key];
   warnings[key]='В документе указаны разные значения.';
  }else fields[key]=value;
 }
 let inBank=false,inferredLegalForm;
 for(const [rowIndex,row] of rows.entries()){
  for(const [index,cell] of row.entries()){
   if(partyHeading.test(cell)){inBank=false;continue;}
   if(bankHeading.test(cell)){inBank=true;break;}
   // Unlabelled identities in a bank block remain bank data. An explicit
   // organization-only label can still be recovered without opening the block.
   if(inBank){
    const own=/^(ИНН|КПП|ОГРН|ОГРНИП)\s*[:=–—]\s*(\w+)$/iu.exec(cell);
    const key=own&&({инн:'inn',кпп:'kpp',огрн:'ogrn',огрнип:'ogrn'}[own[1].toLowerCase()]);
    if(key&&fields[key]===own[2]){inBank=false;continue;}
   }
   if(inBank&&!/^(?:основной оквэд|код оквэд|оквэд|ответственный за отч[её]тность|должность составителя)(?:\s|[:=–—]|$)/iu.test(cell))continue;
   const pair=/^ИНН\s*[/\\]\s*КПП(?:\s*[:=–—]\s*|\s+|$)/iu.exec(cell);
   if(pair){
    const value=[cell.slice(pair[0].length),...row.slice(index+1)].join(' ').trim();
    const match=/^(\d{10})[ /,;]+(\d{4}[0-9A-Z]{2}\d{3})$/iu.exec(value);
    if(match){add('inn',match[1]);add('kpp',match[2]);}
    break;
   }
   const match=labelPattern.exec(cell);
   if(!match)continue;
   const [key]=fieldsByLabel.find(([,pattern])=>pattern.test(match[1]));
   const next=row.length>1?row[index+1]:rows[rowIndex+1]?.length===1?rows[rowIndex+1][0]:undefined;
   let value=match[2].trim();
   if(!value&&next&&!labelPattern.test(next)&&!bankHeading.test(next)&&!partyHeading.test(next)&&!shortName.test(next))value=next;
   if(key==='name'){
    value=value.replace(/^\(в соответствии с учредительными документами\)\s*[:=–—]?\s*/iu,'');
    const [full,short]=value.split(shortName,2);
    value=full.replace(/[;,]\s*$/u,'').trim();
    const combined=/\s+\(((?:ООО|АО|ПАО|НАО|ЗАО|ОАО|ГУП|МУП)\s+[^\n]+)\)$/iu.exec(value);
    const tidyName=name=>name.replace(/"\s+([^"]*?)\s*"/gu,'"$1"').replace(/\s+"/gu,' "').trim();
    if(combined){value=value.slice(0,combined.index).trim();add('shortName',tidyName(combined[1]));}
    if(short)add('shortName',tidyName(short));
    const form=/^(Общество с ограниченной ответственностью|Публичное акционерное общество|Непубличное акционерное общество|Акционерное общество)(?=\s|$)/iu.exec(value);
    if(form)inferredLegalForm=form[1];
   }
   add(key,value);
  }
 }
 if(!fields.legalForm&&!conflicts.has('legalForm')&&inferredLegalForm)add('legalForm',inferredLegalForm);
 const validation={...fields};
 // Validate an isolated ОГРНИП even when the document omits ИНН.
 if(!validation.inn&&validation.ogrn?.length===15)validation.inn='000000000000';
 for(const [key,error] of Object.entries(organizationErrors(validation,{draft:true}))){
  if(Object.hasOwn(fields,key)){
   delete fields[key];
   warnings[key]=error;
  }
 }
 return {fields,warnings};
}

function docxText(bytes){
 // An ASCII-compatible XML declaration can name the code page explicitly.
 // The BOM and the UTF-16 signature take priority over that declaration.
 const declaration=/^<\?xml\s+[^?]*\bencoding\s*=\s*(['"])([\w-]+)\1/i.exec(bytes.subarray(0,512).toString('latin1'));
 const codePage=declaration?.[2].toLowerCase();
 const encoding=bytes[0]===0xff&&bytes[1]===0xfe||bytes[0]===0x3c&&bytes[1]===0?'utf-16le':
  bytes[0]===0xfe&&bytes[1]===0xff||bytes[0]===0&&bytes[1]===0x3c?'utf-16be':
  ['windows-1251','cp1251'].includes(codePage)?'windows-1251':'utf-8';
 const xml=new TextDecoder(encoding,{fatal:true}).decode(bytes);
 const parser=new SaxesParser({xmlns:true});
 const word=new Set(['http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main']);
 const lines=[];
 let body=false,foundBody=false,run=false,row,paragraph='',cell,previousParagraph=false;
 parser.on('doctype',()=>{throw Error('Unsupported Word XML');});
 parser.on('opentag',({local,uri})=>{
  if(!word.has(uri))return;
  if(local==='body'){body=true;foundBody=true;}
  if(!body)return;
  if(local==='tr')row=[];
  if(local==='tc'){cell='';previousParagraph=false;}
  if(local==='p')paragraph='';
  if(local==='t')run=true;
  if(local==='tab')paragraph+='\t';
  if(local==='br'||local==='cr')paragraph+=cell===undefined?'\n':' ';
 });
 parser.on('text',text=>{if(body&&run)paragraph+=text;});
 parser.on('closetag',({local,uri})=>{
  if(!body||!word.has(uri))return;
  if(local==='t')run=false;
  if(local==='p'){
   if(cell===undefined)lines.push(paragraph);
   else{cell+=(previousParagraph?' ': '')+paragraph;previousParagraph=true;}
  }
  if(local==='tc'){row?.push(cell??'');cell=undefined;}
  if(local==='tr'){if(row)lines.push(row.join('\u0007'));row=undefined;}
  if(local==='body')body=false;
 });
 parser.write(xml).close();
 if(!foundBody)throw Error('Missing Word body');
 return lines.join('\n');
}

export async function readWordText({extension,buffer}){
 if(extension==='docx')return docxText(await checkZip(buffer,'word/document.xml',{readRequired:true}));
 if(!buffer.subarray(0,8).equals(Buffer.from('d0cf11e0a1b11ae1','hex')))throw Error('Invalid DOC');
 return (await new WordExtractor().extract(buffer)).getBody();
}
export async function readOrganizationCard(file){
 return recognizeOrganizationText(await readWordText(file));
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

export const nomenclatureColumns=Object.freeze({
 name:'Наименование',code:'Код',type:'Тип',article:'Артикул',unitMassKg:'Масса единицы, кг',characteristics:'Характеристики'
});
export async function readNomenclatureWorkbook(buffer,{mapping,edits={},withLayout=false}={}){
 await checkZip(buffer,'xl/workbook.xml',{spreadsheet:true});
 const sheets=await readExcel.readSheetNames(buffer);
 if(sheets.length!==1)throw new WorkbookImportError('INVALID_NOMENCLATURE');
 const sheet=await readExcel.default(buffer,{sheet:sheets[0]});
 const width=sheet.reduce((max,row)=>Math.max(max,row.length),0);
 const detected=sheet.slice(0,10).findIndex(row=>row.some(value=>lower(value)===lower(nomenclatureColumns.name)));
 const headerIndex=mapping?.header??detected;
 const header=sheet[headerIndex]??[];
 const indexes=mapping?.columns??Object.fromEntries(Object.entries(nomenclatureColumns).map(([field,label])=>
  [field,header.findIndex(value=>lower(value)===lower(label))]));
 const fields=Object.keys(nomenclatureColumns),required=['name','code','type'];
 const mapped=Object.values(indexes).filter(index=>index!==-1);
 const layout={header:Math.max(0,headerIndex),width,indexes,headers:sheet.slice(0,10).map(row=>row.map(cell=>String(cell??'').slice(0,100)))};
 if(!edits||typeof edits!=='object'||Array.isArray(edits)||Object.keys(edits).length>500||
    mapping&&(!Number.isInteger(headerIndex)||headerIndex<0||headerIndex>=Math.min(10,sheet.length)||
      !mapping.columns||Object.keys(indexes).some(key=>!fields.includes(key))||
      mapped.some(index=>!Number.isInteger(index)||index<0||index>=width)||new Set(mapped).size!==mapped.length))
  throw new WorkbookImportError('INVALID_NOMENCLATURE');
 if(headerIndex<0||required.some(field=>!Number.isInteger(indexes[field])||indexes[field]<0)){
  if(withLayout)return {rows:[],layout,issue:'Сопоставьте обязательные столбцы: наименование, код и тип.'};
  throw new WorkbookImportError('INVALID_NOMENCLATURE');
 }
 const rows=sheet.slice(headerIndex+1).map((cells,index)=>({cells,row:headerIndex+index+2}))
  .filter(({cells})=>cells.some(value=>value!==null&&String(value).trim()));
 if(!rows.length||rows.length>500)throw new WorkbookImportError('INVALID_NOMENCLATURE');
 const validRows=new Set(rows.map(({row})=>String(row)));
 for(const [key,edit] of Object.entries(edits))
  if(!validRows.has(key)||!edit||typeof edit!=='object'||Array.isArray(edit)||Object.entries(edit).some(([field,value])=>!fields.includes(field)||typeof value!=='string'||value.length>500))
   throw new WorkbookImportError('INVALID_NOMENCLATURE');
 const result=rows.map(({cells,row})=>{
  const candidate={...Object.fromEntries(fields.map(field=>[field,String(cells[indexes[field]]??'').trim()])),...edits[row]};
  // The nomenclature export is human-readable; retain support for old technical IDs and mapped edits.
  candidate.type=types.get(lower(candidate.type))??candidate.type;
  return {row,candidate};
 });
 return withLayout?{rows:result,layout}:result.map(({candidate})=>candidate);
}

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

export function journalProof(file,organizationId,year,version,mapping={},edits={},scope=null){
 return createHmac('sha256',secret).update(JSON.stringify([organizationId,year,version,file.name,digest(file.buffer),mapping,edits,scope])).digest('hex');
}

export async function saveJournalImport(pool,{organizationId,year,version,subjectId,file,rows}){
 const documentId=randomUUID();
 const sha256=digest(file.buffer);
 const snapshots=rows.map(({operation,sheet,row})=>({...operation,id:randomUUID(),documentId,workbookSource:{sha256,sheet,row}}));
 const result=await pool.query(`with updated as (
  update mirlex2_demo_scenario set operations=operations || $2::jsonb,version=version+1
   where organization_id=$1 and version=$3 returning version
 ), positions as (
  ${insertJournalNomenclature('$10')}
 ), original as (
  insert into mirlex2_act_original(organization_id,report_year,document_id,version,file_name,mime_type,sha256,content,created_by)
   select $1,$4,$5,1,$6,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',$7,$8,$9
   from updated returning document_id
 ) insert into mirlex2_operation_history(organization_id,operation_id,version,snapshot)
   select $1,(snapshot->>'id')::uuid,updated.version,snapshot
   from updated cross join original cross join jsonb_array_elements($2::jsonb) as entries(snapshot)`,
  [organizationId,JSON.stringify(snapshots),version,year,documentId,file.name,sha256,file.buffer,subjectId,JSON.stringify(journalNomenclature(snapshots))]);
 return result.rowCount;
}
