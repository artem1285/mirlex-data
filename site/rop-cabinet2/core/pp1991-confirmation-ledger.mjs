// Technical cross-procedure PP1991 evidence accounting; NOT Minpromtorg confirmation.
const types=new Set(['ROP_SECONDARY','MANDATORY_SHARE']);
const id=x=>typeof x==='string'&&!!x.trim();
const mass=x=>typeof x==='string'&&/^\d{1,24}$/.test(x)&&BigInt(x)>0n;
const fail=reason=>({status:'BLOCKED',reason,officialConfirmation:false});
export function reconcile1991ConfirmationClaims({organizationId,year,procedure,sourceLines,priorClaims=[],newClaims=[]}){
 if(!id(organizationId)||!Number.isInteger(year)||year<2024||year>2100||!types.has(procedure)||!Array.isArray(sourceLines)||!Array.isArray(priorClaims)||!Array.isArray(newClaims)||!newClaims.length)return fail('INVALID_CONTEXT');
 const sources=new Map(),used=new Map(),seen=new Set();
 for(const r of sourceLines){
  if(!r||r.organizationId!==organizationId||r.year!==year||!id(r.sourceId)||!id(r.lineId)||!mass(r.grams)||r.evidenceVerified!==true)return fail('UNVERIFIED_SOURCE');
  const k=JSON.stringify([r.sourceId.trim(),r.lineId.trim()]);
  if(sources.has(k))return fail('DUPLICATE_SOURCE_LINE');
  sources.set(k,BigInt(r.grams));
 }
 for(const [prior,rows] of [[true,priorClaims],[false,newClaims]])for(const r of rows){
  if(!r||r.organizationId!==organizationId||r.year!==year||!types.has(r.procedure)||!id(r.claimId)||!id(r.sourceId)||!id(r.lineId)||!mass(r.grams)||r.evidenceVerified!==true)return fail('UNVERIFIED_CLAIM');
  if(!prior&&r.procedure!==procedure)return fail('PROCEDURE_MISMATCH');
  const ck=JSON.stringify([r.procedure,r.claimId.trim()]);
  if(seen.has(ck))return fail('DUPLICATE_CLAIM');
  seen.add(ck);
  const k=JSON.stringify([r.sourceId.trim(),r.lineId.trim()]);
  if(!sources.has(k))return fail('UNKNOWN_SOURCE_LINE');
  const next=(used.get(k)||0n)+BigInt(r.grams);
  if(next>sources.get(k))return fail('SOURCE_MASS_OVERCLAIMED');
  used.set(k,next);
 }
 return {status:'STAGING',officialConfirmation:false,requiresPersistentTransaction:true,requiresMinpromtorgDecision:true,procedure,claimCount:newClaims.length,newGrams:newClaims.reduce((a,r)=>a+BigInt(r.grams),0n).toString(),remainingSources:[...sources].map(([sourceKey,total])=>({sourceKey,remainingGrams:(total-(used.get(sourceKey)||0n)).toString()}))};
}
