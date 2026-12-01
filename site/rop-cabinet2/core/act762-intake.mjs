import form762 from '../data/act762-form.staging.json' with {type:'json'};
import {validateActShape} from './act762-shape.mjs';
import {snapshotDigest} from './draft-revisions.mjs';

const rowFields=['id','inputKind','inputName','inputCode','hazardClass','ropGroup','acceptedKg',
 'productName','productOkpd2','standardDocument','productKg','secondaryName','secondaryOkpd2','secondaryUsedKg'];
const siteFields=['registrySiteId','siteAddress','siteCadastralNumber','siteOktmo'];

export const ACT762_TSV_HEADER=[...siteFields,...rowFields].join('\t');
const actFields=[...form762.header.filter(field=>!siteFields.includes(field)), 'ownInfrastructure','registryNumber'];
const pick=(item,fields)=>Object.fromEntries(fields.filter(field=>item[field]!=null).map(field=>[field,item[field]]));

export function extractAct762Rows(tsv) {
 if(typeof tsv!=='string'||tsv.length>1024*1024)throw Error('ACT_IMPORT_SIZE');
 const lines=tsv.replace(/^\uFEFF/,'').replace(/\r?\n$/,'').split(/\r?\n/);
 const fields=[...siteFields,...rowFields];
 // MIRLEX template: UTF-8 TSV with units in kilograms. Cells are literal text.
 if(lines.shift()!==ACT762_TSV_HEADER||!lines.length||lines.length>1000)throw Error('ACT_IMPORT_HEADER');
 const sites=new Map();
 for(const line of lines){
  const values=line.split('\t');
  if(values.length!==fields.length)throw Error('ACT_IMPORT_COLUMNS');
  const obj=Object.fromEntries(fields.map((field,i)=>[field,values[i]]));
  const {registrySiteId,siteAddress,siteCadastralNumber,siteOktmo,...row}=obj;
  if(!registrySiteId)throw Error('ACT_IMPORT_SITE');
  const site=sites.get(registrySiteId)??{registrySiteId,siteAddress,siteCadastralNumber,siteOktmo,rows:[]};
  if(siteAddress!==site.siteAddress||siteCadastralNumber!==site.siteCadastralNumber||siteOktmo!==site.siteOktmo)
   throw Error('ACT_IMPORT_SITE_CONFLICT');
  if(!/^[1-9]\d?$/.test(row.ropGroup)||row.hazardClass&&!/^[1-5]$/.test(row.hazardClass))throw Error('ACT_IMPORT_CODES');
  row.ropGroup=Number(row.ropGroup);
  row.hazardClass=row.hazardClass?Number(row.hazardClass):null;
  site.rows.push(row);
  sites.set(registrySiteId,site);
 }
 return [...sites.values()];
}

const messages={
 REQUIRED:'Заполните обязательное поле.',
 REQUIRED_OR_REVIEW:'Заполните реквизит объекта утилизации.',
 INVALID_DATE:'Укажите существующую дату в формате ГГГГ-ММ-ДД.',
 REVERSED_PERIOD:'Дата завершения не может предшествовать дате начала.',
 INVALID_MASS:'Укажите положительную массу в килограммах.',
 CODE_REVIEW:'Проверьте код ОКПД 2.',
 FKKO_CLASS_REVIEW:'Проверьте код ФККО и класс опасности.',
 DUPLICATE_OR_MISSING:'Укажите уникальный идентификатор строки.',
 INVALID_GROUP:'Укажите номер группы от 1 до 52.',
 INCOMPLETE:'Заполните все реквизиты вторичного сырья.',
 FORM_VERSION_REVIEW:'Проверьте редакцию формы на дату акта.',
 SECONDARY_INPUT_FIELDS_MUST_BE_BLANK:'Уберите поля отхода и повторные сведения о вторсырье.'
};

export function previewAct762Intake({organizationId,year,act,original=null,tableText}={}){
 let input=act;
 try{
  if(tableText!==undefined)input={...act,sites:extractAct762Rows(tableText)};
 }catch(error){return {status:'BLOCKED',reason:error.message,issues:[{path:'tableText',message:'Проверьте заголовок, строки и реквизиты площадки в таблице MIRLEX.'}]};}
 if(!input||typeof organizationId!=='string'||!Number.isInteger(year)||
    (original&&(original.organizationId!==organizationId||original.year!==year||original.storageVerified!==true)))
  return {status:'BLOCKED',reason:'ACT_INTAKE_SCOPE'};
 const sites=Array.isArray(input.sites)?input.sites.map(site=>site&&({
  ...pick(site,siteFields),
  rows:Array.isArray(site.rows)?site.rows.map(row=>row&&pick(row,rowFields)):null
 })):null;
 input={...pick(input,actFields),organizationId,reportingYear:year,sites};
 const checked=validateActShape(input);
 if(checked.status!=='STAGING_SHAPE_PASS')return {...checked,reason:'ACT_SHAPE_REVIEW',
  issues:checked.issues.map(issue=>({...issue,message:messages[issue.reason]??'Проверьте сведения в указанном поле.'}))};
 const binding=original?{documentId:original.documentId,version:original.version,sha256:original.sha256}:null;
 let confirmationDigest;
 try{confirmationDigest=snapshotDigest({act:input,original:binding});}
 catch{return {status:'BLOCKED',reason:'ACT_INTAKE_INVALID'};}
 return {status:'STAGING_ACT_PREVIEW',act:input,confirmationDigest,
  creditedMass:null,officialReportAllowed:false,canFileWithAuthority:false};
}
