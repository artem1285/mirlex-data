// Staging-only source reconciliation for PP742 prospective import rows.
// The caller must independently authenticate document ownership and line contents.
const decimal = x => {
 if (typeof x !== 'string' || !/^\d{1,20}(?:\.\d{1,3})?$/.test(x)) throw Error('INVALID_SOURCE_MASS');
 const [whole, fraction=''] = x.split('.');
 return BigInt(whole)*1000n + BigInt(fraction.padEnd(3,'0'));
};
const kg = grams => {
 const whole=grams/1000n, fraction=(grams%1000n).toString().padStart(3,'0').replace(/0+$/,'');
 return whole.toString()+(fraction?'.'+fraction:'');
};
const id = x => typeof x==='string' && /^[A-Za-z0-9._:-]{1,160}$/.test(x);
export function aggregateImportSourceLines({organizationId,year,lines}={}) {
 if (!id(organizationId)||!Number.isInteger(year)||year<2028||!Array.isArray(lines)||!lines.length) throw Error('INVALID_SOURCE_CONTEXT');
 const seen=new Set(),groups=new Map();
 for(const line of lines){
  if(!line||line.organizationId!==organizationId||line.year!==year||line.ownershipVerified!==true||line.sourceVerified!==true||!id(line.documentId)||!id(line.lineId)||!id(line.rowId))throw Error('UNVERIFIED_SOURCE_LINE');
  const unique=JSON.stringify([line.documentId,line.lineId]);
  if(seen.has(unique))throw Error('DUPLICATE_SOURCE_LINE');
  seen.add(unique);
  const grams=decimal(line.massKg);
  const entry=groups.get(line.rowId)||{grams:0n,documentIds:new Set(),lineIds:[]};
  entry.grams+=grams;entry.documentIds.add(line.documentId);entry.lineIds.push(unique);
  groups.set(line.rowId,entry);
 }
 return [...groups].sort(([a],[b])=>a.localeCompare(b)).map(([rowId,entry])=>({
  rowId,grossKg:kg(entry.grams),documentIds:[...entry.documentIds].sort(),sourceLineCount:entry.lineIds.length,
  status:'STAGING_SOURCE_AGGREGATE',officialEvidenceVerified:false
 }));
}
