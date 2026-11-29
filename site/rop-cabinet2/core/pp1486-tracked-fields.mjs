// Repository-contract regression only. These names are internal staging keys,
// not verified statutory column headings or a complete legal form transcription.
export const TRACKED_1486_FIELDS = Object.freeze({
  1: Object.freeze(['declarationNumber','tnved','tnvedName','description','grossKg','netKg','additionalQuantity']),
  2: Object.freeze(['cn23RegistrationNumber','postalTrackingNumber','tnved','tnvedName','grossKg','netKg','additionalQuantity']),
  3: Object.freeze(['statFormRegistrationNumber','tnved','tnvedName','description','netKg','additionalQuantity'])
});
export function compare1486TrackedFieldOrder(dataset) {
  const errors=[];
  if (!dataset || dataset.status!=='STAGING' || dataset.resolution!=='1486' || !Array.isArray(dataset.forms)) {
    return {matched:false,releaseAllowed:false,errors:['INVALID_DATASET']};
  }
  const seen=new Set();
  for (const form of dataset.forms) {
    if (!form || !Number.isInteger(form.appendix) || !Object.hasOwn(TRACKED_1486_FIELDS,form.appendix)) {
      errors.push('UNKNOWN_APPENDIX');continue;
    }
    const n=form.appendix;
    if (seen.has(n)) errors.push('DUPLICATE_APPENDIX:'+n);
    seen.add(n);
    const expected=TRACKED_1486_FIELDS[n];
    if (!Array.isArray(form.fields)) {errors.push('INVALID_FIELDS:'+n);continue;}
    if (form.fields.length!==expected.length) errors.push('FIELD_COUNT_MISMATCH:'+n);
    for(let i=0;i<Math.max(form.fields.length,expected.length);i++) {
      if(form.fields[i]!==expected[i]) errors.push('FIELD_ORDER_OR_ID_MISMATCH:'+n+':'+(i+1));
    }
  }
  for(const n of [1,2,3]) if(!seen.has(n)) errors.push('MISSING_APPENDIX:'+n);
  return {matched:errors.length===0,releaseAllowed:false,errors};
}
