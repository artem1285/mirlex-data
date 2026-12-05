// PP1486 isolated full active-reservation partition gate. Caller supplies a trusted locked snapshot.
// This module neither authenticates source records nor mutates persistent reservations.
import {previewExport1486RevisionReplacement} from './export1486-revision-replacement.mjs';
const id=x=>typeof x==='string'&&!!x.trim();
const positive=x=>typeof x==='string'&&/^\d{1,24}$/.test(x)&&BigInt(x)>0n;
const fail=(stage,reason)=>({status:'BLOCKED',stage,reason,officialConfirmation:false,publicationAllowed:false});
const key=r=>JSON.stringify([r.documentType.trim(),r.documentNumber.trim(),r.documentLine.trim()]);
const signature=r=>JSON.stringify([r.organizationId,r.year,r.revisionId.trim(),r.lotId.trim(),r.documentType.trim(),r.documentNumber.trim(),r.documentLine.trim(),BigInt(r.grams).toString(),r.evidenceVerified]);
export function previewExport1486VerifiedReplacement(input={}){
 const {organizationId,year,previousRevision,currentRevision,activeReservations,previousRows,currentRows,otherReservations}=input;
 if(!id(organizationId)||!Number.isInteger(year)||year<2024||year>2100||!id(previousRevision)||!id(currentRevision)||previousRevision.trim()===currentRevision.trim()||!Array.isArray(currentRows)||!currentRows.length||!Array.isArray(activeReservations)||!Array.isArray(previousRows)||!previousRows.length||!Array.isArray(otherReservations))return fail('SNAPSHOT','INVALID_CONTEXT');
 const valid=r=>r&&r.organizationId===organizationId&&r.year===year&&id(r.revisionId)&&id(r.lotId)&&['DT','CN23','STAT'].includes(r.documentType)&&id(r.documentNumber)&&id(r.documentLine)&&positive(r.grams)&&r.evidenceVerified===true;
 // Revision identities are checked here before downstream capacity gates can release old rows.
 for(const r of currentRows){if(!valid(r)||!id(r.revisionId)||r.revisionId.trim()!==currentRevision.trim())return fail('SNAPSHOT','CURRENT_REVISION_MISMATCH');}
 const active=new Map();
 for(const r of activeReservations){if(!valid(r))return fail('SNAPSHOT','UNVERIFIED_ACTIVE_RESERVATION');if(r.revisionId.trim()===currentRevision.trim())return fail('SNAPSHOT','CURRENT_REVISION_ALREADY_ACTIVE');const k=key(r);if(active.has(k))return fail('SNAPSHOT','DUPLICATE_ACTIVE_RESERVATION');active.set(k,signature(r));}
 const covered=new Set();
 for(const [replaced,rows] of [[true,previousRows],[false,otherReservations]])for(const r of rows){
  if(!valid(r))return fail('SNAPSHOT','UNVERIFIED_PARTITION_RESERVATION');
  if(replaced&&r.revisionId.trim()!==previousRevision.trim())return fail('SNAPSHOT','REPLACEMENT_REVISION_MISMATCH');
  if(!replaced&&r.revisionId.trim()===previousRevision.trim())return fail('SNAPSHOT','UNRELEASED_PREVIOUS_REVISION');
  const k=key(r);
  if(covered.has(k))return fail('SNAPSHOT','DUPLICATE_PARTITION_RESERVATION');
  covered.add(k);
  if(!active.has(k))return fail('SNAPSHOT','RESERVATION_NOT_ACTIVE');
  if(active.get(k)!==signature(r))return fail('SNAPSHOT','RESERVATION_SNAPSHOT_MISMATCH');
 }
 if(covered.size!==active.size)return fail('SNAPSHOT','UNACCOUNTED_ACTIVE_RESERVATION');
 const result=previewExport1486RevisionReplacement(input);
 if(result.status!=='STAGING')return result;
 return {...result,verifiedPartition:true,activeCount:active.size,replacedCount:previousRows.length,otherCount:otherReservations.length,requiresAuthenticatedSnapshot:true,requiresPersistentTransaction:true};
}
