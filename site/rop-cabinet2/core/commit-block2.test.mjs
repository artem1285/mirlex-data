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

test('mixed prior export reserves parent, distinct portions and documents while applying both legal routes',async()=>{
 const f=block2Fixture(),{db,queries}=fake(),old=f.trusted.priorExports[0];
 const base=old.lot;
 const make=(key,mode,grams)=>({id:'claim-'+key,lot:{...base,id:key,settlement:mode,partitionSourceReference:'evidence-'+key,originalMassGrams:'50000000',originalPaidKopecks:mode==='fee_paid'?'25000000':undefined,recyclingVerified:mode==='recycling_completed',actReference:mode==='recycling_completed'?'old-act':undefined},
 allocations:[{...old.allocations[0],id:'alloc-'+key,lotId:key,sourceKey:'dt:'+key,grams}],
 application:{...old.application,rowId:'r1',reportingPeriodVerified:true}});
 const mixed={...old,lot:{...base,settlement:'mixed',partitionVerified:true,partitionReference:'partition-1'},allocations:undefined,application:undefined,
 parts:[make('paid','fee_paid','10000000'),make('recycled','recycling_completed','10000000')]};
 const loadRows=async()=>({...f.trusted,priorExports:[mixed]});
 const x=await commitBlock2Calculation({...f,db,loadRows});
 assert.equal(x.status,'STAGING_BLOCK2_BUNDLE',x.reason);
 assert.equal(x.results.settlement.totalPayableKopecks,'28990000');
 assert.equal(x.results.priorExports.length,2);
 const updates=queries.filter(q=>q.sql.startsWith('UPDATE')).map(q=>[q.params[1],q.params[2]]);
 assert.ok(updates.some(([id,v])=>id==='export_lot:lot1'&&v==='20000000'));
 assert.ok(updates.some(([id,v])=>id==='export_lot:paid'&&v==='10000000'));
 assert.ok(updates.some(([id,v])=>id==='export_lot:recycled'&&v==='10000000'));
 const invalid=fake();
 const bad=await commitBlock2Calculation({...f,db:invalid.db,loadRows:async()=>({...f.trusted,priorExports:[{...mixed,parts:[mixed.parts[0],{...mixed.parts[1],lot:{...mixed.parts[1].lot,originalMassGrams:'60000000'}}]}]})});
 assert.equal(bad.reason,'MIXED_PARTITION_BALANCE');
 assert.equal(invalid.queries.length,0);
});
