// Internal mass settlement; retain exact obligation and credit until the PP1990 fee-mass field.
const whole=x=>typeof x==='string'&&/^\d{1,20}$/.test(x);
const digits=x=>typeof x==='string'&&/^\d{1,100}$/.test(x);
const gcd=(a,b)=>{while(b){[a,b]=[b,a%b]}return a||1n;};
const fraction=(n,d)=>{const g=gcd(n,d);return {numerator:(n/g).toString(),denominator:(d/g).toString()};};
const display=(n,d)=>n%d===0n?(n/d).toString():null;
export function carryover742({requiredKg,requiredKgFraction,currentKg,priorKg,year,priorYear,identityVerified,priorReportVerified,currentMassVerified,route,feeMassRoundingVerified,exactSecondaryMassVerified,originalRequiredKgExact}={}){
 const bad=reason=>({status:'BLOCKED',reason,publicationAllowed:false});
 if(route!=='PP742_APP1'||![2025,2026,2027].includes(year)||priorYear!==year-1||identityVerified!==true||currentMassVerified!==true)return bad('SCOPE_UNVERIFIED');
 if(!whole(currentKg)||!whole(priorKg))return bad('INVALID_MASS');
 let n,d;
 if(requiredKgFraction!==undefined){
  if((feeMassRoundingVerified!==true&&exactSecondaryMassVerified!==true)||!digits(requiredKgFraction?.numerator)||!digits(requiredKgFraction?.denominator)||BigInt(requiredKgFraction.denominator)===0n)return bad('MASS_ROUNDING_REVIEW');
  n=BigInt(requiredKgFraction.numerator);d=BigInt(requiredKgFraction.denominator);
  if(requiredKg!=null&&(!whole(requiredKg)||BigInt(requiredKg)*d!==n))return bad('REQUIRED_MASS_CONFLICT');
 }else{
  if(!whole(requiredKg))return bad('INVALID_MASS');
  n=BigInt(requiredKg);d=1n;
 }
 const current=BigInt(currentKg)*d,prior=BigInt(priorKg)*d;
 if(prior>0n&&priorReportVerified!==true)return bad('PRIOR_REPORT_REQUIRED');
 const used=current+prior<n?current+prior:n,fee=n-used;
 let excessN=current>n?current-n:0n,excessD=d;
 // PP742 app.1 table 2 note 35: future excess is measured against
 // the original normative mass (column 11), not reduced mass (column 14).
 if(exactSecondaryMassVerified===true){
  if(!digits(originalRequiredKgExact?.numerator)||!digits(originalRequiredKgExact?.denominator)||BigInt(originalRequiredKgExact.denominator)===0n)return bad('ORIGINAL_NORM_REQUIRED');
  const on=BigInt(originalRequiredKgExact.numerator),od=BigInt(originalRequiredKgExact.denominator);
  if(on*d<n*od)return bad('ORIGINAL_NORM_CONFLICT');
  excessN=BigInt(currentKg)*od>on?BigInt(currentKg)*od-on:0n;excessD=od;
 }
 const rounded=exactSecondaryMassVerified!==true;
 const feeBasis=rounded?fraction((2n*fee+d)/(2n*d),1n):fraction(fee,d);
 return {status:'STAGING',requiredKg:display(n,d),creditedKg:display(used,d),
  feeMassKg:display(BigInt(feeBasis.numerator),BigInt(feeBasis.denominator)),feeBasisKgExact:feeBasis,nextYearCandidateKg:display(excessN,excessD),
  requiredKgExact:fraction(n,d),creditedKgExact:fraction(used,d),feeMassKgExact:fraction(fee,d),
  nextYearCandidateKgExact:fraction(excessN,excessD),feeMassRounded:rounded&&fee%d!==0n,
  publicationAllowed:false,requiresPersistentAllocation:true};
}
