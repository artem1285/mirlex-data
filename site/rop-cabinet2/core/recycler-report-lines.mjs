// PP742 appendix 1 note 12: separate recycler contracts/acts per product.
// One obligation total, with checked individual operation masses and provenance.
import {massGrams} from './mass-rounding.mjs';
const str=x=>typeof x==='string'&&x.trim().length>0;
const bad=reason=>({status:'BLOCKED',reason});
const fields=['registryNumber','selfRecycledKg','contractRecycledKg','outputName','outputOkpd','outputKg','actRefs','contractRefs'];
export function recyclerReportLines({organizationId,year,obligationId,group,currentKg,selfRecycledKg,contractRecycledKg,lines,usedAllocations=new Set()}){
 if(!Array.isArray(lines)||lines.length<1||!str(obligationId))return bad('RECYCLER_LINES_REQUIRED');
 const ids=new Set(),pending=new Set(),values=[];
 let current=0n,self=0n,other=0n;
 try{
  for(const l of lines){
   if(!l||!str(l.id)||ids.has(l.id)||l.organizationId!==organizationId||l.year!==year||l.obligationId!==obligationId||l.group!==group||l.verified!==true||l.registryVerified!==true||l.allocationVerified!==true||!str(l.registryNumber)||!str(l.actRefs)||!str(l.outputName)||!str(l.outputOkpd)||!Array.isArray(l.allocationIds)||!l.allocationIds.length||!['self','contract'].includes(l.mode))return bad('RECYCLER_LINE_SCOPE');
   ids.add(l.id);
   for(const a of l.allocationIds){if(!str(a)||pending.has(a)||usedAllocations.has(a))return bad('RECYCLER_ALLOCATION_REUSED');pending.add(a);}
   const a=massGrams(l.selfRecycledKg,'kg'),b=massGrams(l.contractRecycledKg,'kg'),output=massGrams(l.outputKg,'kg');
   if(output===0n||a+b===0n||l.mode==='self'&&(b!==0n||l.contractRefs)||l.mode==='contract'&&(a!==0n||!str(l.contractRefs)))return bad('RECYCLER_LINE_MASS_OR_DOCUMENT');
   current+=a+b;self+=a;other+=b;
   values.push({id:l.id,values:Object.fromEntries(fields.map(k=>[k,l[k]??null]))});
  }
  if(current!==massGrams(currentKg,'kg')||self!==massGrams(selfRecycledKg,'kg')||other!==massGrams(contractRecycledKg,'kg'))return bad('RECYCLER_LINES_MASS_MISMATCH');
 }catch{return bad('RECYCLER_LINE_MASS_OR_DOCUMENT');}
 for(const a of pending)usedAllocations.add(a);
 return {status:'STAGING',first:values[0].values,continuationRows:values.slice(1),allocationIds:[...pending]};
}
