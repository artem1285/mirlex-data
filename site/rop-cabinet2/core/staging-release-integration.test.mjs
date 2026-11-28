import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { assessFormReleaseGate } from './form-release-gate.mjs';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const read = file => JSON.parse(readFileSync(join(dir, file), 'utf8'));
const sources = [
  ['pp1486-forms.staging.json', 'pp1486-appendices'],
  ['pp1991-rop-form.staging.json', 'pp1991-rop'],
  ['pp1991-share-form.v2026-09-01.json', 'pp1991-share']
];

test('actual tracked statutory staging contracts cannot be promoted by structural coverage alone', () => {
  const matrices = sources.map(([filename,id]) => {
    const source = read(filename);
    assert.match(source.status, /^STAGING/);
    assert.notEqual(source.legallyVerified, true);
    return { id, status: source.status, legallyVerified: source.legallyVerified === true, fields: ['placeholder'] };
  });
  const result = assessFormReleaseGate({
    matrices,
    requiredForms: sources.map(([,id]) => id),
    evidence: []
  });
  assert.equal(result.formMatricesReady, false);
  assert.deepEqual(result.blockers.map(b => b.id), sources.map(([,id]) => id));
  assert.ok(result.blockers.every(b => b.reason === 'NOT_LEGALLY_VERIFIED'));
});

test('missing official evidence never promotes a synthetic verified projection of actual tracked contracts', () => {
  const matrices = sources.map(([,id]) => ({id, status:'VERIFIED', legallyVerified:true, fields:['placeholder']}));
  const result = assessFormReleaseGate({ matrices, requiredForms: sources.map(([,id])=>id), evidence:[] });
  assert.equal(result.formMatricesReady, false);
  assert.ok(result.blockers.every(b => b.reason === 'INCOMPLETE_OFFICIAL_EVIDENCE'));
});
