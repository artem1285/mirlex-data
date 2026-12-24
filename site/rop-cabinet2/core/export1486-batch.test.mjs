import test from 'node:test';
import assert from 'node:assert/strict';
import {validateExport1486Batch as run} from './export1486-batch.mjs';
const lot={organizationId:'o',year:2026,lotId:'L',availableGrams:'5000',sourceVerified:true};
const row=(x={})=>({organizationId:'o',year:2026,lotId:'L',documentType:'DT',documentNumber:'D',documentLine:'1',grams:'1250',evidenceVerified:true,...x});
const input=()=>({organizationId:'o',year:2026,lots:[lot],allocations:[row()]});
test('staging returns only new reservations and exact remaining balance',()=>{
 const r=run({...input(),previouslyReserved:[row({documentLine:'2',grams:'750'})]});
 assert.equal(r.status,'STAGING');assert.equal(r.newGrams,'1250');
 assert.equal(r.lotBalances[0].remainingGrams,'3000');
 assert.equal(r.documentReservations.length,1);
 assert.equal(r.publicationAllowed,false);assert.equal(r.requiresPersistentTransaction,true);
});
test('duplicate evidence across previous and new blocked',()=>assert.equal(run({...input(),previouslyReserved:[row()]}).reason,'DOCUMENT_LINE_REUSED'));
test('lot overcapacity blocked',()=>assert.equal(run({...input(),allocations:[row({grams:'5001'})]}).reason,'LOT_CAPACITY_EXCEEDED'));
test('unknown and unverified evidence blocked',()=>{
 assert.equal(run({...input(),allocations:[row({lotId:'other'})]}).reason,'UNKNOWN_LOT');
 assert.equal(run({...input(),allocations:[row({evidenceVerified:false})]}).reason,'UNVERIFIED_ALLOCATION');
});
test('unsupported evidence type blocked by second gate',()=>assert.equal(run({...input(),allocations:[row({documentType:'UNKNOWN'})]}).reason,'UNVERIFIED_EVIDENCE'));
test('foreign organization blocked',()=>assert.equal(run({...input(),allocations:[row({organizationId:'other'})]}).reason,'UNVERIFIED_ALLOCATION'));
test('exact 24 digit mass preserved',()=>{
 const r=run({...input(),lots:[{...lot,availableGrams:'999999999999999999999999'}],allocations:[row({grams:'999999999999999999999998'})]});
 assert.equal(r.status,'STAGING');assert.equal(r.lotBalances[0].remainingGrams,'1');
});
test('empty batch blocked',()=>assert.equal(run({...input(),allocations:[]}).reason,'INVALID_CONTEXT'));
