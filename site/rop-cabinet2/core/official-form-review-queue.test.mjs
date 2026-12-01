import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const queue = JSON.parse(readFileSync(new URL('../data/official-form-review-queue.staging.json', import.meta.url), 'utf8'));
test('official-form review queue remains explicitly non-releasable', () => {
  assert.equal(queue.status, 'STAGING_NOT_LEGALLY_VERIFIED');
  assert.equal(queue.releaseAllowed, false);
  assert.ok(queue.documents.length >= 6);
  assert.equal(new Set(queue.documents.map(x => x.act)).size, queue.documents.length);
  assert.ok(queue.documents.every(x => x.reviewStatus !== 'VERIFIED'));
});
test('all queued forms require independent signed-source and complete column/footnote review', () => {
  const required = ['official_signed_publication','effective_edition','all_form_sections','verbatim_column_headings','all_footnotes'];
  for (const doc of queue.documents) {
    for (const check of required) assert.ok(doc.requiredChecks.includes(check), doc.act + ': missing ' + check);
  }
});
test('missing official matrices cannot be represented as completed review', () => {
  const pp741 = queue.documents.find(x => x.act === 'PP741');
  assert.equal(pp741.trackedMatrix, 'data/pp741-form.v2026-05-30.json');
  assert.equal(pp741.reviewStatus, 'STRUCTURE_ONLY');
  const pp742 = queue.documents.find(x => x.act === 'PP742');
  assert.equal(pp742.trackedMatrix, 'data/pp742-form.v2026-05-30.json');
  assert.equal(pp742.reviewStatus, 'STRUCTURE_ONLY');
  for (const act of ['PP1990']) {
    const doc = queue.documents.find(x => x.act === act);
    assert.ok(doc);
    assert.equal(doc.trackedMatrix, null);
    assert.equal(doc.reviewStatus, 'NOT_EXTRACTED');
  }
});
