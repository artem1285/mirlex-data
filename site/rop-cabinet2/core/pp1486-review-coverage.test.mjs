import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {summarize1486ReviewCoverage} from './pp1486-review-coverage.mjs';
const matrix=JSON.parse(readFileSync(new URL('../data/pp1486-forms.staging.json',import.meta.url),'utf8'));
test('real PP1486 staging inventory remains 7+7+6 unverified internal keys',()=>{
 const r=summarize1486ReviewCoverage(matrix);
 assert.deepEqual(r.appendices.map(a=>a.tracked),[7,7,6]);
 assert.deepEqual(r.appendices.map(a=>a.awaitingSignedComparison),[7,7,6]);
 assert.equal(r.trackedFieldCount,20);
 assert.equal(r.legalVerification,'NOT_VERIFIED');
 assert.equal(r.releaseAllowed,false);
});
test('malformed matrix cannot be represented as valid coverage',()=>{
 const r=summarize1486ReviewCoverage({forms:'invalid'});
 assert.equal(r.structurallyValid,false);
 assert.equal(r.releaseAllowed,false);
 assert.equal(r.trackedFieldCount,0);
 assert.ok(r.errors.length>0);
});
test('unverified reviewer claims never grant legal verification',()=>{
 const r=summarize1486ReviewCoverage(matrix,[{appendix:1,field:'unknown',officialDocumentUrl:'https://publication.pravo.gov.ru/document/000000',officialHeading:'Test',reviewer:'reviewer',signedTextCompared:true,footnotesCompared:true}]);
 assert.equal(r.releaseAllowed,false);
 assert.equal(r.legalVerification,'NOT_VERIFIED');
 assert.equal(r.structurallyValid,false);
 assert.ok(r.errors.some(e=>e.startsWith('ORPHAN_EVIDENCE:')));
});

test('complete syntactic reviewer claims remain unverified and cannot release',()=>{
 const claims=matrix.forms.flatMap(form=>form.fields.map(field=>({
  appendix:form.appendix,field,
  officialDocumentUrl:'https://publication.pravo.gov.ru/document/0000000000000000',
  officialHeading:'Unverified comparison placeholder',
  reviewer:'staging-reviewer',signedTextCompared:true,footnotesCompared:true
 })));
 const r=summarize1486ReviewCoverage(matrix,claims);
 assert.deepEqual(r.appendices.map(a=>a.claimedUnverified),[7,7,6]);
 assert.deepEqual(r.appendices.map(a=>a.awaitingSignedComparison),[0,0,0]);
 assert.equal(r.legalVerification,'NOT_VERIFIED');
 assert.equal(r.releaseAllowed,false);
});
