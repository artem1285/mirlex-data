// PP1486 isolated technical revision comparison; not an official recalculation.
const id=x=>typeof x==='string'&&!!x.trim();
const mass=x=>typeof x==='string'&&/^\d{1,24}$/.test(x);
const blocked=reason=>({status:'BLOCKED',reason,officialConfirmation:false,publicationAllowed:false});
function index(rows,org,year){
 const map=new Map();
 for(const r of rows){
  if(!r||r.organizationId!==org||r.year!==year||!id(r.lotId)||!id(r.documentType)||!id(r.documentNumber)||!id(r.documentLine)||!mass(r.grams)||r.evidenceVerified!==true)return {error:'UNVERIFIED_ROW'};
  const key=JSON.stringify([r.lotId.trim(),r.documentType.trim(),r.documentNumber.trim(),r.documentLine.trim()]);
  if(map.has(key))return {error:'DUPLICATE_ROW'};
  map.set(key,BigInt(r.grams));
 }
 return {map};
}
export function previewExport1486Recalculation({organizationId,year,previousRevision,currentRevision,previousRows,currentRows}){
 if(!id(organizationId)||!Number.isInteger(year)||year<2024||year>2100||!id(previousRevision)||!id(currentRevision)||previousRevision===currentRevision||!Array.isArray(previousRows)||!Array.isArray(currentRows))return blocked('INVALID_CONTEXT');
 const before=index(previousRows,organizationId,year);if(before.error)return blocked(before.error);
 const after=index(currentRows,organizationId,year);if(after.error)return blocked(after.error);
 const changes=[...new Set([...before.map.keys(),...after.map.keys()])].sort().flatMap(key=>{
  const a=before.map.get(key)||0n,b=after.map.get(key)||0n;
  return a===b?[]:[{key,previousGrams:a.toString(),currentGrams:b.toString(),deltaGrams:(b-a).toString(),kind:!before.map.has(key)?'ADDED':!after.map.has(key)?'REMOVED':'CHANGED'}];
 });
 const sum=map=>[...map.values()].reduce((a,b)=>a+b,0n);
 const a=sum(before.map),b=sum(after.map);
 return {status:'STAGING',officialConfirmation:false,publicationAllowed:false,requiresPersistentTransaction:true,requiresLegalReview:true,previousRevision,currentRevision,previousGrams:a.toString(),currentGrams:b.toString(),deltaGrams:(b-a).toString(),changes};
}
