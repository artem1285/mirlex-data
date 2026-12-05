// PP1991 isolated replacement with complete active-reservation partition verification.
// The caller MUST supply one authenticated, transactionally locked source snapshot.
import {verify1991ReplacementSnapshot} from './pp1991-replacement-snapshot.mjs';
import {preview1991ClaimReplacement} from './pp1991-claim-replacement.mjs';
const blocked=(stage,reason)=>({status:'BLOCKED',stage,reason,officialConfirmation:false,publicationAllowed:false});
export function preview1991VerifiedReplacement(input={}){
 const {organizationId,year,procedure,decisions,selectedRevision,activeClaims,previousClaims,otherClaims}=input;
 if(!Array.isArray(decisions)||typeof selectedRevision!=='string'||!selectedRevision.trim())return blocked('CONTEXT','INVALID_DECISION_CONTEXT');
 const matches=decisions.filter(d=>d&&d.organizationId===organizationId&&d.year===year&&d.procedure===procedure&&typeof d.revisionId==='string'&&d.revisionId.trim()===selectedRevision.trim());
 if(matches.length!==1||typeof matches[0].decisionId!=='string'||!matches[0].decisionId.trim())return blocked('CONTEXT','AMBIGUOUS_SELECTED_DECISION');
 const snapshot=verify1991ReplacementSnapshot({organizationId,year,procedure,decisionId:matches[0].decisionId,revisionId:matches[0].revisionId,activeClaims,replacedClaims:previousClaims,otherClaims});
 if(snapshot.status!=='STAGING')return blocked('SNAPSHOT',snapshot.reason);
 const result=preview1991ClaimReplacement(input);
 if(result.status!=='STAGING')return result;
 return {...result,verifiedPartition:true,activeCount:snapshot.activeCount,replacedCount:snapshot.replacedCount,otherCount:snapshot.otherCount,requiresAuthenticatedSnapshot:true,requiresPersistentTransaction:true};
}
