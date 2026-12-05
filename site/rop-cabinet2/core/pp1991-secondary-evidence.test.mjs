import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileSecondaryEvidence as run} from './pp1991-secondary-evidence.mjs';
const line=(overrides={})=>({organizationId:'org',year:2026,sourceId:'doc',lineId:'1',grams:'1250',evidenceVerified:true,...overrides});
const base={organizationId:'org',year:2026,openingGrams:'500',receipts:[line()],consumption:[line({grams:'1000'})],confirmedGrams:'1000'};
test('exact stock and eligible confirmed mass',()=>{const r=run(base);assert.equal(r.status,'STAGING');assert.equal(r.closingGrams,'750');assert.equal(r.officialConfirmation,false)});
test('cannot confirm more than used',()=>assert.equal(run({...base,confirmedGrams:'1001'}).reason,'CONFIRMATION_EXCEEDS_CONSUMPTION'));
test('cannot overdraw stock',()=>assert.equal(run({...base,otherOutflow:[line({grams:'800'})]}).reason,'NEGATIVE_STOCK'));
test('reject duplicate source lines',()=>assert.equal(run({...base,receipts:[line(),line()]}).reason,'DUPLICATE_SOURCE_LINE'));
test('reject foreign and unverified evidence',()=>{assert.equal(run({...base,receipts:[line({organizationId:'other'})]}).reason,'UNVERIFIED_SOURCE');assert.equal(run({...base,receipts:[line({evidenceVerified:false})]}).reason,'UNVERIFIED_SOURCE')});
test('reject fractional and negative mass',()=>assert.equal(run({...base,receipts:[line({grams:'1.5'})]}).reason,'UNVERIFIED_SOURCE'));
test('reject invalid reporting year',()=>assert.equal(run({...base,year:2026.5}).reason,'INVALID_CONTEXT'));
test('big integer arithmetic exact',()=>{const r=run({organizationId:'org',year:2026,openingGrams:'999999999999999999999999',confirmedGrams:'0'});assert.equal(r.closingGrams,'999999999999999999999999')});

test('malformed context fails closed instead of throwing',()=>{
 for(const value of [null,undefined,[],42,'invalid']){
  assert.deepEqual(run(value),{status:'BLOCKED',reason:'INVALID_CONTEXT',officialConfirmation:false});
 }
});

test('reject array masquerading as verified secondary source row',()=>{
 const forged=Object.assign([],line());
 assert.equal(run({...base,receipts:[forged]}).reason,'UNVERIFIED_SOURCE');
 assert.equal(run({...base,consumption:[forged]}).reason,'UNVERIFIED_SOURCE');
});

test('reject non-plain objects masquerading as verified evidence',()=>{
 for(const row of [Object.assign(new Date('2026-01-01'),line()),Object.assign(new Map(),line()),Object.assign(new String('x'),line())]){
  assert.equal(run({...base,receipts:[row]}).reason,'UNVERIFIED_SOURCE');
  assert.equal(run({...base,consumption:[row]}).reason,'UNVERIFIED_SOURCE');
 }
});
