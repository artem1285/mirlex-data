import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build1486LegalReviewBacklog} from './pp1486-legal-review-backlog.mjs';
const load=()=>JSON.parse(readFileSync(new URL('../data/pp1486-forms.staging.json',import.meta.url),'utf8'));

test('real PP1486 staging matrix creates 20 pending field-level legal comparisons',()=>{
 const r=build1486LegalReviewBacklog(load());
 assert.deepEqual(r.errors,[]);
 assert.equal(r.trackedFieldCount,20);
 assert.equal(r.awaitingReview,20);
 assert.equal(r.releaseAllowed,false);
 assert.ok(r.records.every(x=>x.reviewStatus==='AWAITING_SIGNED_FORM_COMPARISON'));
});
test('unverified reviewer assertion never grants release',()=>{
 const r=build1486LegalReviewBacklog(load(),[{appendix:1,field:'declarationNumber',
 officialDocumentUrl:'https://publication.pravo.gov.ru/',officialHeading:'Unverified example',
 reviewer:'example',signedTextCompared:true,footnotesCompared:true}]);
 assert.equal(r.awaitingReview,19);
 assert.equal(r.releaseAllowed,false);
 assert.equal(r.records[0].reviewStatus,'CLAIMED_REVIEW_NEEDS_INDEPENDENT_CHECK');
});
test('orphan and duplicate evidence are rejected',()=>{
 const entry={appendix:1,field:'unknown',officialDocumentUrl:'https://publication.pravo.gov.ru/',
 officialHeading:'Example',reviewer:'example',signedTextCompared:true,footnotesCompared:true};
 const r=build1486LegalReviewBacklog(load(),[entry,entry]);
 assert.ok(r.errors.includes('ORPHAN_EVIDENCE:1:unknown'));
 assert.ok(r.errors.includes('DUPLICATE_EVIDENCE:1:unknown'));
 assert.equal(r.releaseAllowed,false);
});
test('incomplete evidence is not credited',()=>{
 const r=build1486LegalReviewBacklog(load(),[{appendix:1,field:'tnved'}]);
 assert.ok(r.errors.includes('INCOMPLETE_EVIDENCE'));
 assert.equal(r.awaitingReview,20);
});
test('structural corruption blocks legal review readiness',()=>{
 const data=load(); data.forms.pop();
 const r=build1486LegalReviewBacklog(data);
 assert.ok(r.errors.includes('MISSING_APPENDIX:3'));
 assert.equal(r.releaseAllowed,false);
});

test('invalid or non-official evidence URLs cannot claim independent review',()=>{
 for(const officialDocumentUrl of ['https://','http://publication.pravo.gov.ru/doc','https://example.com/doc',
 'https://user:pass@publication.pravo.gov.ru/doc','https://publication.pravo.gov.ru/doc\n']) {
  const r=build1486LegalReviewBacklog(load(),[{
   appendix:1,field:'declarationNumber',officialDocumentUrl,
   officialHeading:'Synthetic heading',reviewer:'test',signedTextCompared:true,footnotesCompared:true
  }]);
  assert.ok(r.errors.includes('INCOMPLETE_EVIDENCE'));
  assert.equal(r.awaitingReview,20);
  assert.equal(r.releaseAllowed,false);
 }
});

test('malformed dataset input fails closed without throwing',()=>{
 for(const input of [null,undefined,{}, {forms:{}}, {forms:'not-an-array'}]) {
  const r=build1486LegalReviewBacklog(input);
  assert.ok(r.errors.includes('INVALID_DATASET'));
  assert.equal(r.trackedFieldCount,0);
  assert.equal(r.awaitingReview,0);
  assert.equal(r.releaseAllowed,false);
 }
});

test('valid-looking claim cannot survive unrelated invalid evidence',()=>{
 const valid={appendix:1,field:'declarationNumber',
  officialDocumentUrl:'https://publication.pravo.gov.ru/document/0001202401010001',
  officialHeading:'Synthetic heading',reviewer:'test',signedTextCompared:true,footnotesCompared:true};
 const r=build1486LegalReviewBacklog(load(),[valid,{appendix:2,field:'tnved'}]);
 assert.ok(r.errors.includes('INCOMPLETE_EVIDENCE'));
 assert.equal(r.awaitingReview,20);
 assert.ok(r.records.every(x=>x.reviewStatus==='AWAITING_SIGNED_FORM_COMPARISON'));
 assert.equal(r.releaseAllowed,false);
});
test('matrix corruption cannot retain claimed legal review status',()=>{
 const data=load(); data.forms.pop();
 const r=build1486LegalReviewBacklog(data,[{appendix:1,field:'declarationNumber',
  officialDocumentUrl:'https://publication.pravo.gov.ru/document/0001202401010001',
  officialHeading:'Synthetic heading',reviewer:'test',signedTextCompared:true,footnotesCompared:true}]);
 assert.ok(r.errors.includes('MISSING_APPENDIX:3'));
 assert.equal(r.awaitingReview,r.trackedFieldCount);
 assert.ok(r.records.every(x=>x.reviewStatus==='AWAITING_SIGNED_FORM_COMPARISON'));
 assert.equal(r.releaseAllowed,false);
});
