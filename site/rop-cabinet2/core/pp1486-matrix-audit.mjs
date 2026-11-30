// Staging-only structural audit of PP1486 tracked appendices.
// This is NOT a comparison to signed official statutory headings.
// URL syntax is repository hygiene only; it does not authenticate the legal text.
export function validSourcePointer(value) {
  if (typeof value !== 'string' || value !== value.trim() || /[\\u0000-\\u001f\\u007f]/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}

export function audit1486TrackedForms(data) {
  const errors=[];
  if (!data || data.status!=='STAGING' || data.resolution!=='1486' || !Array.isArray(data.forms)) {
    return {valid:false,releaseAllowed:false,errors:['INVALID_DATASET']};
  }
  // Repository metadata sanity only; this does not certify the legal effective period.
  const validDay=(value)=>{
    if(typeof value!=='string'|| !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [y,m,d]=value.split('-').map(Number);
    if(y<1||m<1||m>12||d<1) return false;
    const leap=y%4===0&&(y%100!==0||y%400===0);
    return d<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][m-1];
  };
  if(!validDay(data.effectiveFrom)||!validDay(data.effectiveUntilExclusive)||
     (validDay(data.effectiveFrom)&&validDay(data.effectiveUntilExclusive)&&data.effectiveFrom>=data.effectiveUntilExclusive)) {
    errors.push('INVALID_EFFECTIVE_WINDOW');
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
    if (!validSourcePointer(form.source)) errors.push('MISSING_SOURCE:'+form.appendix);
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
