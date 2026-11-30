import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {audit1486TrackedForms} from './pp1486-matrix-audit.mjs';
import {compare1486TrackedFieldOrder} from './pp1486-tracked-fields.mjs';

// Unlike synthetic unit fixtures, this test reads the actual tracked staging JSON.
// Passing does not establish that its columns match an official signed form.
const path=fileURLToPath(new URL('../data/pp1486-forms.staging.json',import.meta.url));
const load=()=>JSON.parse(readFileSync(path,'utf8'));

test('actual PP1486 staging JSON satisfies both independent internal audits',()=>{
  const data=load();
  const shape=audit1486TrackedForms(data);
  const order=compare1486TrackedFieldOrder(data);
  assert.deepEqual(shape.errors,[]);
  assert.deepEqual(order.errors,[]);
  assert.equal(shape.valid,true);
  assert.equal(order.matched,true);
  assert.equal(shape.releaseAllowed,false);
  assert.equal(order.releaseAllowed,false);
});

test('actual fixture detects changed source pointer without legal promotion',()=>{
  const data=load();
  data.forms[0].source='';
  const r=audit1486TrackedForms(data);
  assert.ok(r.errors.includes('MISSING_SOURCE:1'));
  assert.equal(r.releaseAllowed,false);
});

test('actual fixture detects altered internal column order',()=>{
  const data=load();
  const fields=data.forms[2].fields;
  [fields[0],fields[1]]=[fields[1],fields[0]];
  const r=compare1486TrackedFieldOrder(data);
  assert.ok(r.errors.some(e=>e.startsWith('FIELD_ORDER_OR_ID_MISMATCH:3:')));
  assert.equal(r.releaseAllowed,false);
});

test('actual fixture detects orphan note',()=>{
  const data=load();
  data.forms[1].notes.untracked='invented';
  const r=audit1486TrackedForms(data);
  assert.ok(r.errors.includes('INVALID_NOTE:2:untracked'));
  assert.equal(r.releaseAllowed,false);
});

test('actual fixture detects removed appendix in both audits',()=>{
  const data=load();
  data.forms=data.forms.filter(form=>form.appendix!==2);
  const shape=audit1486TrackedForms(data);
  const order=compare1486TrackedFieldOrder(data);
  assert.ok(shape.errors.includes('MISSING_APPENDIX:2'));
  assert.ok(order.errors.includes('MISSING_APPENDIX:2'));
  assert.equal(shape.releaseAllowed,false);
  assert.equal(order.releaseAllowed,false);
});

test('actual fixture detects duplicate field in structural audit and ordered contract',()=>{
  const data=load();
  data.forms[0].fields[1]=data.forms[0].fields[0];
  const shape=audit1486TrackedForms(data);
  const order=compare1486TrackedFieldOrder(data);
  assert.ok(shape.errors.includes('DUPLICATE_FIELD:1'));
  assert.ok(order.errors.some(e=>e.startsWith('FIELD_ORDER_OR_ID_MISMATCH:1:')));
  assert.equal(shape.releaseAllowed,false);
  assert.equal(order.releaseAllowed,false);
});

test('actual PP1486 staging fixture rejects impossible effective dates',()=>{
  for(const date of ['2026-02-29','2026-04-31','2026-13-01','2026-00-01','not-a-date']){
    const data=load();
    data.effectiveFrom=date;
    const r=audit1486TrackedForms(data);
    assert.ok(r.errors.includes('INVALID_EFFECTIVE_WINDOW'),date);
    assert.equal(r.releaseAllowed,false);
  }
});

test('actual PP1486 staging fixture rejects reversed or equal effective window',()=>{
  for(const until of ['2025-01-01','2024-12-31']){
    const data=load();
    data.effectiveUntilExclusive=until;
    const r=audit1486TrackedForms(data);
    assert.ok(r.errors.includes('INVALID_EFFECTIVE_WINDOW'),until);
    assert.equal(r.releaseAllowed,false);
  }
});

test('calendar gate accepts valid leap day without granting legal approval',()=>{
  const data=load();
  data.effectiveFrom='2024-02-29';
  const r=audit1486TrackedForms(data);
  assert.deepEqual(r.errors,[]);
  assert.equal(r.releaseAllowed,false);
});

test('actual PP1486 staging effective dates pass Gregorian syntax gate',()=>{
  const data=load();
  const result=audit1486TrackedForms(data);
  assert.equal(result.errors.includes('INVALID_EFFECTIVE_WINDOW'),false);
  assert.equal(result.releaseAllowed,false);
});

test('Gregorian century boundary is not treated as leap year',()=>{
  for(const date of ['1900-02-29','2100-02-29','2026-02-29']){
    const data=load();
    data.effectiveFrom=date;
    assert.ok(audit1486TrackedForms(data).errors.includes('INVALID_EFFECTIVE_WINDOW'),date);
  }
  const data=load();
  data.effectiveFrom='2000-02-29';
  assert.equal(audit1486TrackedForms(data).errors.includes('INVALID_EFFECTIVE_WINDOW'),false);
});


test('actual PP1486 staging source pointer rejects malformed and credential-bearing URLs',()=>{
  for(const source of ['https://','https://user:secret@example.org/form','https://example.org/form'+String.fromCharCode(10),'http://example.org/form','https://example.org/form ']){
    const data=load();
    data.forms[0].source=source;
    const result=audit1486TrackedForms(data);
    assert.ok(result.errors.includes('MISSING_SOURCE:1'),source);
    assert.equal(result.releaseAllowed,false);
  }
  const data=load();
  assert.equal(audit1486TrackedForms(data).errors.includes('MISSING_SOURCE:1'),false);
});
