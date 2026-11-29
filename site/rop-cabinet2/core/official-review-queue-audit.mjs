// Diagnostic-only staging inventory gate. Never certifies legal form content.
export const REQUIRED_ACTS = Object.freeze(['PP741','PP742','PP1990','PP1486','PP1991_ROP','PP1991_SHARE']);
export const REQUIRED_CHECKS = Object.freeze(['official_signed_publication','effective_edition','all_form_sections','verbatim_column_headings','all_footnotes']);
function validCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year,month,day]=value.split('-').map(Number);
  if (year<2000 || month<1 || month>12 || day<1) return false;
  const leap=year%4===0 && (year%100!==0 || year%400===0);
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  return day<=days[month-1];
}
export function auditOfficialReviewQueue(queue) {
  const errors = [];
  if (!queue || typeof queue !== 'object' || Array.isArray(queue)) return {ready:false,errors:['INVALID_QUEUE']};
  if (queue.status !== 'STAGING_NOT_LEGALLY_VERIFIED' || queue.releaseAllowed !== false) errors.push('UNSAFE_QUEUE_STATUS');
  if (Array.isArray(queue.sourceAttempts)) {
    if (queue.sourceAttempts.length === 0) errors.push('EMPTY_SOURCE_ATTEMPTS');
    for (const [index,attempt] of queue.sourceAttempts.entries()) {
      if (!attempt || typeof attempt !== 'object' || Array.isArray(attempt) ||
          attempt.verifiedFormText !== false) errors.push('UNSUPPORTED_SOURCE_VERIFICATION:'+index);
      if (attempt && typeof attempt === 'object' && !Array.isArray(attempt) &&
          (!/^\d{4}-\d{2}-\d{2}$/.test(attempt.date ?? '') ||
           !['official-domain search','official publication direct read','official PDF direct read'].includes(attempt.method) ||
           typeof attempt.query !== 'string' || !attempt.query.trim() ||
           typeof attempt.result !== 'string' || !attempt.result.trim())) errors.push('INCOMPLETE_SOURCE_ATTEMPT:'+index);
    }
  } else errors.push('INVALID_SOURCE_ATTEMPTS');
  if (!Array.isArray(queue.documents)) return {ready:false,errors:[...errors,'INVALID_DOCUMENTS']};
  const seen = new Set();
  for (const [index,doc] of queue.documents.entries()) {
    if (!doc || typeof doc !== 'object' || Array.isArray(doc) || typeof doc.act !== 'string') { errors.push('INVALID_DOCUMENT:'+index); continue; }
    if (seen.has(doc.act)) errors.push('DUPLICATE_ACT:'+doc.act);
    seen.add(doc.act);
    if (!REQUIRED_ACTS.includes(doc.act)) errors.push('UNEXPECTED_ACT:'+doc.act);
    if (doc.officialVerified === true || doc.legallyVerified === true || doc.releaseAllowed === true) errors.push('UNSUPPORTED_DOCUMENT_RELEASE:'+doc.act);
    if (doc.reviewStatus === 'VERIFIED') errors.push('UNSUPPORTED_VERIFIED_CLAIM:'+doc.act);
    if (!Array.isArray(doc.requiredChecks) || REQUIRED_CHECKS.some(x=>!doc.requiredChecks.includes(x))) errors.push('INCOMPLETE_CHECKLIST:'+doc.act);
    if (doc.trackedMatrix !== null && (typeof doc.trackedMatrix !== 'string' || !/^data\/[a-z0-9._-]+\.json$/.test(doc.trackedMatrix) || doc.trackedMatrix.includes('..'))) errors.push('INVALID_MATRIX_PATH:'+doc.act);
    if (doc.trackedMatrix === null && doc.reviewStatus !== 'NOT_EXTRACTED') errors.push('MISSING_MATRIX_STATUS:'+doc.act);
    if (doc.trackedMatrix !== null && doc.reviewStatus !== 'STRUCTURE_ONLY') errors.push('UNVERIFIED_MATRIX_STATUS:'+doc.act);
  }
  for (const act of REQUIRED_ACTS) if (!seen.has(act)) errors.push('MISSING_ACT:'+act);
  // A diagnostic queue is not an authoritative release gate, even if structurally valid.
  return {ready:false,errors};
}
