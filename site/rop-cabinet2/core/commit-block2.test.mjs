import test from 'node:test';
import assert from 'node:assert/strict';
import {commitBlock2Calculation} from '../server/commit-block2.mjs';
import {block2Fixture} from '../server/block2-integration-fixture.mjs';
function fake(){
 const queries=[];
 const db={connect:async()=>({query:async(sql,params)=>{queries.push({sql,params});return {rowCount:1,rows:[{}]};},release(){}})};
 return {db,queries};
}
test('protected calculation reserves five exact source amounts in one transaction',async()=>{
 const f=block2Fixture(),{db,queries}=fake();
 const x=await commitBlock2Calculation({...f,db});
 assert.equal(x.status,'STAGING_BLOCK2_BUNDLE');
 assert.equal(x.results.settlement.totalPayableKopecks,'33990000');
 assert.equal(x.reservationStatus,'RESERVED');
 assert.equal(x.persistentClaimReservationVerified,true);
 assert.equal(queries[0].sql,'BEGIN');
 assert.equal(queries.at(-1).sql,'COMMIT');
 const updates=queries.filter(q=>q.sql.startsWith('UPDATE')).map(q=>[q.params[1],q.params[3],q.params[2]]);
 assert.deepEqual(updates.sort(),f.sources.sort());
 const record=queries.find(q=>q.sql.startsWith('INSERT INTO mirlex2_claim_request'));
 assert.match(JSON.parse(record.params[2]).scopeFingerprint,/^[a-f0-9]{64}$/);
});
test('unverified sources, denied commit permission and missing carryover cannot write',async()=>{
 const f=block2Fixture();
 for(const patch of [{resolveSource:async()=>null},{authorize:async s=>s.permission==='rop:preview'},
  {loadRows:async()=>({...f.trusted,rows:[{...f.trusted.rows[0],priorCarryoverEvidence:undefined}]})}]){
  const {db,queries}=fake();
  assert.equal((await commitBlock2Calculation({...f,db,...patch})).status,'BLOCKED');
  assert.equal(queries.length,0);
 }
});
test('browser-injected claim values are ignored and failed reservation never returns verified',async()=>{
 const f=block2Fixture(),{db,queries}=fake();
 const x=await commitBlock2Calculation({...f,db,request:{...f.request,rows:[],claims:[{amount:'1'}]}});
 assert.equal(x.results.settlement.totalPayableKopecks,'33990000');
 assert.equal(queries.filter(q=>q.sql.startsWith('UPDATE')).length,5);
 const rejected=await commitBlock2Calculation({...f,db:{connect:async()=>{throw Error('offline')}}});
 assert.equal(rejected.status,'BLOCKED');assert.notEqual(rejected.persistentClaimReservationVerified,true);
});
