import test from 'node:test';
import assert from 'node:assert/strict';
import { assessFormReleaseGate } from './form-release-gate.mjs';

// Explicitly incomplete legal inventory. This test must never fabricate a form matrix.
const required = Object.freeze([
  'pp741-report', 'pp742-app1', 'pp742-app2',
  'pp1990-fee', 'pp1486-app1', 'pp1486-app2', 'pp1486-app3',
  'pp1991-rop', 'pp1991-share'
]);

test('missing official report forms fail closed, even when some staging forms exist', () => {
  const result = assessFormReleaseGate({
    requiredForms: required,
    matrices: [
      {id:'pp1486-app1',status:'STAGING',legallyVerified:false,fields:['tnved']},
      {id:'pp1991-rop',status:'STAGING',legallyVerified:false,fields:['massKg']}
    ],
    evidence:[]
  });
  assert.equal(result.formMatricesReady,false);
  assert.deepEqual(result.blockers.map(x=>x.id),required);
  assert.equal(result.blockers.find(x=>x.id==='pp741-report').reason,'MISSING_MATRIX');
  assert.equal(result.blockers.find(x=>x.id==='pp1486-app1').reason,'NOT_LEGALLY_VERIFIED');
});

test('one verified appendix cannot authorize an entire multi-appendix act', () => {
  const evidence=[{formId:'pp1486-app1',independentlyReviewed:true,allFootnotesChecked:true,effectiveEditionChecked:true,officialSourceUrl:'https://publication.pravo.gov.ru/fixture-not-a-verified-source'}];
  const result=assessFormReleaseGate({
    requiredForms:['pp1486-app1','pp1486-app2','pp1486-app3'],
    matrices:[{id:'pp1486-app1',status:'VERIFIED',legallyVerified:true,fields:['netKg']}],
    evidence
  });
  assert.equal(result.formMatricesReady,false);
  assert.deepEqual(result.blockers.map(x=>x.id),['pp1486-app2','pp1486-app3']);
});

test('missing appendix and duplicated matrix both remain explicit blockers', () => {
  const result=assessFormReleaseGate({
    requiredForms:['pp742-app1','pp742-app2'],
    matrices:[
      {id:'pp742-app1',status:'VERIFIED',legallyVerified:true,fields:['kg']},
      {id:'pp742-app1',status:'VERIFIED',legallyVerified:true,fields:['kg']}
    ],evidence:[]
  });
  assert.deepEqual(result.blockers,[
    {id:'pp742-app1',reason:'DUPLICATE_MATRIX'},
    {id:'pp742-app2',reason:'MISSING_MATRIX'}
  ]);
});
