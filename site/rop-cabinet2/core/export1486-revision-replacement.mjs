// PP1486 isolated revision replacement gate. Read-only STAGING; caller must use one locked snapshot.
import {previewExport1486Recalculation} from './export1486-recalculation.mjs';
import {reconcileExportLotCapacity} from './export1486-lot-capacity.mjs';
import {reserveExportEvidence} from './export1486-evidence.mjs';
const blocked=(stage,reason)=>({status:'BLOCKED',stage,reason,officialConfirmation:false,publicationAllowed:false});
export function previewExport1486RevisionReplacement({organizationId,year,lots,previousRevision,currentRevision,previousRows,currentRows,otherReservations=[]}={}){
 if(!Array.isArray(otherReservations)||!Array.isArray(currentRows)||!currentRows.length)return blocked('CONTEXT','INVALID_CONTEXT');
 const delta=previewExport1486Recalculation({organizationId,year,previousRevision,currentRevision,previousRows,currentRows});
 if(delta.status!=='STAGING')return blocked('REVISION',delta.reason);
 // Previous revision is replaced, not added to current capacity; other reservations remain allocated.
 // A missing old row cannot release reservations belonging to another revision.
 const capacity=reconcileExportLotCapacity({organizationId,year,lots,allocations:currentRows,previouslyReserved:otherReservations});
 if(capacity.status!=='STAGING')return blocked('CAPACITY',capacity.reason);
 const evidence=reserveExportEvidence({organizationId,allocations:currentRows,previouslyReserved:otherReservations});
 if(evidence.status!=='STAGING')return blocked('EVIDENCE',evidence.reason);
 return {status:'STAGING',officialConfirmation:false,publicationAllowed:false,requiresPersistentTransaction:true,requiresLegalReview:true,requiresCustomsVerification:true,previousRevision,currentRevision,deltaGrams:delta.deltaGrams,changes:delta.changes,lotBalances:capacity.lots,currentDocumentReservations:evidence.reservations};
}
