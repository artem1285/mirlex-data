// Diagnostic-only actionable inventory; does not validate statutory sources.
import {auditOfficialReviewQueue, REQUIRED_ACTS, REQUIRED_CHECKS} from './official-review-queue-audit.mjs';
export function buildOfficialFormGapReport(queue) {
  const audit=auditOfficialReviewQueue(queue);
  const documents=Array.isArray(queue?.documents)?queue.documents:[];
  const gaps=REQUIRED_ACTS.map(act=>{
    const matches=documents.filter(d=>d && !Array.isArray(d) && d.act===act);
    const doc=matches.length===1?matches[0]:null;
    const required=doc && Array.isArray(doc.requiredChecks)?doc.requiredChecks:[];
    return {act, status:doc?.reviewStatus??'MISSING_OR_DUPLICATED',
      trackedMatrix:typeof doc?.trackedMatrix==='string'?doc.trackedMatrix:null,
      pendingChecks:REQUIRED_CHECKS.filter(c=>!required.includes(c) || doc?.reviewStatus!=='VERIFIED' || audit.errors.length>0),
      evidenceRequired:['signed official publication','effective consolidated edition','complete form sections','exact ordered columns','all footnotes']};
  });
  return {ready:false, releaseAllowed:false, queueErrors:audit.errors, gaps,
    summary:{procedures:REQUIRED_ACTS.length, verified:0, pending:REQUIRED_ACTS.length},
    warning:'Checklist presence is not evidence of completed legal verification'};
}
