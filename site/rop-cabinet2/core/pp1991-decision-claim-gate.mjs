// Technical PP1991 claim/decision consistency. No Minpromtorg approval is inferred.
const procedures=new Set(['ROP_SECONDARY','MANDATORY_SHARE']);
const ident=x=>typeof x==='string'&&x.trim().length>0;
const positive=x=>typeof x==='string'&&/^\d{1,24}$/.test(x)&&BigInt(x)>0n;
const blocked=reason=>({status:'BLOCKED',reason,officialConfirmation:false,publicationAllowed:false});
export function reconcile1991DecisionClaim({organizationId,year,procedure,decision,claims,previousClaims=[]}){
 if(!ident(organizationId)||!Number.isInteger(year)||year<2024||year>2100||!procedures.has(procedure)||!Array.isArray(claims)||!Array.isArray(previousClaims)||!claims.length)return blocked('INVALID_CONTEXT');
 if(!decision||decision.organizationId!==organizationId||decision.year!==year||decision.procedure!==procedure||!ident(decision.decisionId)||!ident(decision.revisionId)||decision.state!=='CONFIRMED'||decision.evidenceVerified!==true||!positive(decision.grams))return blocked('UNVERIFIED_DECISION');
 const seen=new Set();let prior=0n,added=0n;
 for(const [old,rows] of [[true,previousClaims],[false,claims]])for(const r of rows){
  if(!r||r.organizationId!==organizationId||r.year!==year||r.procedure!==procedure||r.decisionId!==decision.decisionId||r.revisionId!==decision.revisionId||!ident(r.claimId)||!positive(r.grams)||r.evidenceVerified!==true)return blocked('UNVERIFIED_CLAIM');
  const key=r.claimId.trim();if(seen.has(key))return blocked('DUPLICATE_CLAIM');seen.add(key);
  if(old)prior+=BigInt(r.grams);else added+=BigInt(r.grams);
 }
 const limit=BigInt(decision.grams);
 if(prior+added>limit)return blocked('DECISION_MASS_EXCEEDED');
 return {status:'STAGING',officialConfirmation:false,publicationAllowed:false,requiresAuthenticDecisionVerification:true,requiresPersistentTransaction:true,procedure,decisionId:decision.decisionId,revisionId:decision.revisionId,previousGrams:prior.toString(),newGrams:added.toString(),remainingGrams:(limit-prior-added).toString()};
}
