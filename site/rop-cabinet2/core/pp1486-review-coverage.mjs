// Read-only PP1486 review coverage summary. Internal staging keys are not statutory columns.
import {export1486ReviewInventory} from './pp1486-review-inventory.mjs';

export function summarize1486ReviewCoverage(matrix,evidence=[]) {
  const inventory=export1486ReviewInventory(matrix,evidence);
  const appendices=[1,2,3].map(appendix=>{
    const rows=inventory.items.filter(item=>item.appendix===appendix);
    const claimed=rows.filter(item=>item.reviewStatus==='CLAIMED_REVIEW_NEEDS_INDEPENDENT_CHECK');
    return {appendix,tracked:rows.length,claimedUnverified:claimed.length,
      awaitingSignedComparison:rows.length-claimed.length,
      missingInternalKeys:rows.filter(item=>item.reviewStatus==='AWAITING_SIGNED_FORM_COMPARISON').map(item=>item.field)};
  });
  return {schemaVersion:1,legalVerification:'NOT_VERIFIED',releaseAllowed:false,
    structurallyValid:inventory.structurallyValid,
    trackedFieldCount:inventory.trackedFieldCount,
    appendices,errors:inventory.errors,
    nextRequiredAction:'Compare every internal field and all footnotes against the signed applicable official form; independently authenticate each comparison.'};
}
