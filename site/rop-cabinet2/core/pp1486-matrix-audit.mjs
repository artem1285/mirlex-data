// Staging-only structural audit of PP1486 tracked appendices.
// This is NOT a comparison to signed official statutory headings.
export function audit1486TrackedForms(data) {
  const errors=[];
  if (!data || data.status!=='STAGING' || data.resolution!=='1486' || !Array.isArray(data.forms)) {
    return {valid:false,releaseAllowed:false,errors:['INVALID_DATASET']};
  }
  const seen=new Set();
  for (const form of data.forms) {
    if (!form || !Number.isInteger(form.appendix) || ![1,2,3].includes(form.appendix)) {
      errors.push('INVALID_APPENDIX'); continue;
    }
    if (seen.has(form.appendix)) errors.push('DUPLICATE_APPENDIX:'+form.appendix);
    seen.add(form.appendix);
    if (!Array.isArray(form.fields) || form.fields.length===0 ||
      form.fields.some(f=>typeof f!=='string'|| !/^[a-z][A-Za-z0-9]*$/.test(f))) {
      errors.push('INVALID_FIELDS:'+form.appendix);
    } else if (new Set(form.fields).size!==form.fields.length) {
      errors.push('DUPLICATE_FIELD:'+form.appendix);
    }
    if (typeof form.source!=='string' || !/^https:\/\//.test(form.source)) errors.push('MISSING_SOURCE:'+form.appendix);
    if (!form.notes || typeof form.notes!=='object' || Array.isArray(form.notes)) {
      errors.push('INVALID_NOTES:'+form.appendix);
    } else {
      for (const [field,note] of Object.entries(form.notes)) {
        if (!form.fields?.includes(field) || typeof note!=='string' || !note.trim()) errors.push('INVALID_NOTE:'+form.appendix+':'+field);
      }
    }
  }
  for (const appendix of [1,2,3]) if (!seen.has(appendix)) errors.push('MISSING_APPENDIX:'+appendix);
  return {valid:errors.length===0,releaseAllowed:false,errors,trackedAppendices:[...seen].sort()};
}
