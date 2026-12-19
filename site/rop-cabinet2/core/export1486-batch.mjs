// Technical PP1486 staging composition; no customs verification or DB reservation.
import {reserveExportEvidence} from './export1486-evidence.mjs';
import {reconcileExportLotCapacity} from './export1486-lot-capacity.mjs';
const blocked = reason => ({status:'BLOCKED',reason,officialConfirmation:false,publicationAllowed:false});
export function validateExport1486Batch({organizationId,year,lots,allocations,previouslyReserved=[]}) {
 if (!Array.isArray(allocations)||!Array.isArray(previouslyReserved)||!allocations.length) return blocked('INVALID_CONTEXT');
 // Both gates must see the same immutable snapshot; the caller must lock rows in a DB transaction.
 const context={organizationId,year,lots,allocations,previouslyReserved};
 const capacity=reconcileExportLotCapacity(context);
 if(capacity.status!=='STAGING')return blocked(capacity.reason);
 const evidence=reserveExportEvidence({organizationId,allocations,previouslyReserved});
 if(evidence.status!=='STAGING')return blocked(evidence.reason);
 // Both independently validate documents and lot mass; only new allocations are returned.
 const totals=new Map();
 for(const row of allocations){
  const k=row.lotId.trim();
  totals.set(k,(totals.get(k)||0n)+BigInt(row.grams));
 }
 const total=[...totals.values()].reduce((a,b)=>a+b,0n);
 return {status:'STAGING',officialConfirmation:false,publicationAllowed:false,
  requiresPersistentTransaction:true,requiresCustomsVerification:true,
  newGrams:total.toString(),newLotGrams:[...totals].map(([lotId,grams])=>({lotId,grams:grams.toString()})),
  lotBalances:capacity.lots,documentReservations:evidence.reservations};
}
