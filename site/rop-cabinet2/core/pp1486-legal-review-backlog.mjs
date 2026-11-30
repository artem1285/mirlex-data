// Generate a field-level review backlog from the actual PP1486 staging matrix.
// No field is legally verified merely because a URL or internal key is present.
import {audit1486TrackedForms} from './pp1486-matrix-audit.mjs';
import {compare1486TrackedFieldOrder} from './pp1486-tracked-fields.mjs';

function validOfficialUrl(value) {
  if(typeof value!=='string' || /[\u0000-\u0020\u007f]/u.test(value)) return false;
  try {
    const url=new URL(value);
    return url.protocol==='https:' && !!url.hostname &&
      !url.username && !url.password &&
      (url.hostname==='publication.pravo.gov.ru' || url.hostname==='pravo.gov.ru');
  } catch { return false; }
}

export function build1486LegalReviewBacklog(matrix, evidence=[]) {
  const shape=audit1486TrackedForms(matrix);
  const order=compare1486TrackedFieldOrder(matrix);
  const errors=[...shape.errors,...order.errors];
  if (!Array.isArray(evidence)) errors.push('INVALID_EVIDENCE');
  const records=[];
  const verified=new Set();
  for(const entry of Array.isArray(evidence)?evidence:[]) {
    if(!entry || ![1,2,3].includes(entry.appendix) ||
       typeof entry.field!=='string' || !validOfficialUrl(entry.officialDocumentUrl) ||
       typeof entry.officialHeading!=='string' || !entry.officialHeading.trim() ||
       typeof entry.reviewer!=='string' || !entry.reviewer.trim() ||
       entry.signedTextCompared!==true || entry.footnotesCompared!==true) {
      errors.push('INCOMPLETE_EVIDENCE'); continue;
    }
    const key=entry.appendix+':'+entry.field;
    if(verified.has(key)) errors.push('DUPLICATE_EVIDENCE:'+key);
    verified.add(key);
    // Human assertions are not independent legal authentication.
    // They remain review candidates, never automatic release approvals.
  }
  // The upstream auditors reject malformed datasets; this diagnostic must not throw.
  for(const form of (Array.isArray(matrix?.forms)?matrix.forms:[])) {
    if(![1,2,3].includes(form?.appendix)||!Array.isArray(form.fields)) continue;
    for(const field of form.fields) {
      const key=form.appendix+':'+field;
      records.push({appendix:form.appendix,field,
        sourcePointer:form.source||null,
        reviewStatus:verified.has(key)?'CLAIMED_REVIEW_NEEDS_INDEPENDENT_CHECK':'AWAITING_SIGNED_FORM_COMPARISON'});
    }
  }
  for(const key of verified) {
    if(!records.some(r=>r.appendix+':'+r.field===key)) errors.push('ORPHAN_EVIDENCE:'+key);
  }
  // An invalid evidence set or matrix must not display any claimed reviews.
  // Keep the diagnostic inventory, but fail closed on every record.
  if(errors.length) {
    for(const record of records) record.reviewStatus='AWAITING_SIGNED_FORM_COMPARISON';
  }
  return {validStructure:errors.length===0,releaseAllowed:false,
    trackedFieldCount:records.length,
    awaitingReview:records.filter(r=>r.reviewStatus==='AWAITING_SIGNED_FORM_COMPARISON').length,
    errors,records};
}
