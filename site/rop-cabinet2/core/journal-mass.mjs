// Canonical decimal kg in the existing journal string, nine decimal places
// (same precision as the catalogue unit mass). No floating-point mass storage.
export const kgScale=1000000000n;
export function exactKgUnits(value){
 if(typeof value!=='string')throw Error('INVALID_MASS');
 const text=value.trim().replace(',','.');
 if(!/^\d{1,15}(?:\.\d{1,9})?$/.test(text))throw Error('INVALID_MASS');
 const [w,f='']=text.split('.');
 return BigInt(w)*kgScale+BigInt(f.padEnd(9,'0'));
}
export function decimalUnits(n,precision=9){
 const scale=10n**BigInt(precision),negative=n<0n;
 if(negative)n=-n;
 const f=(n%scale).toString().padStart(precision,'0').replace(/0+$/,'');
 return (negative?'-':'')+String(n/scale)+(f?'.'+f:'');
}
export const exactKg=value=>decimalUnits(exactKgUnits(value));
export const sumKg=values=>decimalUnits(values.reduce((sum,v)=>sum+exactKgUnits(v),0n));
export const roundedKg=value=>String((exactKgUnits(value)+kgScale/2n)/kgScale);
export const validJournalKg=value=>{
 try{const n=exactKgUnits(value);return n>0n&&n<=99999999n*kgScale+kgScale-1n;}catch{return false;}
};
export const exactRequiredKg=(value,percent)=>decimalUnits(exactKgUnits(value)*BigInt(percent),11);
