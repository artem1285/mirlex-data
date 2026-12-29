// Shared section I data from authenticated organization records. No ESIA claim.
import {kppPattern} from './organization-requisites.mjs';
const text=x=>typeof x==='string'&&x.trim().length>0;
export function reportOrganization(o,organizationId){
 if(!o||o.id!==organizationId||!['legal','ip'].includes(o.type)||!text(o.name)||!text(o.address)||!text(o.registrationDocument)||!text(o.okved)||!/^\d{8,11}$/.test(o.okato||'')||!/^\d{8}(?:\d{3})?$/.test(o.oktmo||'')||!text(o.phone)||!text(o.preparerName)||!text(o.preparerPosition)||!Array.isArray(o.roles)||!o.roles.length||o.roles.some(r=>!['producer','importer'].includes(r)))return null;
 if(o.type==='legal'&&(!/^\d{10}$/.test(o.inn||'')||!kppPattern.test(o.kpp||'')||!/^\d{13}$/.test(o.ogrn||'')||!text(o.legalForm)))return null;
 if(o.type==='ip'&&(!/^\d{12}$/.test(o.inn||'')||!/^\d{15}$/.test(o.ogrn||'')))return null;
 const keys=['id','type','name','shortName','brandName','legalForm','inn','kpp','address','ogrn','registrationDocument','okved','okato','oktmo','phone','email','preparerName','preparerPosition','signerName','signerAuthority','roles'];
 return Object.fromEntries(keys.filter(k=>o[k]!=null).map(k=>[k,structuredClone(o[k])]));
}
