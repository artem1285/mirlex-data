import {attachCalculationReview} from '../core/block2-exceptions.mjs';
// Server-only calculation reservation boundary. Call only with authenticated
// principal and trusted loaders/resolvers; no browser flags or source IDs accepted.
import {createHash} from 'node:crypto';
import {authorizedBlock2Bundle} from '../core/authorized-block2-bundle.mjs';
import {reserveClaims} from '../core/claim-reservation.mjs';
import {massGrams} from '../core/mass-rounding.mjs';
import {expandPriorExports} from '../core/mixed-export.mjs';
const safe=x=>typeof x==='string'&&/^[a-zA-Z0-9._:-]{1,160}$/.test(x);
const digits=x=>typeof x==='string'&&/^\d{1,24}$/.test(x);
const deny=reason=>({status:'BLOCKED',reason,publicationAllowed:false,officialReportAllowed:false,canFileWithAuthority:false});
function stable(x){
 if(x===null||typeof x!=='object')return x;
 if(Array.isArray(x))return x.map(stable);
 return Object.fromEntries(Object.keys(x).sort().filter(k=>x[k]!==undefined).map(k=>[k,stable(x[k])]));
}
export async function commitBlock2Calculation({db,request,principal,authorize,loadRows,resolveDocument,resolveSource}={}){
 if(!safe(request?.requestId)||!safe(principal?.subjectId)||typeof resolveSource!=='function'||typeof authorize!=='function'||typeof loadRows!=='function')return deny('COMMIT_CONTEXT_REQUIRED');
 let trusted;
 const load=async scope=>{
  const original=await loadRows(scope);
  if(!original||original.authenticated!==true||original.organizationId!==scope.organizationId||original.year!==scope.year||original.subjectId!==scope.subjectId)throw Error('SERVER_CONTEXT_REJECTED');
  trusted=structuredClone(original);
  // These are preflight-local flags, never returned as verified until the
  // transaction actually commits and all authoritative sources resolve.
  if(trusted.allocationControl)trusted.allocationControl.serverReservationVerified=true;
  for(const p of trusted.priorExports||[]){if(p.application)p.application.persistentReservationVerified=true;for(const part of p.parts||[])if(part.application)part.application.persistentReservationVerified=true;}
  for(const g of trusted.guaranteeClaims||[])if(g.application)g.application.persistentReservationVerified=true;
  return trusted;
 };
 let preview;
 try{preview=await authorizedBlock2Bundle(request,principal,async scope=>
  await authorize(scope)===true&&await authorize({...scope,permission:'rop:commit'})===true,load,resolveDocument);}
 catch{return deny('CALCULATION_CONTEXT_REJECTED');}
 if(preview.status!=='STAGING_BLOCK2_BUNDLE')return preview;
 if(preview.results.priorExports.some(x=>!x.appliedToPayable)||
    preview.results.guaranteeClaims?.some(x=>!x.appliedToPayable)||
    preview.results.settlement.moneyRoundingReviewRequired===true)return attachCalculationReview(deny('UNRESOLVED_CALCULATION_ADJUSTMENT'));
 const claims=new Map(),org=request.organizationId,year=request.year;
 async function add(kind,reference,unit,value,record){
  const n=typeof value==='bigint'?value:digits(String(value))?BigInt(value):-1n;
  if(n<0n||n.toString().length>24)throw Error('INVALID_CLAIM_AMOUNT');
  if(!n)return;
  if(typeof reference!=='string'||!reference.trim())throw Error('CLAIM_REFERENCE_REQUIRED');
  const source=await resolveSource(Object.freeze({kind,reference,unit,organizationId:org,year,record}));
  if(source?.verified!==true||source.organizationId!==org||source.unit!==unit||source.kind!==kind||!safe(source.sourceId))throw Error('CLAIM_SOURCE_UNVERIFIED');
  const old=claims.get(source.sourceId);
  if(old&&(old.kind!==kind||old.unit!==unit))throw Error('CLAIM_SOURCE_COLLISION');
  claims.set(source.sourceId,{kind,unit,sourceId:source.sourceId,amount:(BigInt(old?.amount||'0')+n).toString()});
 }
 try{
  const control=trusted.allocationControl;
  for(const a of control?.allocations||[]){
   const ev=control.evidence.find(x=>x.id===a.evidenceId);
   if(!ev)throw Error('CLAIM_EVIDENCE_REQUIRED');
   await add('recycling',a.evidenceId,'mass_grams',massGrams(a.kg,'kg'),{allocation:a,evidence:ev});
  }
  for(const row of trusted.rows){
   if(row.route==='PP742_APP1'&&digits(row.priorKg)&&BigInt(row.priorKg)>0n){
    const e=row.priorCarryoverEvidence;
    if(e?.verified!==true||e.organizationId!==org||e.productKey!==row.productKey||e.year!==year-1||!e.reference)throw Error('CARRYOVER_SOURCE_UNVERIFIED');
    await add('carryover',e.reference,'mass_grams',BigInt(row.priorKg)*1000n,{row,evidence:e});
   }
   if(row.route==='PP750'&&(row.experimentAmounts?.guaranteeFeeKopecks||0)>0)
    await add('guarantee',row.securityEvidence.documentId,'fee_kopecks',row.experimentAmounts.guaranteeFeeKopecks,{row,evidence:row.securityEvidence});
  }
  const expanded=expandPriorExports(trusted.priorExports||[],org,year);
  if(expanded.status!=='STAGING')throw Error(expanded.reason);
  for(const p of expanded.claims){
   const total=p.allocations.reduce((s,a)=>s+BigInt(a.grams),0n);
   await add('export_lot',p.lot.id,'mass_grams',total,p.lot);
   if(p.parentLot)await add('export_lot',p.parentLot.id,'mass_grams',total,p.parentLot);
   for(const a of p.allocations)await add('export_document',a.sourceKey,'mass_grams',a.grams,{allocation:a,lot:p.lot});
  }
  for(const c of trusted.guaranteeClaims||[])for(const g of c.guarantees)
   await add('guarantee',g.id,'fee_kopecks',g.feeKopecks,g);
  for(const d of trusted.decisions||[])if(d.status==='approved')
   await add('offset',d.reference,'fee_kopecks',d.availableKopecks,d);
  if(!claims.size)return {...preview,reservationStatus:'NOT_REQUIRED',persistentClaimReservationVerified:true};
  const scopeFingerprint=createHash('sha256').update(JSON.stringify(stable({
   subjectId:principal.subjectId,organizationId:org,year,rowIds:[...request.rowIds].sort(),
   source:trusted,settlement:preview.results.settlement}))).digest('hex');
  const outcome=await reserveClaims(db,{organizationId:org,requestId:request.requestId,
   claims:[...claims.values()].map(({kind,...c})=>c),scopeFingerprint});
  if(outcome.status!=='RESERVED')return deny('PERSISTENT_RESERVATION_REJECTED');
  return {...preview,reservationStatus:'RESERVED',reservationReplayed:outcome.replayed,
   persistentClaimReservationVerified:true,reservationRequestId:request.requestId};
 }catch(e){return deny(typeof e?.message==='string'&&/^[A-Z_]{1,80}$/.test(e.message)?e.message:'PERSISTENT_RESERVATION_REJECTED');}
}
