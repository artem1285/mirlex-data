// PP 1991 staging: reconcile secondary raw-material evidence; NOT Minpromtorg confirmation.
const mass = v => typeof v === 'string' && /^\d{1,24}$/.test(v) && BigInt(v) > 0n;
const id = v => typeof v === 'string' && v.trim().length > 0;
const fail = reason => ({status:'BLOCKED',reason,officialConfirmation:false});
export function reconcileSecondaryEvidence(context) {
 if(!context||typeof context!=='object'||Array.isArray(context))return fail('INVALID_CONTEXT');
 const {organizationId,year,openingGrams='0',receipts=[],otherInflow=[],consumption=[],otherOutflow=[],confirmedGrams='0'}=context;
 if(!id(organizationId)||!Number.isInteger(year)||year<2024||year>2100||typeof openingGrams!=='string'||!/^\d{1,24}$/.test(openingGrams)||typeof confirmedGrams!=='string'||!/^\d{1,24}$/.test(confirmedGrams))return fail('INVALID_CONTEXT');
 const seen = new Set();
 function sum(rows,kind){
  if(!Array.isArray(rows))throw Error('INVALID_ROWS');
  let total=0n;
  for(const row of rows){
   if(!row||typeof row!=='object'||Array.isArray(row)||!([Object.prototype,null].includes(Object.getPrototypeOf(row)))||row.organizationId!==organizationId||row.year!==year||!id(row.sourceId)||!id(row.lineId)||!mass(row.grams)||row.evidenceVerified!==true)throw Error('UNVERIFIED_SOURCE');
   const k=JSON.stringify([kind,row.sourceId.trim(),row.lineId.trim()]);
   if(seen.has(k))throw Error('DUPLICATE_SOURCE_LINE');
   seen.add(k);total+=BigInt(row.grams);
  }
  return total;
 }
 try {
  const received=sum(receipts,'RECEIPT'),otherIn=sum(otherInflow,'OTHER_IN'),used=sum(consumption,'CONSUMPTION'),other=sum(otherOutflow,'OTHER_OUT');
  const available=BigInt(openingGrams)+received+otherIn;
  if(used+other>available)return fail('NEGATIVE_STOCK');
  if(BigInt(confirmedGrams)>used)return fail('CONFIRMATION_EXCEEDS_CONSUMPTION');
  return {status:'STAGING',year,receivedGrams:received.toString(),otherInflowGrams:otherIn.toString(),consumedGrams:used.toString(),otherOutflowGrams:other.toString(),closingGrams:(available-used-other).toString(),confirmedGrams,officialConfirmation:false,requiresRegistryAndDocumentReview:true};
 } catch(e){return fail(e.message)}
}
