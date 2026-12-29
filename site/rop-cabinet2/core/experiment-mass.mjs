// Exact mass arithmetic for PP1990 app.3: derived obligation can contain
// eleven decimal places in kg (nine-decimal supply mass multiplied by integer percent).
// Actual payment and recycling masses use verified whole-gram precision.
const scale=100000000000n;
export function experimentMass(value,derived=false){
 if(typeof value==='number'){
  if(!Number.isSafeInteger(value)||value<0)throw Error('INVALID_INTEGER_INPUT');
  return BigInt(value)*scale;
 }
 if(typeof value!=='string'||!/^\d{1,15}(?:\.\d{1,11})?$/.test(value))throw Error('INVALID_INTEGER_INPUT');
 const [w,f='']=value.split('.');
 if(!derived&&f.slice(3).replace(/0/g,''))throw Error('SUB_GRAM_PRECISION');
 return BigInt(w)*scale+BigInt(f.padEnd(11,'0'));
}
export function experimentMassJson(v){
 const whole=v/scale,frac=(v%scale).toString().padStart(11,'0').replace(/0+$/,'');
 return frac?whole.toString()+'.'+frac:whole.toString();
}
export const experimentMassScale=scale;
