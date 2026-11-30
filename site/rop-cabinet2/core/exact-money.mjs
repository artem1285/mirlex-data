// Exact money arithmetic. Half-up kopecks are for display only until official
// monetary precision is confirmed; exact fractions remain authoritative in preview.
const digits=x=>typeof x==='string'&&/^\d{1,160}$/.test(x);
export function normalizeMoney(n,d=1n){
 if(typeof n!=='bigint'||typeof d!=='bigint'||n<0n||d<=0n)throw Error('INVALID_MONEY');
 let a=n,b=d;while(b)[a,b]=[b,a%b];
 const g=a||1n;return [n/g,d/g];
}
export function readMoney(value){
 if(!digits(value?.numerator)||!digits(value?.denominator))throw Error('INVALID_MONEY');
 return normalizeMoney(BigInt(value.numerator),BigInt(value.denominator));
}
export const moneyJson=([n,d])=>({numerator:n.toString(),denominator:d.toString(),unit:'kopeck'});
export const addMoney=([n,d],[m,e])=>normalizeMoney(n*e+m*d,d*e);
export function subtractMoney([n,d],[m,e]){
 if(n*e<m*d)throw Error('NEGATIVE_MONEY');
 return normalizeMoney(n*e-m*d,d*e);
}
export function displayMoney([n,d]){
 const value=(2n*n+d)/(2n*d);
 if(value>BigInt(Number.MAX_SAFE_INTEGER))throw Error('MONEY_PRECISION_REVIEW');
 return Number(value);
}
export function summarizeMoney(forms){
 const sum=forms.reduce((s,f)=>addMoney(s,readMoney(f.exactPayableKopecks)),[0n,1n]);
 return {totalPayableKopecks:forms.reduce((s,f)=>s+BigInt(f.payableKopecks),0n).toString(),
  exactTotalPayableKopecks:moneyJson(sum),moneyRoundingReviewRequired:forms.some(f=>f.moneyRoundingReviewRequired===true)};
}
