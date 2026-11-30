// Server-only bridge. Never accept allocations or source IDs from HTTP body.
import {reserveClaims} from '../core/claim-reservation.mjs';
import {assessAllocation} from '../core/allocation-guard.mjs';
const blocked=reason=>({status:'BLOCKED',reason,publicationAllowed:false});
export async function reserveVerifiedRecycling(db,{organizationId,requestId,year,control}){
 if(!control||!Array.isArray(control.allocations)||!Number.isInteger(year))return blocked('CONTROL_REQUIRED');
 // Validate evidence before transaction; this flag is local validation only,
 // not returned to callers until persistent reservation actually succeeds.
 const checked=assessAllocation({...control,serverReservationVerified:true});
 if(checked.status!=='STAGING_ALLOCATION_CONSISTENT')return blocked(checked.reason);
 const sums=new Map();
 for(const a of control.allocations){
  if(a.reportingYear!==year)return blocked('YEAR_MISMATCH');
  const [whole,fraction='']=a.kg.split('.');
  const grams=BigInt(whole)*1000n+BigInt(fraction.padEnd(3,'0'));
  sums.set(a.evidenceId,(sums.get(a.evidenceId)||0n)+grams);
 }
 if(!sums.size)return {status:'NO_CLAIMS',control:null};
 const claims=[...sums].map(([sourceId,value])=>({sourceId,unit:'mass_grams',amount:value.toString()}));
 try{
  const result=await reserveClaims(db,{organizationId,requestId,claims});
  if(result.status!=='RESERVED')return blocked('RESERVATION_FAILED');
  return {...result,control:{...control,serverReservationVerified:true}};
 }catch{return blocked('PERSISTENT_RESERVATION_REJECTED');}
}
