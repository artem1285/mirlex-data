// Produce a deterministic, non-authoritative review inventory for PP1486 staging fields.
// This file never authenticates statutory text or grants publication approval.
import {build1486LegalReviewBacklog} from './pp1486-legal-review-backlog.mjs';

export function export1486ReviewInventory(matrix, evidence=[]) {
  const review=build1486LegalReviewBacklog(matrix,evidence);
  const items=review.records.map(({appendix,field,reviewStatus,sourcePointer})=>({
    key:`${appendix}:${field}`,appendix,field,reviewStatus,sourcePointer
  })).sort((a,b)=>a.appendix-b.appendix||a.field.localeCompare(b.field,'en'));
  return {
    schemaVersion:1,
    legalVerification:'NOT_VERIFIED',
    releaseAllowed:false,
    structurallyValid:review.validStructure,
    trackedFieldCount:review.trackedFieldCount,
    awaitingReview:review.awaitingReview,
    errors:[...review.errors].sort(),
    items
  };
}
