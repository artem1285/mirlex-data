import test from 'node:test';
import assert from 'node:assert/strict';
import {attachCalculationReview} from './block2-exceptions.mjs';
test('overlap and excess are actionable but never treated as approved adjustment',()=>{
 for(const reason of ['OVERLAPPING_SCOPE_REVIEW','ADJUSTMENT_EXCEEDS_FORM','OFFSET_EXCEEDS_TARGET_REVIEW','PRIOR_EXPORT_MASS_EXCEEDS_OBLIGATION','UNRESOLVED_CALCULATION_ADJUSTMENT']){
  const x=attachCalculationReview({status:'BLOCKED',reason,publicationAllowed:false});
  assert.equal(x.status,'BLOCKED');assert.equal(x.review.automaticAdjustmentAllowed,false);
  assert.equal(x.review.officialReportAllowed,false);assert.ok(x.review.documents.length);
 }
 assert.equal(attachCalculationReview({status:'BLOCKED',reason:'ADJUSTMENT_EXCEEDS_FORM'}).review.nextForm,'PP1990_APP4');
 assert.equal(attachCalculationReview({status:'BLOCKED',reason:'ACCESS_DENIED'}).review,undefined);
 assert.equal(attachCalculationReview({status:'STAGING_BLOCK2_BUNDLE'}).review,undefined);
});
