// Technical staging guard for PP1486. Not an official customs/export confirmation.
const digits = x => typeof x === 'string' && /^\d{1,24}$/.test(x);
const positive = x => digits(x) && BigInt(x)>0n;
const nonempty = x => typeof x === 'string' && x.trim().length>0;
const block = reason => ({status:'BLOCKED',reason,officialConfirmation:false});
export function reconcileExportLotCapacity({organizationId,year,lots,allocations,previouslyReserved=[]}) {
 if(!nonempty(organizationId)||!Number.isInteger(year)||year<2024||year>2100||!Array.isArray(lots)||!Array.isArray(allocations)||!Array.isArray(previouslyReserved)||!lots.length||!allocations.length)return block('INVALID_CONTEXT');
 const limits=new Map(),claimed=new Map(),seen=new Set();
 for(const lot of lots){
  if(!lot||lot.organizationId!==organizationId||lot.year!==year||!nonempty(lot.lotId)||!digits(lot.availableGrams)||lot.sourceVerified!==true)return block('UNVERIFIED_LOT');
  const key=lot.lotId.trim();if(limits.has(key))return block('DUPLICATE_LOT');
  limits.set(key,BigInt(lot.availableGrams));
 }
 for(const rows of [previouslyReserved,allocations]){
  for(const row of rows){
   if(!row||row.organizationId!==organizationId||row.year!==year||!nonempty(row.lotId)||!nonempty(row.documentType)||!nonempty(row.documentNumber)||!nonempty(row.documentLine)||!positive(row.grams)||row.evidenceVerified!==true)return block('UNVERIFIED_ALLOCATION');
   const lotId=row.lotId.trim();if(!limits.has(lotId))return block('UNKNOWN_LOT');
   const key=JSON.stringify([row.documentType.trim(),row.documentNumber.trim(),row.documentLine.trim()]);
   if(seen.has(key))return block('DOCUMENT_LINE_REUSED');seen.add(key);
   claimed.set(lotId,(claimed.get(lotId)||0n)+BigInt(row.grams));
   if(claimed.get(lotId)>limits.get(lotId))return block('LOT_CAPACITY_EXCEEDED');
  }
 }
 return {status:'STAGING',officialConfirmation:false,requiresPersistentTransaction:true,lots:[...limits].map(([lotId,available])=>({lotId,availableGrams:available.toString(),reservedGrams:claimed.get(lotId)?.toString()||'0',remainingGrams:(available-(claimed.get(lotId)||0n)).toString()}))};
}
