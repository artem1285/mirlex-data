// Manual test on AdminVPS; only mirlex_cabinet2_test; all fixtures removed.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {commitBlock2Calculation} from './commit-block2.mjs';
import {block2Fixture} from './block2-integration-fixture.mjs';
if(!process.env.MIRLEX_PG_PACKAGE)throw Error('MIRLEX_PG_PACKAGE required');
const {Pool}=createRequire(import.meta.url)(process.env.MIRLEX_PG_PACKAGE);
const ci=process.env.CI==='true'&&process.env.MIRLEX_CI_POSTGRES==='1';
const db=new Pool({host:ci?'127.0.0.1':'/var/run/postgresql',port:5432,database:'mirlex_cabinet2_test',user:'postgres',password:ci?process.env.PGPASSWORD:undefined,max:4,connectionTimeoutMillis:5000,statement_timeout:10000});
const organizationId='test-'+randomUUID(),fixture=block2Fixture(organizationId);
const run=(patch={})=>commitBlock2Calculation({...fixture,db,...patch});
try{
 assert.equal((await db.query('select current_database() as name')).rows[0].name,'mirlex_cabinet2_test');
 for(const [id,unit,amount] of fixture.sources)
  await db.query('insert into mirlex2_claim_source(organization_id,source_id,unit,capacity) values ($1,$2,$3,$4)',[organizationId,id,unit,amount]);
 const first=await run();
 assert.equal(first.status,'STAGING_BLOCK2_BUNDLE',first.reason);
 assert.equal(first.results.settlement.totalPayableKopecks,'33990000');
 assert.equal(first.reservationStatus,'RESERVED');
 assert.equal(first.reservationReplayed,false);
 const replay=await run();
 assert.equal(replay.reservationReplayed,true,replay.reason);
 const changed=await run({loadRows:async()=>({...fixture.trusted,rateData:{...fixture.trusted.rateData,revision:'changed'}})});
 assert.equal(changed.reason,'IDEMPOTENCY_CONFLICT');
 const second=await run({request:{...fixture.request,requestId:'request-2'}});
 assert.equal(second.reason,'SOURCE_UNAVAILABLE_OR_EXCEEDED');
 const denied=await run({authorize:async s=>s.permission==='rop:preview'});
 assert.equal(denied.status,'BLOCKED');
 assert.equal((await db.query('select count(*)::int as n from mirlex2_claim_request where organization_id=$1',[organizationId])).rows[0].n,1);
 assert.equal((await db.query('select count(*)::int as n from mirlex2_claim_entry where organization_id=$1',[organizationId])).rows[0].n,5);
 assert.equal((await db.query('select count(*)::int as n from mirlex2_claim_source where organization_id=$1 and capacity=reserved',[organizationId])).rows[0].n,5);
 // Separate synthetic organization tests both legal routes against the same
 // original mixed lot and verifies the parent cap is reserved only once in total.
 const org2=organizationId+'-mixed',f=block2Fixture(org2),old=f.trusted.priorExports[0],base=old.lot;
 const part=(key,mode)=>({id:'claim-'+key,lot:{...base,id:key,settlement:mode,partitionSourceReference:'evidence-'+key,originalMassGrams:'50000000',originalPaidKopecks:mode==='fee_paid'?'25000000':undefined,recyclingVerified:mode==='recycling_completed',actReference:mode==='recycling_completed'?'old-act':undefined},
 allocations:[{...old.allocations[0],id:'alloc-'+key,lotId:key,sourceKey:'dt:'+key,grams:'10000000'}],
 application:{...old.application,rowId:'r1',reportingPeriodVerified:true}});
 const mixed={...old,lot:{...base,settlement:'mixed',partitionVerified:true,partitionReference:'partition-1'},allocations:undefined,application:undefined,parts:[part('paid','fee_paid'),part('recycled','recycling_completed')]};
 const sources=[...f.sources.filter(([id])=>id!=='export_document:dt:1'),['export_lot:paid','mass_grams','10000000'],['export_lot:recycled','mass_grams','10000000'],['export_document:dt:paid','mass_grams','10000000'],['export_document:dt:recycled','mass_grams','10000000']];
 const mixedRun=(patch={})=>commitBlock2Calculation({...f,db,loadRows:async()=>({...f.trusted,priorExports:[mixed]}),...patch});
 try{
  for(const [id,unit,amount] of sources)await db.query('insert into mirlex2_claim_source(organization_id,source_id,unit,capacity) values ($1,$2,$3,$4)',[org2,id,unit,amount]);
  const x=await mixedRun();
  assert.equal(x.status,'STAGING_BLOCK2_BUNDLE',x.reason);
  assert.equal(x.results.settlement.totalPayableKopecks,'28990000');
  assert.equal((await mixedRun()).reservationReplayed,true);
  assert.equal((await mixedRun({request:{...f.request,requestId:'request-2'}})).reason,'SOURCE_UNAVAILABLE_OR_EXCEEDED');
  assert.equal((await db.query('select count(*)::int as n from mirlex2_claim_entry where organization_id=$1',[org2])).rows[0].n,sources.length);
  assert.equal((await db.query("select reserved::text from mirlex2_claim_source where organization_id=$1 and source_id='export_lot:lot1'",[org2])).rows[0].reserved,'20000000');
  console.log('block2_mixed_export_postgresql_ok');
 }finally{
  const c=await db.connect();
  try{await c.query('begin');for(const table of ['mirlex2_claim_entry','mirlex2_claim_request','mirlex2_claim_source'])await c.query('delete from '+table+' where organization_id=$1',[org2]);await c.query('commit');}catch(e){await c.query('rollback');throw e;}finally{c.release();}
 }
 console.log('block2_calculation_postgresql_ok');
}finally{
 try{
 const c=await db.connect();
 try{await c.query('begin');for(const table of ['mirlex2_claim_entry','mirlex2_claim_request','mirlex2_claim_source'])await c.query('delete from '+table+' where organization_id=$1',[organizationId]);await c.query('commit');}catch(e){await c.query('rollback');throw e;}finally{c.release();}
 }finally{await db.end();}
}
