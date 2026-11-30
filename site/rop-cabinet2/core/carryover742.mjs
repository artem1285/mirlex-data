// Internal mass settlement; retain exact obligation and credit until the PP1990 fee-mass field.
const whole=x=>typeof x==='string'&&/^\d{1,20}$/.test(x);
const digits=x=>typeof x==='string'&&/^\d{1,100}$/.test(x);
const gcd=(a,b)=>{while(b){[a,b]=[b,a%b]}return a||1n;};
const fraction=(n,d)=>{const g=gcd(n,d);return {numerator:(n/g).toString(),denominator:(d/g).toString()};};
const display=(n,d)=>n%d===0n?(n/d).toString():null;
export function carryover742({requiredKg,requiredKgFraction,currentKg,priorKg,year,priorYear,identityVerified,priorReportVerified,currentMassVerified,route,feeMassRoundingVerified,exactSecondaryMassVerified}={}){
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
 const used=current+prior<n?current+prior:n,fee=n-used,excess=current>n?current-n:0n;
 const rounded=exactSecondaryMassVerified!==true;
 const feeBasis=rounded?fraction((2n*fee+d)/(2n*d),1n):fraction(fee,d);
 return {status:'STAGING',requiredKg:display(n,d),creditedKg:display(used,d),
  feeMassKg:display(BigInt(feeBasis.numerator),BigInt(feeBasis.denominator)),feeBasisKgExact:feeBasis,nextYearCandidateKg:display(excess,d),
  requiredKgExact:fraction(n,d),creditedKgExact:fraction(used,d),feeMassKgExact:fraction(fee,d),
  nextYearCandidateKgExact:fraction(excess,d),feeMassRounded:rounded&&fee%d!==0n,
  publicationAllowed:false,requiresPersistentAllocation:true};
}
