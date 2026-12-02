// PP1991 replacement preview only. Caller supplies one authenticated, locked snapshot.
// Replaced claims must be excluded from priorClaims; other live claims must remain.
import {preview1991ClaimRevisionDelta} from './pp1991-revision-delta.mjs';
import {validate1991ClaimBatch} from './pp1991-claim-batch.mjs';
const fail=(stage,reason)=>({status:'BLOCKED',stage,reason,officialConfirmation:false,publicationAllowed:false});
export function preview1991ClaimReplacement({organizationId,year,procedure,previousRevision,currentRevision,previousClaims,currentClaims,otherClaims=[],decisions,selectedRevision,sourceLines}={}){
 if(!Array.isArray(previousClaims)||!Array.isArray(currentClaims)||!currentClaims.length||!Array.isArray(otherClaims))return fail('CONTEXT','INVALID_CONTEXT');
 const delta=preview1991ClaimRevisionDelta({organizationId,year,procedure,previousRevision,currentRevision,previousClaims,currentClaims});
 if(delta.status!=='STAGING')return fail('REVISION',delta.reason);
 // Refuse ambiguous identity overlap rather than silently dropping a live reservation.
 const previousKeys=new Set(previousClaims.map(r=>JSON.stringify([r.procedure,r.claimId.trim()])));
 for(const claim of otherClaims){
  if(!claim||typeof claim.claimId!=='string'||typeof claim.procedure!=='string')return fail('CONTEXT','INVALID_OTHER_CLAIM');
  if(previousKeys.has(JSON.stringify([claim.procedure,claim.claimId.trim()])))return fail('CONTEXT','OVERLAPPING_LIVE_CLAIM');
 }
 const batch=validate1991ClaimBatch({organizationId,year,procedure,decisions,selectedRevision,sourceLines,priorClaims:otherClaims,newClaims:currentClaims});
 if(batch.status!=='STAGING')return fail(batch.stage,batch.reason);
 return {status:'STAGING',officialConfirmation:false,publicationAllowed:false,requiresPersistentTransaction:true,requiresAuthenticDecisionVerification:true,requiresLegalReview:true,previousRevision,currentRevision,deltaGrams:delta.deltaGrams,changes:delta.changes,decisionRemainingGrams:batch.decisionRemainingGrams,remainingSources:batch.remainingSources};
}
