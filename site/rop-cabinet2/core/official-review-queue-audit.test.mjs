import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {auditOfficialReviewQueue, REQUIRED_ACTS} from './official-review-queue-audit.mjs';
const source=JSON.parse(readFileSync(new URL('../data/official-form-review-queue.staging.json',import.meta.url),'utf8'));
const clone=()=>structuredClone(source);
test('tracked staging queue is valid but never release-ready',()=>{const r=auditOfficialReviewQueue(clone());assert.deepEqual(r.errors,[]);assert.equal(r.ready,false);});
test('all six distinct procedures are required',()=>{for(const act of REQUIRED_ACTS){const q=clone();q.documents=q.documents.filter(x=>x.act!==act);assert.ok(auditOfficialReviewQueue(q).errors.includes('MISSING_ACT:'+act));}});
test('duplicates cannot replace missing procedures',()=>{const q=clone();q.documents[0]=structuredClone(q.documents[1]);const r=auditOfficialReviewQueue(q);assert.ok(r.errors.includes('DUPLICATE_ACT:PP742'));assert.ok(r.errors.includes('MISSING_ACT:PP741'));});
test('unverified official claims fail closed',()=>{const q=clone();q.documents[0].reviewStatus='VERIFIED';q.releaseAllowed=true;const r=auditOfficialReviewQueue(q);assert.ok(r.errors.includes('UNSAFE_QUEUE_STATUS'));assert.ok(r.errors.includes('UNSUPPORTED_VERIFIED_CLAIM:PP741'));});
test('malformed entries and unsafe matrix paths are rejected',()=>{const q=clone();q.documents[0]=null;q.documents[3].trackedMatrix='data/../secret.json';const r=auditOfficialReviewQueue(q);assert.ok(r.errors.includes('INVALID_DOCUMENT:0'));assert.ok(r.errors.includes('INVALID_MATRIX_PATH:PP1486'));});
test('missing review criteria cannot be treated as complete',()=>{const q=clone();q.documents[2].requiredChecks=[];assert.ok(auditOfficialReviewQueue(q).errors.includes('INCOMPLETE_CHECKLIST:PP1990'));});

test('source search attempts cannot silently become verified evidence',()=>{const q=clone();q.sourceAttempts[0].verifiedFormText=true;assert.ok(auditOfficialReviewQueue(q).errors.includes('UNSUPPORTED_SOURCE_VERIFICATION:0'));});
test('malformed or absent source attempts fail closed',()=>{const q=clone();q.sourceAttempts=null;assert.ok(auditOfficialReviewQueue(q).errors.includes('INVALID_SOURCE_ATTEMPTS'));const p=clone();p.sourceAttempts=[null];assert.ok(auditOfficialReviewQueue(p).errors.includes('UNSUPPORTED_SOURCE_VERIFICATION:0'));});
test('per-document release flags cannot bypass staging queue',()=>{const q=clone();q.documents[0].officialVerified=true;q.documents[1].legallyVerified=true;q.documents[2].releaseAllowed=true;const e=auditOfficialReviewQueue(q).errors;for(const act of ['PP741','PP742','PP1990'])assert.ok(e.includes('UNSUPPORTED_DOCUMENT_RELEASE:'+act));});

test('empty source history cannot be presented as reviewed',()=>{const q=clone();q.sourceAttempts=[];assert.ok(auditOfficialReviewQueue(q).errors.includes('EMPTY_SOURCE_ATTEMPTS'));});
test('incomplete source attempt provenance is rejected',()=>{for(const change of [{date:'not-a-date'},{method:'untracked'},{query:' '},{result:''}]){const q=clone();Object.assign(q.sourceAttempts[0],change);assert.ok(auditOfficialReviewQueue(q).errors.includes('INCOMPLETE_SOURCE_ATTEMPT:0'));}});

test('impossible source-attempt calendar dates fail closed',()=>{
 for(const date of ['2026-02-29','2026-13-01','2026-04-31','2026-00-10','2026-11-00']){
  const q=clone();q.sourceAttempts[0].date=date;
  assert.ok(auditOfficialReviewQueue(q).errors.includes('INCOMPLETE_SOURCE_ATTEMPT:0'),date);
 }
 const q=clone();q.sourceAttempts[0].date='2024-02-29';
 assert.ok(!auditOfficialReviewQueue(q).errors.includes('INCOMPLETE_SOURCE_ATTEMPT:0'));
});
