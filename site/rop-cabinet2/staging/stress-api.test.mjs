import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import pg from 'pg';
import {draftXlsx} from '../core/draft-xlsx.mjs';
import {expected,generate,profileDetails,random,roles,row,seed} from './stress-fixtures.mjs';

const base=process.env.MIRLEX_STRESS_TEST_URL,dsn=process.env.MIRLEX_STRESS_DATABASE_URL;
const container=process.env.MIRLEX_STRESS_CONTAINER,pid=process.env.MIRLEX_STRESS_PID;
assert.match(base??'',/^http:\/\/127\.0\.0\.1:\d+$/);
assert.match(dsn??'',/^postgres:\/\/postgres:[a-f0-9]+@127\.0\.0\.1:\d+\/mirlex_cabinet2_test$/);
assert.match(container??'',/^[a-f0-9]{64}$/);
assert.match(pid??'',/^\d+$/);
const pool=new pg.Pool({connectionString:dsn,options:'-c search_path=cabinet2_staging',connectionTimeoutMillis:5000});
pool.on('error',()=>{});
assert.equal((await pool.query("select to_regclass('cabinet2_staging.stress_disposable_guard') as guard")).rows[0].guard,'stress_disposable_guard');
test.after(()=>pool.end());

async function session({name='ООО Испытательное предприятие',types=roles}={}){
 const response=await fetch(base);
 assert.equal(response.status,200);
 const cookie=response.headers.get('set-cookie').split(';')[0];
 const client=(path,method='GET',data)=>fetch(base+'/api/'+path+(path.includes('?')?'&':'?')+'scenario=training',{
  method,headers:{cookie,'content-type':'application/json'},signal:AbortSignal.timeout(20000),...(data?{body:JSON.stringify(data)}:{})
 });
 const state=await json(await client('state'),200);
 await json(await client('state','PUT',{name,grossKg:'0',version:state.state.version,
  profileDetails:{...profileDetails,activities:types,flags:['export','secondary','recycling']}}),200);
 return Object.assign(client,{organizationId:cookie.split('=')[1]+':training'});
}
async function json(response,status){
 const data=await response.json();
 assert.equal(response.status,status,JSON.stringify(data).slice(0,200));
 return data;
}
const current=async client=>json(await client('state'),200);
const save=(client,operation,version)=>client('operation','PUT',{...operation,version});
const tick=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const rss=async()=>Number((await readFile('/proc/'+pid+'/status','utf8')).match(/^VmRSS:\s+(\d+)/m)[1])/1024;
async function measure(label,action,count){
 const samples=[];
 let failures=0,peakRss=await rss();
 for(let i=0;i<count;i++){
  const start=performance.now();
  try{await action(i);}catch(error){failures++;console.error(label,error.message);}
  samples.push(performance.now()-start);
  peakRss=Math.max(peakRss,await rss());
 }
 samples.sort((a,b)=>a-b);
 const value=quantile=>Number(samples[Math.ceil(count*quantile)-1].toFixed(2));
 console.log(JSON.stringify({label,n:count,p50:value(.5),p95:value(.95),p99:value(.99),peakRssMiB:Number(peakRss.toFixed(1)),failures}));
 assert.equal(failures,0);
}

test('seeded sample through API and real PostgreSQL',async()=>{
 const next=random(seed^0x2414);
 for(let i=0;i<24;i++){
  const client=await session(),entries=generate(next,2026);
  let snapshot=await current(client);
  for(const entry of entries){
   const {id,...operation}=entry;
   snapshot=await json(await save(client,operation,snapshot.state.version),200);
  }
  const check=expected(entries,2026);
  assert.equal(snapshot.calculation.feeKopecks,check.fee,JSON.stringify({seed:seed^0x2414,i,entries}));
  assert.equal(snapshot.calculation.requiredKg,check.required);
  assert.equal(snapshot.state.operations.length,entries.length);
 }
});

test('journal scale to 10,000, report latency and write limit',async()=>{
 const client=await session({types:['production']});
 for(const size of [100,500,1000,5000,10000]){
  // Seed the already accumulated history efficiently, then use real HTTP for calculation and reports.
  const entries=Array.from({length:size},(_,i)=>row(randomUUID(),'production',1000));
  await pool.query('update mirlex2_demo_scenario set operations=$2,version=version+1 where organization_id=$1',
   [client.organizationId,JSON.stringify(entries)]);
  await measure('calculate:'+size,async()=>{
   const snapshot=await current(client);
   assert.equal(snapshot.state.operations.length,size);
   assert.equal(snapshot.calculation.requiredKg,size*300);
   assert.equal(snapshot.calculation.feeKopecks,String(BigInt(size)*607500n));
  },40);
  await measure('save-report:'+size,async()=>{
   const saved=await json(await client('report?form=PP1990_APP1','POST'),201);
   assert.equal(saved.prepared.draft.tables[0].summary.payableRub,String(size*6075));
  },40);
 }
 const state=await current(client),{id,...newEntry}=row('overflow','production',1);
 const result=await json(await save(client,newEntry,state.state.version),422);
 assert.equal(result.reason,'OPERATIONS_LIMIT');
 const edited={...state.state.operations[0],quantity:'2000'};
 const saved=await json(await save(client,edited,state.state.version),200);
 assert.equal(saved.calculation.requiredKg,3000300);
 assert.equal(saved.state.operations.length,10000);
});

test('1, 5, 10, 25 and 50 isolated sessions under concurrent calculation',async()=>{
 const clients=await Promise.all(Array.from({length:50},(_,i)=>session({name:'ООО Испытание '+i,types:['production']})));
 for(const [i,client] of clients.entries()){
  const {id,...input}=row('parallel','production',1000*(i+1));
  await json(await save(client,input,(await current(client)).state.version),200);
 }
 for(const users of [1,5,10,25,50]){
  // A percentile sample is the latency of a parallel burst, not an individual request.
  await measure('concurrent-burst:'+users,async()=>Promise.all(clients.slice(0,users).map(async(client,i)=>{
   const data=await current(client);
   assert.equal(data.profile.name,'ООО Испытание '+i);
   assert.equal(data.calculation.requiredKg,(i+1)*300);
   assert.equal(data.state.operations.length,1);
  })),40);
 }
});

test('parallel add, edit and XLSX import share one version; stale replay is refused',async()=>{
 const client=await session({types:['production']});
 const {id,...first}=row('initial','production',1000);
 const state=await json(await save(client,first,(await current(client)).state.version),200);
 const version=state.state.version;
 const workbook=draftXlsx([{name:'Журнал',rows:[
  ['Вид операции','Дата','Наименование','Код','Количество','Документ'],
  ['production',first.date,first.name,first.code,'1000','Импорт конкурентный']
 ]}]);
 const file={name:'stress.xlsx',file:workbook.toString('base64')};
 const preview=await json(await client('journal-import','POST',file),200);
 assert.ok(preview.proof);
 const write=()=>client('journal-import','POST',{...file,proof:preview.proof});
 const jobs=[()=>save(client,{...first,reference:'Новая строка'},version),
  ()=>save(client,{...state.state.operations[0],quantity:'2000'},version),write];
 const responses=await Promise.all(jobs.map(job=>job()));
 assert.deepEqual(responses.map(r=>r.status).sort(),[200,409,409]);
 for(const job of jobs)assert.equal((await job()).status,409);
 const clean=await current(client);
 assert.equal(clean.state.version,version+1);
 assert.equal(clean.calculation.requiredKg,600);
});

test('terminated SQL transaction rolls back; PostgreSQL restart preserves data and restores HTTP',async()=>{
 const client=await session({types:['production']});
 const state=await current(client);
 const lock=await pool.connect();
 try{
  await lock.query(`create function stress_interrupt() returns trigger language plpgsql as $$
   begin if NEW.snapshot->>'reference'='Источник interrupted' then
    perform pg_advisory_xact_lock(761923); end if; return NEW; end $$`);
  await lock.query('create trigger stress_interrupt before insert on mirlex2_operation_history for each row execute function stress_interrupt()');
  await lock.query('select pg_advisory_lock(761923)');
  const {id,...input}=row('interrupted','production',1000);
  const pending=save(client,input,state.state.version);
  let terminated=false;
  for(let i=0;i<100&&!terminated;i++){
   const result=await pool.query(`select pg_terminate_backend(pid) as stopped from pg_stat_activity
    where pid<>pg_backend_pid() and wait_event='advisory' and query like '%mirlex2_operation_history%'`);
   terminated=result.rows.some(r=>r.stopped);
   if(!terminated)await tick(25);
  }
  assert.ok(terminated);
  assert.equal((await pending).status,500);
  assert.deepEqual((await current(client)).state.operations,[]);
  assert.equal((await current(client)).state.version,state.state.version);
  await json(await save(client,{...input,reference:'Повтор после сбоя'},state.state.version),200);
 }finally{
  await lock.query('select pg_advisory_unlock(761923)');
  await lock.query('drop trigger stress_interrupt on mirlex2_operation_history');
  await lock.query('drop function stress_interrupt()');
  lock.release();
 }
 assert.equal((await current(client)).state.operations.length,1);
 const docker=promisify(execFile);
 await docker('docker',['stop',container]);
 assert.ok((await fetch(base+'/healthz',{signal:AbortSignal.timeout(10000)})).status>=500);
 await docker('docker',['start',container]);
 let healthy=false;
 for(let attempt=0;attempt<30;attempt++){
  if((await fetch(base+'/healthz',{signal:AbortSignal.timeout(10000)})).ok){healthy=true;break;}
  await tick(500);
 }
 assert.ok(healthy,'backend did not reconnect to the restarted PostgreSQL');
 assert.equal((await current(client)).state.operations.length,1);
 assert.equal((await current(client)).calculation.requiredKg,300);
});
