// PP1991 isolated technical decision/revision gate. Not a Minpromtorg decision or filing.
const validId=x=>typeof x==='string'&&x.trim().length>0;
const grams=x=>typeof x==='string'&&/^\d{1,24}$/.test(x);
const blocked=reason=>({status:'BLOCKED',reason,officialConfirmation:false,publicationAllowed:false});
export function reconcile1991DecisionVersions({organizationId,year,procedure,decisions,selectedRevision}){
 if(!validId(organizationId)||!Number.isInteger(year)||year<2024||year>2100||!['ROP_SECONDARY','MANDATORY_SHARE'].includes(procedure)||!Array.isArray(decisions)||!validId(selectedRevision))return blocked('INVALID_CONTEXT');
 const seen=new Set(),byRevision=new Map();
 for(const d of decisions){
  if(!d||d.organizationId!==organizationId||d.year!==year||d.procedure!==procedure||!validId(d.revisionId)||!validId(d.decisionId)||!['DRAFT','SUBMITTED','CONFIRMED','REJECTED','SUPERSEDED'].includes(d.state)||!grams(d.grams)||d.evidenceVerified!==true)return blocked('INVALID_DECISION');
  const key=JSON.stringify([d.revisionId.trim(),d.decisionId.trim()]);
  if(seen.has(key))return blocked('DUPLICATE_DECISION');
  seen.add(key);
  if(byRevision.has(d.revisionId.trim()))return blocked('AMBIGUOUS_REVISION');
  byRevision.set(d.revisionId.trim(),d);
 }
 const selected=byRevision.get(selectedRevision.trim());
 if(!selected)return blocked('REVISION_NOT_FOUND');
 if(selected.state!=='CONFIRMED')return blocked('NOT_CONFIRMED');
 if([...byRevision.values()].some(d=>d!==selected&&d.state==='CONFIRMED'))return blocked('MULTIPLE_ACTIVE_CONFIRMATIONS');
 return {status:'STAGING',officialConfirmation:false,publicationAllowed:false,requiresAuthenticDecisionVerification:true,requiresPersistentTransaction:true,procedure,selectedRevision:selected.revisionId,decisionId:selected.decisionId,confirmedGrams:BigInt(selected.grams).toString()};
}
