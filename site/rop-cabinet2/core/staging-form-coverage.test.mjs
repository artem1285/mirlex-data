import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const dataDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const read = name => JSON.parse(readFileSync(join(dataDir, name), 'utf8'));
const unique = values => new Set(values).size === values.length;
const consecutive = (rows, count) => {
  assert.equal(rows.length, count);
  assert.deepEqual(rows.map(row => row.column), Array.from({length: count}, (_, i) => i + 1));
  assert.ok(rows.every(row => typeof row.field === 'string' && row.field.length > 0));
  assert.ok(unique(rows.map(row => row.field)));
};

test('PP1991 ROP and separate mandatory-share procedures retain distinct form contracts', () => {
  const rop = read('pp1991-rop-form.staging.json');
  const share = read('pp1991-share-form.v2026-09-01.json');
  assert.equal(rop.procedure, 'ROP_1991');
  assert.equal(share.procedure, 'PP1991_SECOND_RULES_ADDED_BY_681');
  assert.notEqual(rop.procedure, share.procedure);
  consecutive(rop.sectionII, 16);
  consecutive(share.sectionII, 14);
  assert.ok(rop.sectionII.some(row => row.field === 'eligibleUsedSecondaryKg'));
  assert.ok(rop.sectionII.some(row => row.field === 'totalUsedSecondaryKg'));
  assert.ok(share.sectionII.some(row => row.field === 'usedEligibleSecondaryKg'));
  assert.ok(Array.isArray(share.sectionI) && unique(share.sectionI));
  assert.ok(Array.isArray(share.extractAppendix2) && unique(share.extractAppendix2));
  assert.match(rop.status, /^STAGING/);
  assert.match(share.status, /^STAGING/);
});

test('PP1486 three staging appendices retain unique source-bound fields', () => {
  const exportForms = read('pp1486-forms.staging.json');
  assert.equal(exportForms.resolution, '1486');
  assert.deepEqual(exportForms.forms.map(form => form.appendix), [1, 2, 3]);
  assert.deepEqual(exportForms.forms.map(form => form.fields.length), [7, 7, 6]);
  for (const form of exportForms.forms) {
    assert.ok(form.source.startsWith('https://'));
    assert.ok(unique(form.fields));
    assert.ok(form.fields.includes('tnved'));
    assert.ok(form.fields.includes('netKg'));
  }
  assert.equal(exportForms.status, 'STAGING');
});

test('form coverage check never grants legal or publication readiness', () => {
  for (const name of ['pp1991-rop-form.staging.json', 'pp1991-share-form.v2026-09-01.json', 'pp1486-forms.staging.json']) {
    const data = read(name);
    assert.ok(data.status.startsWith('STAGING'));
    assert.notEqual(data.publicationAllowed, true);
    assert.notEqual(data.legallyVerified, true);
  }
});
