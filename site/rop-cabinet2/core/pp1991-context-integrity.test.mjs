import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileSecondaryEvidence} from './pp1991-secondary-evidence.mjs';

const context={organizationId:'org',year:2026,openingGrams:'1250'};

test('PP1991 reconciliation rejects class-instance request contexts',()=>{
 for(const value of [
  Object.assign(new Date('2026-01-01'),context),
  Object.assign(new Map(),context),
  Object.assign(new String('x'),context)
 ]){
  assert.deepEqual(reconcileSecondaryEvidence(value),{
   status:'BLOCKED',reason:'INVALID_CONTEXT',officialConfirmation:false
  });
 }
});

test('PP1991 reconciliation accepts ordinary and null-prototype request contexts',()=>{
 for(const value of [context,Object.assign(Object.create(null),context)]){
  const result=reconcileSecondaryEvidence(value);
  assert.equal(result.status,'STAGING');
  assert.equal(result.closingGrams,'1250');
  assert.equal(result.officialConfirmation,false);
 }
});
