import catalog from '../../../rop-2414.json' with {type:'json'};
import {paymentKopecksFromJournal,formatJournalRubles} from '../core/pp1990-payment-balance.mjs';
import {prepareWorkingFee,workingNormPercent} from '../core/pp1990-working-journal.mjs';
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
export function validateSelections(values,allowed){
 return Array.isArray(values)&&new Set(values).size===values.length&&values.every(value=>allowed.includes(value));
}

export const operationYear=entry=>entry.reportYear??(entry.type==='payment'?year:Number(entry.date.slice(0,4)));
export const workingPeriod=(state,selectedYear)=>state.operations.filter(entry=>operationYear(entry)===selectedYear);

export function normalizeOperation(input,profile,reportYear=year){
 if(!input||!operationTypes.includes(input.type)||
    (activities.includes(input.type)&&!profile.activities.includes(input.type))||
    (flags.includes(input.type)&&!profile.flags.includes(input.type))||
    (input.type==='payment'?paymentKopecksFromJournal(input.quantity)===null:
     typeof input.quantity!=='string'||!/^[1-9][0-9]{0,7}$/.test(input.quantity))||
    typeof input.reference!=='string'||!input.reference.trim()||input.reference.trim().length>150||
    typeof input.code!=='string'||input.code.trim().length>25||
    typeof input.name!=='string'||!input.name.trim()||input.name.trim().length>150||
    typeof input.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(input.date)||
    !(input.type==='payment'?[reportYear,reportYear+1]:[reportYear]).includes(Number(input.date.slice(0,4))))return null;
 const date=new Date(input.date);
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==input.date)return null;
 const code=input.code.trim();
 const match=input.type==='production'?goodsByCode.get(code):input.type==='packaging'?packagingByCode.get(code):null;
 if(['production','packaging'].includes(input.type)&&!match&&!(input.type==='packaging'&&!code))return null;
 return {type:input.type,quantity:input.quantity,reference:input.reference.trim(),code,
  name:match?.name??input.name.trim(),date:input.date,reportYear};
}

export function workingProfile(organizationId,state){
 const {profileDetails:details}=state;
 const selected=details.activities??[];
 return {id:organizationId,type:details.inn?.length===12?'ip':'legal',name:state.name,
  ...details,activities:selected,flags:details.flags??[],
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
