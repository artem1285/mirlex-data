// PP1991 snapshot partition gate. Caller must authenticate and lock the snapshot.
const id=x=>typeof x==='string'&&x.trim().length>0;
const mass=x=>typeof x==='string'&&/^\d{1,24}$/.test(x)&&BigInt(x)>0n;
const fail=reason=>({status:'BLOCKED',reason,officialConfirmation:false,publicationAllowed:false});
const key=r=>JSON.stringify([r.procedure,r.claimId.trim()]);
const signature=r=>JSON.stringify([r.organizationId,r.year,r.procedure,r.claimId.trim(),r.decisionId.trim(),r.revisionId.trim(),r.sourceId.trim(),r.lineId.trim(),BigInt(r.grams).toString(),r.evidenceVerified]);
export function verify1991ReplacementSnapshot({organizationId,year,procedure,decisionId,revisionId,activeClaims,replacedClaims,otherClaims}={}){
 if(!id(organizationId)||!Number.isInteger(year)||!id(decisionId)||!id(revisionId)||!['ROP_SECONDARY','MANDATORY_SHARE'].includes(procedure)||!Array.isArray(activeClaims)||!Array.isArray(replacedClaims)||!Array.isArray(otherClaims)||!replacedClaims.length)return fail('INVALID_CONTEXT');
 const validate=r=>r&&r.organizationId===organizationId&&r.year===year&&['ROP_SECONDARY','MANDATORY_SHARE'].includes(r.procedure)&&['claimId','decisionId','revisionId','sourceId','lineId'].every(k=>id(r[k]))&&mass(r.grams)&&r.evidenceVerified===true;
 const active=new Map();
 for(const r of activeClaims){if(!validate(r))return fail('UNVERIFIED_ACTIVE_CLAIM');const k=key(r);if(active.has(k))return fail('DUPLICATE_ACTIVE_CLAIM');active.set(k,signature(r));}
 const accounted=new Set();
 for(const [replacement,rows] of [[true,replacedClaims],[false,otherClaims]])for(const r of rows){
  if(!validate(r))return fail('UNVERIFIED_PARTITION_CLAIM');
  if(replacement&&(r.procedure!==procedure||r.decisionId!==decisionId||r.revisionId!==revisionId))return fail('REPLACEMENT_DECISION_MISMATCH');
  const k=key(r);if(accounted.has(k))return fail('DUPLICATE_PARTITION_CLAIM');accounted.add(k);
  if(!active.has(k))return fail('CLAIM_NOT_ACTIVE');
  if(active.get(k)!==signature(r))return fail('CLAIM_SNAPSHOT_MISMATCH');
 }
 if(accounted.size!==active.size)return fail('UNACCOUNTED_ACTIVE_CLAIM');
 return {status:'STAGING',officialConfirmation:false,publicationAllowed:false,requiresAuthenticatedSnapshot:true,requiresPersistentTransaction:true,activeCount:active.size,replacedCount:replacedClaims.length,otherCount:otherClaims.length};
}
