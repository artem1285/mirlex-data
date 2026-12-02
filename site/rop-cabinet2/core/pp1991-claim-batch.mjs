// PP1991 staging composition: revision, decision capacity and physical source capacity.
// Inputs MUST originate from one authenticated, transactionally locked snapshot.
import {reconcile1991DecisionVersions} from './pp1991-decision-versions.mjs';
import {reconcile1991DecisionClaim} from './pp1991-decision-claim-gate.mjs';
import {reconcile1991ConfirmationClaims} from './pp1991-confirmation-ledger.mjs';
const fail=(stage,reason)=>({status:'BLOCKED',stage,reason,officialConfirmation:false,publicationAllowed:false});
export function validate1991ClaimBatch({organizationId,year,procedure,decisions,selectedRevision,sourceLines,priorClaims=[],newClaims=[]}={}){
 const versions=reconcile1991DecisionVersions({organizationId,year,procedure,decisions,selectedRevision});
 if(versions.status!=='STAGING')return fail('DECISION_VERSION',versions.reason);
 if(!Array.isArray(priorClaims)||!Array.isArray(newClaims)||newClaims.length===0)return fail('CLAIM_BATCH','INVALID_CONTEXT');
 // The source ledger accepts prior claims from both procedures; the decision gate must
 // only count claims tied to the selected decision, never claims from another decision.
 const selected=decisions.find(d=>d.revisionId.trim()===selectedRevision.trim());
 // An active reservation on another revision of this same decision must not vanish
 // from the quota merely because selectedRevision changed. Fail closed pending
 // an authenticated atomic revision migration or explicit release.
 if(priorClaims.some(c=>c&&c.procedure===procedure&&c.decisionId===selected.decisionId&&c.revisionId!==selected.revisionId))return fail('DECISION_CAPACITY','STALE_DECISION_RESERVATION');
 const ownPrior=priorClaims.filter(c=>c&&c.procedure===procedure&&c.decisionId===selected.decisionId&&c.revisionId===selected.revisionId);
 const decision=reconcile1991DecisionClaim({organizationId,year,procedure,decision:selected,claims:newClaims,previousClaims:ownPrior});
 if(decision.status!=='STAGING')return fail('DECISION_CAPACITY',decision.reason);
 const source=reconcile1991ConfirmationClaims({organizationId,year,procedure,sourceLines,priorClaims,newClaims});
 if(source.status!=='STAGING')return fail('SOURCE_CAPACITY',source.reason);
 return {status:'STAGING',officialConfirmation:false,publicationAllowed:false,requiresAuthenticDecisionVerification:true,requiresPersistentTransaction:true,requiresMinpromtorgDecision:true,procedure,decisionId:decision.decisionId,revisionId:decision.revisionId,newGrams:decision.newGrams,decisionRemainingGrams:decision.remainingGrams,remainingSources:source.remainingSources};
}
