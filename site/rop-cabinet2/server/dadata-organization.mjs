import {kppPattern} from '../core/organization-requisites.mjs';

const api='https://suggestions.dadata.ru/suggestions/api/4_1/rs/';
const clip=(value,max)=>typeof value==='string'&&value.trim()&&value.trim().length<=max?value.trim():undefined;

function requisites(suggestion){
 const p=suggestion?.data;
 if(!p||!['LEGAL','INDIVIDUAL'].includes(p.type)||!/^\d{10}(?:\d{2})?$/.test(p.inn??''))return null;
 const fields={
  name:clip(p.name?.full_with_opf??p.name?.short_with_opf??suggestion.value,150),
  inn:p.inn,kpp:clip(p.kpp,9),ogrn:clip(p.ogrn,15),
  address:clip(p.address?.unrestricted_value??p.address?.value,250),
  okved:clip(p.okved,8),okpo:clip(p.okpo,10),okato:clip(p.okato,11),oktmo:clip(p.oktmo,11),
  legalForm:clip(p.opf?.short??p.opf?.full,60)
 };
 return fields.name?Object.fromEntries(Object.entries(fields).filter(([,value])=>value!==undefined)):null;
}

export function createOrganizationLookup(token,transport=fetch){
 let windowStart=0,used=0;
 return async input=>{
  const query=typeof input?.query==='string'?input.query.trim():'';
  const exact=/^\d{10}(?:\d{2})?$/.test(query);
  const branch=input?.kpp;
  if(query.length<3||query.length>150||/[\p{C}\u2028\u2029]/u.test(query)||
     (branch!=null&&(!exact||typeof branch!=='string'||!kppPattern.test(branch))))
   return {status:400,reason:'ORGANIZATION_LOOKUP_QUERY'};
  if(!token)return {status:503,reason:'ORGANIZATION_LOOKUP_UNAVAILABLE'};
  if(Date.now()-windowStart>=60000){windowStart=Date.now();used=0;}
  if(used>=60)return {status:429,reason:'ORGANIZATION_LOOKUP_LIMIT'};
  used++;
  try{
   const response=await transport(api+(exact?'findById/party':'suggest/party'),{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(4500),
    headers:{Accept:'application/json','Content-Type':'application/json',Authorization:'Token '+token},
    body:JSON.stringify({query,count:8,...(branch?{kpp:branch}:{})})
   });
   if(!response.ok)return {status:503,reason:'ORGANIZATION_LOOKUP_UNAVAILABLE'};
   const result=await response.json();
   if(!Array.isArray(result?.suggestions))return {status:503,reason:'ORGANIZATION_LOOKUP_UNAVAILABLE'};
   const items=result.suggestions.slice(0,8).map(requisites).filter(item=>item&&
    (!exact||item.inn===query)&&(!branch||item.kpp===branch));
   return {status:200,items};
  }catch{return {status:503,reason:'ORGANIZATION_LOOKUP_UNAVAILABLE'};}
 };
}
