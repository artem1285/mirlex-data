import test from 'node:test';
import assert from 'node:assert/strict';
import {reserveExportEvidence} from './export1486-evidence.mjs';
const base={organizationId:'org',allocations:[]};
test('non-record top-level export contexts cannot impersonate a valid request',()=>{
 for(const value of [Object.assign(new Date('2026-01-01'),base),Object.assign(new Map(),base),Object.assign(new String('x'),base)]){
  assert.deepEqual(reserveExportEvidence(value),{status:'BLOCKED',reason:'INVALID_CONTEXT',publicationAllowed:false});
 }
});
test('plain and null-prototype contexts remain accepted',()=>{
 assert.equal(reserveExportEvidence(base).status,'STAGING');
 assert.equal(reserveExportEvidence(Object.assign(Object.create(null),base)).status,'STAGING');
});
