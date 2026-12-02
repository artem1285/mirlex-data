import catalog from '../../../rop-2414.json' with {type:'json'};
import rates from '../data/pp1041.v2026-03-11.json' with {type:'json'};
import {annualPreview} from '../core/annual-preview.mjs';
import {deriveAnnualMass} from '../core/annual-mass.mjs';
import {displayMoney,addMoney,readMoney} from '../core/exact-money.mjs';
import {reportOrganization} from '../core/report-organization.mjs';
import {year} from './scenario.mjs';

export const activities=['production','packaging','eaeu','nonEaeu'];
export const flags=['export','secondary','recycling'];
const operationTypes=[...activities,...flags,'payment'];
const goodsByCode=new Map(),packagingByCode=new Map();
for(const row of catalog.data){
 if(![1,2].includes(row.section)||!row.okpd)continue;
 const byCode=row.section===1?goodsByCode:packagingByCode;
 byCode.set(row.okpd,byCode.has(row.okpd)?null:row);
}
export function findProductionGoods(query,type){
 const term=query.trim().toLocaleLowerCase('ru');
 if(term.length<2||term.length>150)return [];
 const results=[];
 for(const [code,row] of type==='packaging'?packagingByCode:goodsByCode){
  if(!row||!(code.startsWith(term)||row.name.toLocaleLowerCase('ru').includes(term)))continue;
  const group=catalog.groups[row.group];
  results.push({code,name:row.name,group:row.group,groupName:group.name,norm:row.section===2?75:group.norms[year]});
  if(results.length===30)break;
 }
 return results;
}
export function validateSelections(values,allowed){
 return Array.isArray(values)&&new Set(values).size===values.length&&values.every(value=>allowed.includes(value));
}

export function normalizeOperation(input,profile){
 if(!input||!operationTypes.includes(input.type)||
    (activities.includes(input.type)&&!profile.activities.includes(input.type))||
    (flags.includes(input.type)&&!profile.flags.includes(input.type))||
    typeof input.quantity!=='string'||!/^[1-9][0-9]{0,7}$/.test(input.quantity)||
    typeof input.reference!=='string'||!input.reference.trim()||input.reference.trim().length>150||
    typeof input.code!=='string'||input.code.trim().length>25||
    typeof input.name!=='string'||!input.name.trim()||input.name.trim().length>150||
    typeof input.date!=='string'||!new RegExp('^'+year+'-[0-9]{2}-[0-9]{2}$').test(input.date))return null;
 const date=new Date(input.date);
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==input.date)return null;
 const code=input.code.trim();
 const match=input.type==='production'?goodsByCode.get(code):input.type==='packaging'?packagingByCode.get(code):null;
 if(['production','packaging'].includes(input.type)&&!match&&!(input.type==='packaging'&&!code))return null;
 return {type:input.type,quantity:input.quantity,reference:input.reference.trim(),code,
  name:match?.name??input.name.trim(),date:input.date};
}

export function workContext(organizationId,state){
 const {profileDetails:details}=state;
 const operations=state.operations.filter(entry=>!entry.archived);
 const selected=details.activities??[];
 const profile={id:organizationId,type:details.inn?.length===12?'ip':'legal',name:state.name,
  ...details,activities:selected,flags:details.flags??[],
  roles:[...(selected.some(x=>x==='production'||x==='packaging')?['producer']:[]),
   ...(selected.some(x=>x==='eaeu'||x==='nonEaeu')?['importer']:[])]};
 const goods=new Map();
 for(const entry of operations){
  const match=entry.type==='production'?goodsByCode.get(entry.code):entry.type==='packaging'?packagingByCode.get(entry.code):null;
  if(!match)continue;
  const group=catalog.groups[match.group];
  const key=entry.type+':'+entry.code;
  const row=goods.get(key)??{id:entry.id,name:match.name,okpd:entry.code,group:match.group,
   type:entry.type,normPercent:match.section===2?75:group.norms[year],grossKg:'0',sourceRefs:[]};
  row.grossKg=String(BigInt(row.grossKg)+BigInt(entry.quantity));
  row.sourceRefs.push(entry.id);
  goods.set(key,row);
 }
 const rows=[...goods.values()];
 const totals={};
 for(const entry of operations)totals[entry.type]=String(BigInt(totals[entry.type]??'0')+BigInt(entry.quantity));
 const unsupported=operations.some(entry=>['eaeu','nonEaeu'].includes(entry.type)||entry.type==='packaging'&&!packagingByCode.get(entry.code));
 let gross=0n,required=0n,fee=[0n,1n],feeUnavailable=unsupported||rows.some(row=>row.type==='packaging');
 for(const row of rows){
  if(row.type!=='production')continue;
  gross+=BigInt(row.grossKg);
  const mass=deriveAnnualMass({organizationId,productKey:row.okpd,table:'T1',year,
   grossKg:row.grossKg,exportKg:'0',componentsKg:'0',normPercent:row.normPercent,secondaryMode:'none',
   scopeVerified:true,massEvidenceVerified:true,normVerified:true});
  if(mass.status!=='STAGING_MASS'){feeUnavailable=true;continue;}
  required+=BigInt(mass.requiredKg.numerator);
  const preview=annualPreview({route:'PP742_APP1',year,priorYear:year-1,group:row.group,
   requiredKgFraction:mass.requiredKg,currentKg:'0',priorKg:'0',identityVerified:true,currentMassVerified:true,
   evidenceVerified:true,normMassVerified:true,allocationVerified:true,feeMassRoundingVerified:true},rates);
  if(preview.status!=='STAGING_PREVIEW'){feeUnavailable=true;continue;}
  fee=addMoney(fee,readMoney(preview.grossFeeKopecks));
 }
 const forms={};
 // The scoped operation and its user-declared reference are sufficient for an internal draft.
 // They do not authenticate the primary document or authorize deductions or filing.
 const reportProfile={...profile,roles:[...new Set([...profile.roles,...(rows.length?['producer']:[])])]};
 if(rows.length&&reportOrganization(reportProfile,organizationId)&&
    !unsupported){
  forms.PP741_APP1={organizationId,organization:reportProfile,year,attachments:[],serverEvidenceVerified:true,
   rows:rows.map(row=>({...row,organizationId,year,table:1,origin:'production_rf',
    sourceVerified:true,classificationVerified:true,annual741RouteVerified:true,
    exportKg:'0',priorExportKg:'0',componentsKg:'0',defectiveKg:'0',secondaryProductKg:'0',
    selfComponentsKg:'0',transferredComponentsKg:'0',inputKg:'0',ownInputKg:'0',receivedInputKg:'0'}))};
 }
 return {profile,totals,records:rows,record:{grossKg:String(gross),exportKg:'0'},
  calculation:{requiredKg:Number(required)/100,recycledKg:'0',feeKopecks:feeUnavailable?null:String(displayMoney(fee)),
   sourceRevision:rates.revision},reports:forms};
}
