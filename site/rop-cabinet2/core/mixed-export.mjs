// PP1486 p.6: distinguish actual paid and recycling-completed portions.
// Mixed lots may be split only using independently verified, disjoint settlement
// portions, never an assumed proportional allocation between legal routes.
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9._:-]{1,160}$/.test(x);
const mass=x=>typeof x==='string'&&/^\d{1,20}$/.test(x);
const deny=reason=>({status:'BLOCKED',reason});
export function expandPriorExports(claims,organizationId,year){
 if(!Array.isArray(claims))return deny('PRIOR_EXPORT_SCOPE');
 const result=[],parentIds=new Set(),childIds=new Set(),claimIds=new Set();
 for(const p of claims){
  if(!p||!id(p.id)||claimIds.has(p.id)||p.organizationId!==organizationId||p.year!==year||p.calculationYear!==year||!id(p.lot?.id)||p.lot.organizationId!==organizationId||p.parentLot!==undefined)return deny('PRIOR_EXPORT_SCOPE');
  claimIds.add(p.id);
  if(p.lot.settlement==='mixed'){
   if(parentIds.has(p.lot.id)||p.lot.verified!==true||p.lot.partitionVerified!==true||!id(p.lot.partitionReference)||!mass(p.lot.originalMassGrams)||!mass(p.lot.previouslyExportedGrams)||!Array.isArray(p.parts)||p.parts.length<2||p.allocations!==undefined||p.application!==undefined)return deny('MIXED_PARTITION_UNVERIFIED');
   parentIds.add(p.lot.id);
   let total=0n,previous=0n,exported=0n;const modes=new Set(),references=new Set();
   for(const part of p.parts){
    const l=part?.lot;
    if(!id(part?.id)||claimIds.has(part.id)||!id(l?.id)||l.id===p.lot.id||childIds.has(l.id)||l.verified!==true||l.homogeneousSettlementVerified!==true||l.organizationId!==organizationId||l.productKey!==p.lot.productKey||l.year!==p.lot.year||!['fee_paid','recycling_completed'].includes(l.settlement)||!id(l.partitionSourceReference)||references.has(l.partitionSourceReference)||!mass(l.originalMassGrams)||!mass(l.previouslyExportedGrams)||BigInt(l.originalMassGrams)===0n||BigInt(l.previouslyExportedGrams)>BigInt(l.originalMassGrams)||!Array.isArray(part.allocations))return deny('MIXED_PARTITION_UNVERIFIED');
    if(part.allocations.some(a=>!mass(a?.grams)||BigInt(a.grams)===0n))return deny('MIXED_PARTITION_UNVERIFIED');
    const allocated=part.allocations.reduce((s,a)=>s+BigInt(a.grams),0n);
    if(allocated+BigInt(l.previouslyExportedGrams)>BigInt(l.originalMassGrams))return deny('PRIOR_LOT_OVERALLOCATED');
    total+=BigInt(l.originalMassGrams);previous+=BigInt(l.previouslyExportedGrams);exported+=allocated;
    childIds.add(l.id);claimIds.add(part.id);references.add(l.partitionSourceReference);modes.add(l.settlement);
    if(allocated>0n)result.push({id:part.id,organizationId,year,calculationYear:year,lot:l,allocations:part.allocations,application:part.application,parentLot:p.lot});
    else if(part.application!==undefined)return deny('MIXED_PARTITION_UNVERIFIED');
   }
   if(modes.size!==2||total!==BigInt(p.lot.originalMassGrams)||previous!==BigInt(p.lot.previouslyExportedGrams)||exported===0n||exported+previous>total)return deny('MIXED_PARTITION_BALANCE');
  }else{
   if(p.parts!==undefined)return deny('MIXED_PARTITION_UNVERIFIED');
   result.push(p);
  }
 }
 for(const p of result){
  if(parentIds.has(p.lot.id)||!p.parentLot&&childIds.has(p.lot.id))return deny('MIXED_PARTITION_REUSED');
 }
 return {status:'STAGING',claims:result};
}
