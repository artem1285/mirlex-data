// Exact arithmetic for verified, explicitly mapped statutory adjustments.
// Does not confer legal eligibility or authorize filing.
const integer=x=>typeof x==='string'&&/^\d{1,24}$/.test(x);
export function roundNonnegativeFraction(numerator,denominator){
 if(!integer(numerator)||!integer(denominator)||BigInt(denominator)===0n)throw Error('INVALID_FRACTION');
 const n=BigInt(numerator),d=BigInt(denominator);
 return ((2n*n+d)/(2n*d)).toString();
}
export function applyVerifiedAdjustment({organizationId,year,formId,rowId,base,adjustments}={}){
 const deny=reason=>({status:'BLOCKED',reason,publicationAllowed:false});
 if(!organizationId||!Number.isInteger(year)||!formId||!rowId||!integer(base)||!Array.isArray(adjustments))return deny('CONTEXT_REQUIRED');
 let remaining=BigInt(base);const ids=new Set();
 for(const a of adjustments){
  if(!a||!a.id||ids.has(a.id)||a.organizationId!==organizationId||a.year!==year||a.formId!==formId||a.rowId!==rowId||a.legalMappingVerified!==true||a.persistentReservationVerified!==true||a.unit!=='kopeck'||!integer(a.amount))return deny('UNVERIFIED_ADJUSTMENT');
  ids.add(a.id);const value=BigInt(a.amount);
  if(value>remaining)return deny('ADJUSTMENT_EXCEEDS_BALANCE');
  remaining-=value;
 }
 return {status:'STAGING_ADJUSTED',baseKopecks:base,payableKopecks:remaining.toString(),publicationAllowed:false};
}
