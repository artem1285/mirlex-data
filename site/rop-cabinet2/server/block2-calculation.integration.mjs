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
 console.log('block2_calculation_postgresql_ok');
}finally{
 try{
 const c=await db.connect();
 try{await c.query('begin');for(const table of ['mirlex2_claim_entry','mirlex2_claim_request','mirlex2_claim_source'])await c.query('delete from '+table+' where organization_id=$1',[organizationId]);await c.query('commit');}catch(e){await c.query('rollback');throw e;}finally{c.release();}
 }finally{await db.end();}
}
