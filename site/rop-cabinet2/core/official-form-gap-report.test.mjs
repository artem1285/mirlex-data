import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildOfficialFormGapReport} from './official-form-gap-report.mjs';
const queue=JSON.parse(readFileSync(new URL('../data/official-form-review-queue.staging.json',import.meta.url),'utf8'));
test('real queue produces six blocked procedures',()=>{
 const r=buildOfficialFormGapReport(queue);
 assert.equal(r.ready,false);assert.equal(r.releaseAllowed,false);
 assert.equal(r.gaps.length,6);assert.equal(r.summary.pending,6);
 assert.ok(r.gaps.every(g=>g.pendingChecks.length===5));
 assert.equal(r.gaps.find(g=>g.act==='PP741').trackedMatrix,'data/pp741-form.v2026-05-30.json');
});
test('missing procedure is not silently treated as verified',()=>{
 const q=structuredClone(queue);q.documents=q.documents.filter(d=>d.act!=='PP742');
 const r=buildOfficialFormGapReport(q);
 assert.ok(r.queueErrors.includes('MISSING_ACT:PP742'));
 assert.equal(r.gaps.find(g=>g.act==='PP742').status,'MISSING_OR_DUPLICATED');
});
test('duplicate procedure cannot create false evidence',()=>{
 const q=structuredClone(queue);q.documents.push(structuredClone(q.documents[0]));
 const r=buildOfficialFormGapReport(q);
 assert.ok(r.queueErrors.includes('DUPLICATE_ACT:PP741'));
 assert.equal(r.gaps.find(g=>g.act==='PP741').trackedMatrix,null);
});

test('unsupported VERIFIED claim cannot erase pending legal evidence',()=>{
 const q=structuredClone(queue);
 const d=q.documents.find(d=>d.act==='PP741');
 d.reviewStatus='VERIFIED';
 const r=buildOfficialFormGapReport(q);
 assert.ok(r.queueErrors.includes('UNSUPPORTED_VERIFIED_CLAIM:PP741'));
 assert.equal(r.gaps.find(g=>g.act==='PP741').pendingChecks.length,5);
 assert.equal(r.ready,false);
});
