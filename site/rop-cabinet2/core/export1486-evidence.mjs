// PP 1486 staging: document-line reservation gate; not a customs confirmation.
const validMass = x => typeof x === "string" && /^\d{1,24}$/.test(x) && BigInt(x) > 0n;
const key = parts => JSON.stringify(parts);
export function reserveExportEvidence(context) {
 const blocked = reason => ({status:"BLOCKED",reason,publicationAllowed:false});
 if(!context||typeof context!=="object"||Array.isArray(context)||![Object.prototype,null].includes(Object.getPrototypeOf(context)))return blocked("INVALID_CONTEXT");
 const {organizationId,allocations,previouslyReserved=[]}=context;
 if(typeof organizationId!=="string"||!organizationId.trim()||!Array.isArray(allocations)||!Array.isArray(previouslyReserved))return blocked("INVALID_CONTEXT");
 const seen=new Set(), totals=new Map(), result=[];
 for(const [rows,isNew] of [[previouslyReserved,false],[allocations,true]])for(const a of rows){
  if(!a||typeof a!=="object"||Array.isArray(a)||![Object.prototype,null].includes(Object.getPrototypeOf(a))||a.organizationId!==organizationId||!["DT","CN23","STAT"].includes(a.documentType)||typeof a.documentNumber!=="string"||!a.documentNumber.trim()||typeof a.documentLine!=="string"||!a.documentLine.trim()||typeof a.lotId!=="string"||!a.lotId.trim()||!validMass(a.grams)||a.evidenceVerified!==true)return blocked("UNVERIFIED_EVIDENCE");
  const documentKey=key([organizationId,a.documentType,a.documentNumber.trim(),a.documentLine.trim()]);
  if(seen.has(documentKey))return blocked("DOCUMENT_LINE_REUSED");
  seen.add(documentKey);
  const normalizedLotId=a.lotId.trim();
  const lotKey=key([organizationId,normalizedLotId]);
  totals.set(lotKey,(totals.get(lotKey)||0n)+BigInt(a.grams));
  if(isNew)result.push({documentKey,lotId:normalizedLotId,grams:a.grams});
 }
 return {status:"STAGING",reservations:result,lotTotals:[...totals].map(([lotKey,grams])=>({lotKey,grams:grams.toString()})),publicationAllowed:false,requiresPersistentTransaction:true};
}
