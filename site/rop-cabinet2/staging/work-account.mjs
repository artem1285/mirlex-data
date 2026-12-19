import catalog from '../../../rop-2414.json' with {type:'json'};
import {paymentKopecksFromJournal,formatJournalRubles} from '../core/pp1990-payment-balance.mjs';
import {prepareWorkingFee,workingNormPercent} from '../core/pp1990-working-journal.mjs';
import {goodsTnved,materialMark,workingRopClassification} from '../core/working-rop-classification.mjs';
import {year} from './scenario.mjs';

export const activities=['production','packaging','eaeu','nonEaeu'];
export const journalOperationLimit=10000;
export const flags=['export','secondary','recycling'];
const operationTypes=[...activities,...flags,'payment'];
const goodsByCode=new Map(),packagingByCode=new Map();
for(const row of catalog.data){
 if(![1,2].includes(row.section)||!row.okpd)continue;
 const byCode=row.section===1?goodsByCode:packagingByCode;
 byCode.set(row.okpd,byCode.has(row.okpd)?null:row);
}
export function findProductionGoods(query,type,reportYear=year){
 const term=query.trim().toLocaleLowerCase('ru');
 if(term.length<2||term.length>150)return [];
 const results=[];
 for(const [code,row] of type==='packaging'?packagingByCode:goodsByCode){
  if(!row||!(code.startsWith(term)||row.name.toLocaleLowerCase('ru').includes(term)))continue;
  const group=catalog.groups[row.group];
  results.push({code,name:row.name,group:row.group,groupName:group.name,norm:workingNormPercent(row.group,reportYear)});
  if(results.length===30)break;
 }
 return results;
}
export function findImportGoods(query,reportYear){
 const term=query.trim().toLocaleLowerCase('ru').replace(/\s*\/\s*/g,'/');
 if(term.length<2||term.length>150)return [];
 const digits=term.replace(/\s/g,'');
 const mark=/^([a-z-]+)\/(\d+)$/.exec(term);
 const results=[];
 for(const row of catalog.data){
  if(row.section===3){
   if(!mark||!(mark[1]==='-'||row.markings?.includes(mark[1].toUpperCase())))continue;
   const number=Number(mark[2]);
   if(!row.packagingCodes?.some(code=>Number(code)===number)&&
      !row.packagingRanges?.some(([start,end])=>number>=Number(start)&&number<=Number(end)))continue;
   const group=catalog.groups[row.group];
   results.push({code:mark[1].toUpperCase()+'/'+number,name:group.name,group:row.group,groupName:group.name,norm:workingNormPercent(row.group,reportYear)});
  }else{
   const numeric=/^\d{2,10}$/.test(digits);
   for(const rule of row.tnRules??[]){
    if(numeric?!(rule.codeDigits.startsWith(digits)||digits.startsWith(rule.codeDigits)):
      !row.name.toLocaleLowerCase('ru').includes(term))continue;
    const group=catalog.groups[row.group];
    results.push({code:digits.length===10&&numeric?digits:rule.codeDigits,name:row.name,group:row.group,
     groupName:group.name,norm:workingNormPercent(row.group,reportYear),candidate:Boolean(rule.isFrom||rule.codeDigits.length!==10)});
   }
  }
  if(results.length>=30)break;
 }
 return [...new Map(results.map(item=>[JSON.stringify([item.code,item.name,item.group]),item])).values()].slice(0,30);
}

export function packagingMaterials(){
 return catalog.data.filter(row=>row.section===3).map(row=>({name:row.name,group:row.group,
  groupName:catalog.groups[row.group].name,markings:row.markings??[],codes:row.packagingCodes??[],ranges:row.packagingRanges??[]}));
}
export function normalizePackagingDetails(input,operation){
 const group=input.packagingGroup;
 const actual=input.actualMarking;
 const status=input.packagingStatus;
 const domestic=operation.type==='packaging';
 const imported=importTypes.includes(operation.type);
 const reference=domestic?input.materialReference:operation.packagingMark;
 if(group!=null||actual||domestic&&reference){
  if(!(imported||domestic)||!Number.isInteger(group)||typeof reference!=='string')return false;
  const classify=mark=>workingRopClassification({
   type:'eaeu',code:'',name:operation.name,packagingGroup:group,packagingMark:mark
  },operation.reportYear);
  const assessment=classify(reference);
  const material=assessment.positions[0];
  if(assessment.status!=='listed'||material.section!==3)return false;
  if(imported)operation.packagingGroup=group;
  operation.packagingMaterial={group,name:material.name,reference:material.code};
  if(actual){
   if(typeof actual!=='string'||actual.length>40||/[\p{Cc}\p{Cs}]/u.test(actual))return false;
   const cleaned=actual.normalize('NFKC').trim().toUpperCase().replace(/\s*[/ ]\s*(?=\d+$)/,'/');
   const candidate=classify(/^\d{1,2}$/.test(cleaned)?'-/'+cleaned:cleaned);
   if(candidate.status!=='listed'||candidate.positions[0].name!==material.name)return false;
   operation.actualMarking=cleaned;
   operation.actualMarkingRaw=actual;
  }
 }

 if(status){
  if(!['none','unknown'].includes(status)||operation.packagingGroup||!['production','eaeu','nonEaeu'].includes(operation.type))return false;
  operation.packagingStatus=status;
 }
 return true;
}

export function canLinkSupply(type,supplyType){
 if(type==='secondary')return ['production','packaging'].includes(supplyType);
 return ['export','recycling'].includes(type)&&activities.includes(supplyType);
}
export function validateSelections(values,allowed){
 return Array.isArray(values)&&new Set(values).size===values.length&&values.every(value=>allowed.includes(value));
}

export const operationYear=entry=>entry.reportYear??(entry.type==='payment'?year:Number(entry.date.slice(0,4)));
export const workingPeriod=(state,selectedYear)=>state.operations.filter(entry=>operationYear(entry)===selectedYear);

function journalText(value,max,{required=false}={}){
 return typeof value==='string'&&(!required||Boolean(value.trim()))&&value.trim().length<=max&&
  !/[\p{Cc}\p{Cs}\u2028\u2029]/u.test(value);
}


 // Customs details are declared source data, never verified credit.
export function normalizeExportDetails(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const keys=['type','destination','sourceLineKey','tnved','tnvedName','description','declarationNumber','cn23RegistrationNumber','postalTrackingNumber','statFormRegistrationNumber','grossKg','netKg','additionalQuantity','additionalUnitApplicable','thirdParty','transferDocumentRefs'];
 if(Object.keys(value).some(k=>!keys.includes(k)))return null;
 const out={};
 for(const k of keys){
  if(k==='transferDocumentRefs'){
   const refs=value[k]??[];
   if(!Array.isArray(refs)||refs.length>30||new Set(refs).size!==refs.length||refs.some(ref=>typeof ref!=='string'||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}):[1-9][0-9]{0,8}$/i.test(ref)))return null;
   out[k]=refs;
  }else if(['additionalUnitApplicable','thirdParty'].includes(k)){
   if(typeof value[k]!=='boolean')return null;
   out[k]=value[k];
  }else if(value[k]!==undefined){
   if(!journalText(value[k],k==='description'?1000:250))return null;
   out[k]=value[k].trim();
  }
 }
 if(!['DT','CN23','STAT'].includes(out.type)||out.destination!==(out.type==='STAT'?'EAEU':'NON_EAEU'))return null;
 return out;
}

// User-declared material data; this must never become verified evidence.
export function normalizeSecondaryDetails(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const fields=['procedure','sourceLineId','secondaryName','secondaryOkpd2','grade','qualityCharacteristics','totalRawMassKg','ropBaseMassKg','totalUsedSecondaryKg','eligibleUsedSecondaryKg','usedEligibleSecondaryKg','openingStockKg','receivedKg','otherInKg','otherOutKg','closingStockKg','suppliers','receiptDocumentsAndUpstreamConfirmation','receiptDocumentsAndUpstreamRegistry','note'];
 if(Object.keys(value).some(k=>!fields.includes(k))||!['ROP','SHARE'].includes(value.procedure))return null;
 const out={};
 for(const k of fields){
  if(value[k]===undefined)continue;
  if(!journalText(value[k],1000))return null;
  out[k]=value[k].trim();
 }
 return out;
}

export function validJournalSourceLine(line){
 return /^[\p{L}\p{N}._/-]{0,40}$/u.test(line);
}

const importTypes=['eaeu','nonEaeu'];
function journalCodes(input){
 let code=input.code.trim();
 if((input.type==='production'||input.type==='packaging')&&/^\d{6,9}$/.test(code))
  code=[code.slice(0,2),code.slice(2,4),code.slice(4,6),code.slice(6)].filter(Boolean).join('.');
 const declared=(input.packagingMark??'').trim().toUpperCase();
 // Older clients used CODE/NUMBER in the code column. Store it separately.
 if(importTypes.includes(input.type)&&!declared&&materialMark.test(code.toUpperCase()))
  return {code:'',packagingMark:code.toUpperCase()};
 return {code,packagingMark:declared};
}

export function operationInputError(input,profile,reportYear=year){
 if(!input||!operationTypes.includes(input.type))return 'Проверьте вид операции.';
 if((activities.includes(input.type)&&!profile.activities.includes(input.type))||
    (flags.includes(input.type)&&!profile.flags.includes(input.type)))return 'Операция недоступна для выбранных видов деятельности.';
 if(!journalText(input.name,150,{required:true}))return 'Укажите наименование до 150 символов без переносов строк.';
 if(!journalText(input.reference,150,{required:true}))return 'Укажите документ до 150 символов без переносов строк.';
 if(input.sourceLine!=null&&(!journalText(input.sourceLine,40)||!validJournalSourceLine(input.sourceLine.normalize('NFKC').trim())))
  return 'Укажите номер строки первичного документа до 40 символов.';
 if(!journalText(input.code,25))return 'Укажите код до 25 символов без переносов строк.';
 if(input.exportDetails!==undefined&&input.exportDetails!==null&&(input.type!=='export'||!normalizeExportDetails(input.exportDetails)))return 'Проверьте реквизиты документа о вывозе.';
 if(input.secondaryDetails!==undefined&&input.secondaryDetails!==null&&(input.type!=='secondary'||!normalizeSecondaryDetails(input.secondaryDetails)))return 'Проверьте сведения о вторичном сырье.';
 const payment=input.type==='payment';
 if(payment?paymentKopecksFromJournal(input.quantity)===null:
    typeof input.quantity!=='string'||!/^[1-9][0-9]{0,7}$/.test(input.quantity))
  return payment?'Укажите положительную сумму в рублях с точностью до копеек.':'Укажите от 1 до 99 999 999 целых килограммов.';
 const activeYears=payment?[reportYear,reportYear+1]:[reportYear];
 const date=typeof input.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(input.date)?new Date(input.date):null;
 if(!date||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==input.date||
    !activeYears.includes(date.getUTCFullYear()))return 'Укажите существующую дату за '+activeYears.join(' или ')+' год.';
 if(input.packagingMark!=null&&!journalText(input.packagingMark,14))return 'Проверьте маркировку упаковки.';
 const {code,packagingMark}=journalCodes(input);
 if(packagingMark&&(!importTypes.includes(input.type)||code||!materialMark.test(packagingMark)))
  return 'Укажите маркировку импортной упаковки отдельно от кода товара.';
 if(importTypes.includes(input.type)&&code&&!goodsTnved.test(code))return 'Код ТН ВЭД ЕАЭС должен состоять из десяти цифр.';
 if((input.type==='production'&&!goodsByCode.get(code))||
    (input.type==='packaging'&&code&&!packagingByCode.get(code)))return 'Выберите подходящий код ОКПД 2 из каталога.';
 return null;
}

export function normalizeOperation(input,profile,reportYear=year){
 if(operationInputError(input,profile,reportYear))return null;
 const {code,packagingMark}=journalCodes(input);
 const sourceLine=input.sourceLine?.normalize('NFKC').trim().toLowerCase();
 const rop=workingRopClassification({...input,code,packagingMark},reportYear);
 return {type:input.type,quantity:input.quantity,reference:input.reference.trim(),code,
  name:input.name.trim(),...(packagingMark?{packagingMark}:{}),...(rop?{ropStatus:rop.status}:{}),date:input.date,reportYear,...(sourceLine?{sourceLine}:{}),...(input.type==='export'&&input.exportDetails?{exportDetails:normalizeExportDetails(input.exportDetails)}:{}),...(input.type==='secondary'&&input.secondaryDetails?{secondaryDetails:normalizeSecondaryDetails(input.secondaryDetails)}:{})};
}

export function workingProfile(organizationId,state){
 const {profileDetails:details}=state;
 const selected=details.activities??[];
 return {id:organizationId,type:details.inn?.length===12?'ip':'legal',name:state.name,
  ...details,activities:selected,flags:(details.flags??[]).filter(flag=>flag!=='secondary'||selected.some(type=>type==='production'||type==='packaging')),
  roles:[...(selected.some(x=>x==='production'||x==='packaging')?['producer']:[]),
   ...(selected.some(x=>x==='eaeu'||x==='nonEaeu')?['importer']:[])]};
}

export function workContext(organizationId,state,confirmedPayments=[],workingEvidence={},reportYear=year){
 const operations=workingPeriod(state,reportYear).filter(entry=>!entry.archived);
 const profile=workingProfile(organizationId,state);
 const totals={};
 let payments=0n;
 for(const entry of operations){
  if(entry.type==='payment')payments+=paymentKopecksFromJournal(entry.quantity)??0n;
  else totals[entry.type]=String(BigInt(totals[entry.type]??'0')+BigInt(entry.quantity));
 }
 if(payments)totals.payment=formatJournalRubles(payments);
 const historicalRoles=operations.flatMap(entry=>['production','packaging'].includes(entry.type)?['producer']:
  ['eaeu','nonEaeu'].includes(entry.type)?['importer']:[]);
 const reportProfile={...profile,roles:[...new Set([...profile.roles,...historicalRoles])]};
 const result=prepareWorkingFee({organizationId,year:reportYear,profile:reportProfile,operations,confirmedPayments,verifiedEvidence:workingEvidence.evidence});
 if(workingEvidence.reason)result.calculation.evidenceWarning=workingEvidence.reason;
 return {...result,profile,totals};
}
