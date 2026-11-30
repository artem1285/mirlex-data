// Manual AdminVPS integration test; isolated database only.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {reserveClaims} from '../core/claim-reservation.mjs';
if(!process.env.MIRLEX_PG_PACKAGE)throw Error('MIRLEX_PG_PACKAGE required');
const {Pool}=createRequire(import.meta.url)(process.env.MIRLEX_PG_PACKAGE);
const ci=process.env.CI==='true'&&process.env.MIRLEX_CI_POSTGRES==='1';
const db=new Pool({host:ci?'127.0.0.1':'/var/run/postgresql',port:5432,database:'mirlex_cabinet2_test',user:'postgres',password:ci?process.env.PGPASSWORD:undefined,max:4,connectionTimeoutMillis:5000,statement_timeout:10000});
const organizationId='test-'+randomUUID();
const run=(requestId,claims)=>reserveClaims(db,{organizationId,requestId,claims});
const mass=(sourceId,amount)=>({sourceId,amount:String(amount),unit:'mass_grams'});
try{
 const identity=await db.query('select current_database() as name');
 assert.equal(identity.rows[0].name,'mirlex_cabinet2_test');
 await db.query("insert into mirlex2_claim_source(organization_id,source_id,unit,capacity) values ($1,'a','mass_grams',42000),($1,'b','mass_grams',42000)",[organizationId]);
 assert.equal((await run('r1',[mass('a',30000)])).replayed,false);
 assert.equal((await run('r1',[mass('a',30000)])).replayed,true);
 await assert.rejects(run('r1',[mass('a',31000)]),/IDEMPOTENCY_CONFLICT/);
 assert.equal((await run('r2',[mass('a',12000)])).status,'RESERVED');
 await assert.rejects(run('r3',[mass('a',1000)]),/SOURCE_UNAVAILABLE_OR_EXCEEDED/);
 await assert.rejects(run('rollback',[mass('b',1000),mass('missing',1000)]),/SOURCE_UNAVAILABLE_OR_EXCEEDED/);
 assert.equal((await db.query("select reserved::text from mirlex2_claim_source where organization_id=$1 and source_id='b'",[organizationId])).rows[0].reserved,'0');
 const parallel=await Promise.allSettled([run('p1',[mass('b',30000)]),run('p2',[mass('b',30000)])]);
 assert.equal(parallel.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(parallel.filter(x=>x.status==='rejected'&&/SOURCE_UNAVAILABLE_OR_EXCEEDED/.test(x.reason.message)).length,1);
 const result=await db.query('select source_id,reserved::text from mirlex2_claim_source where organization_id=$1 order by source_id',[organizationId]);
 assert.deepEqual(result.rows,[{source_id:'a',reserved:'42000'},{source_id:'b',reserved:'30000'}]);
 console.log('claim_reservation_integration_ok');
}finally{
 try{
 const c=await db.connect();
 try{await c.query('begin');for(const table of ['mirlex2_claim_entry','mirlex2_claim_request','mirlex2_claim_source'])await c.query('delete from '+table+' where organization_id=$1',[organizationId]);await c.query('commit');}catch(e){await c.query('rollback');throw e;}finally{c.release();}
 }finally{await db.end();}
}
