import assert from 'node:assert/strict';
import test from 'node:test';
import {randomBytes,randomUUID} from 'node:crypto';
import {execFile,execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {createServer} from 'node:https';
import {request as httpRequest} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import pg from 'pg';
import {draftXlsx} from '../core/draft-xlsx.mjs';
import {profileDetails,random,seed} from './stress-fixtures.mjs';

const dsn=process.env.MIRLEX_STRESS_DATABASE_URL;
const container=process.env.MIRLEX_STRESS_CONTAINER;
assert.match(dsn??'',/^postgres:\/\/postgres:[a-f0-9]+@127\.0\.0\.1:\d+\/mirlex_cabinet2_test$/);
assert.match(container??'',/^[a-f0-9]{64}$/);
const pool=new pg.Pool({connectionString:dsn,options:'-c search_path=cabinet2_staging',connectionTimeoutMillis:5000});
pool.on('error',()=>{});
assert.equal((await pool.query("select to_regclass('cabinet2_staging.stress_disposable_guard') as guard")).rows[0].guard,'stress_disposable_guard');

const run=promisify(execFile);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const dir=await mkdtemp(join(tmpdir(),'mirlex-operational-'));
const subjectIds=['a','b'].map(()=>randomUUID());
const accounts=new Map(['a','b'].map((key,i)=>[key+'@example.invalid',subjectIds[i]]));
const tokens=new Map();
const cert=join(dir,'cert.pem'),key=join(dir,'key.pem');
const probe=join(dir,'probe.mjs');
await writeFile(probe,`process.on('message',message=>{
 if(message!=='measure-live-heap')return;
 globalThis.gc();
 process.send(process.memoryUsage());
});`);
execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1',
 '-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'ignore'});
const issuer=createServer({key:await readFile(key),cert:await readFile(cert)},async(req,res)=>{
 const send=(status,value)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(value));};
 const token=req.headers.authorization?.replace(/^Bearer /,'');
 if(req.url==='/api/test/auth/login'){
  const chunks=[];
  for await(const chunk of req)chunks.push(chunk);
  const credentials=JSON.parse(Buffer.concat(chunks).toString());
  if(!accounts.has(credentials.email)||credentials.password!=='synthetic test password')return send(401,{});
  const issued=randomBytes(32).toString('hex');
  tokens.set(issued,accounts.get(credentials.email));
  return send(200,{session_token:issued});
 }
 if(!tokens.has(token))return send(401,{});
 if(req.url==='/api/test/auth/logout'){tokens.delete(token);return send(200,{});}
 if(req.url==='/api/test/organizations')return send(200,{organizations:[{id:tokens.get(token)}]});
 return send(404,{});
});
issuer.listen(0,'127.0.0.1');
await once(issuer,'listening');
let child,base,backendOutput='';
async function start(extra={}){
 child=spawn(process.execPath,['--expose-gc','--import',probe,'server.mjs','--port','0'],{env:{PATH:process.env.PATH,TMPDIR:dir,
  MIRLEX_STAGING_DATABASE_URL:dsn,MIRLEX_STAGING_SCHEMA:'cabinet2_staging',MIRLEX_CABINET2_MODE:'authenticated',
  MIRLEX_CABINET2_AUTH_ORIGIN:'https://127.0.0.1:'+issuer.address().port,MIRLEX_CABINET2_AUTH_ORGANIZATIONS:subjectIds.join(','),
  NODE_EXTRA_CA_CERTS:cert,...extra},stdio:['ignore','pipe','pipe','ipc']});
 child.stderr.on('data',data=>{backendOutput+=String(data);});
 base=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Backend startup timed out')),10000);
  child.once('exit',code=>{clearTimeout(timer);reject(Error('Backend exited '+code));});
  child.stdout.on('data',data=>{
   const match=String(data).match(/MIRLEX staging listening on (127\.0\.0\.1:\d+)/);
   if(match){clearTimeout(timer);resolve('http://'+match[1]);}
  });
 });
}
async function stop(){
 if(child?.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited;}
}
test.after(async()=>{
 await stop();
 issuer.closeAllConnections();
 await new Promise(resolve=>issuer.close(resolve));
 await pool.end();
 await rm(dir,{recursive:true,force:true});
});
await start();

function send(path,cookie,method='GET',data,headers={}){
 const organization=tokens.get(cookie?.split('=')[1]);
 return fetch(base+'/api/'+path,{method,signal:AbortSignal.timeout(15000),headers:{...(cookie?{cookie}:{}),
  ...(method==='GET'?{}:{origin:base,'content-type':'application/json',...(organization?{'x-mirlex-organization':'mirlex:'+organization}:{})}),...headers},
  ...(data===undefined?{}:{body:JSON.stringify(data)})});
}
async function json(response,status){
 const payload=await response.json();
 assert.equal(response.status,status,JSON.stringify(payload).slice(0,200));
 return payload;
}
async function login(account){
 const response=await send('session',null,'POST',{email:account+'@example.invalid',password:'synthetic test password'});
 assert.equal(response.status,200);
 await response.json();
 return response.headers.get('set-cookie').split(';')[0];
}
const state=cookie=>send('state',cookie).then(response=>json(response,200));
const profile=(name,version)=>({name,version,grossKg:'0',profileDetails:{...profileDetails,activities:['production']}});
const entry=(reference,quantity='1000')=>({type:'production',date:'2026-03-01',name:'Одеяла',code:'13.92.11.110',reference,quantity});
const pdf=Buffer.from('%PDF-1.4\n% isolated operational original\n%%EOF');
const file=(name)=>({fileName:name,mimeType:'application/pdf',file:pdf.toString('base64')});
const book=reference=>({name:'journal.xlsx',file:draftXlsx([{name:'Журнал',rows:[
 ['Вид операции','Дата','Наименование','Код','Количество','Документ'],
 ['production','2026-03-01','Одеяла','13.92.11.110','1000',reference]
 ]}]).toString('base64')});
let a,b;
async function provisionAccounts(){
 if(a&&b)return;
 a=await login('a');b=await login('b');
 for(const [cookie,name] of [[a,'ООО А'],[b,'ООО Б']])
  await json(await send('state',cookie,'PUT',profile(name,(await state(cookie)).state.version)),200);
}

test('Malformed identity payloads deny access and never establish a session',async()=>{
 const {createMirlexAuth}=await import('./mirlex-auth.mjs');
 const token='a'.repeat(64), allowed=subjectIds[0];
 for(const payload of [null,{},[],{organizations:null},{organizations:[null]},{organizations:[{id:subjectIds[1]}]},{organizations:[{id:allowed},{id:allowed}]}]){
  const auth=createMirlexAuth('https://example.invalid',[allowed],async(url)=>
   Response.json(url.pathname.endsWith('/login')?{session_token:token}:payload));
  assert.equal(await auth.resolve(token),null);
  assert.equal(await auth.login({email:'a@example.invalid',password:'synthetic'}),null);
 }
 const auth=createMirlexAuth('https://example.invalid',[allowed],async()=>Response.json(null));
 assert.equal(await auth.login({email:'a@example.invalid',password:'synthetic'}),null);
 const valid=createMirlexAuth('https://example.invalid',[allowed],async(url)=>
  Response.json(url.pathname.endsWith('/login')?{session_token:token}:{organizations:[{id:allowed}]}));
 assert.equal(await valid.login({email:'a@example.invalid',password:'synthetic'}),token);
 assert.equal((await valid.resolve(token)).organizationId,'mirlex:'+allowed);
});

test('Authenticated HTTP scopes records, originals, drafts and expired sessions',async()=>{
 const root=await fetch(base);
 assert.equal(root.headers.get('set-cookie'),null);
 for(const route of ['state','catalog?q=13.92','contract','act-intake','operation-history?id=missing',
  'document?id=missing&version=1','report?form=PP741_APP1&version=1&format=json'])
  assert.equal((await send(route,null)).status,401,route);
 assert.equal((await send('state?scenario=training',null)).status,404);
 await provisionAccounts();
 const payload=Buffer.from(JSON.stringify(profile('ООО Буква',(await state(b)).state.version)));
 const split=payload.indexOf(Buffer.from('Б'))+1;
 assert.ok(split>1);
 const result=await new Promise((resolve,reject)=>{
  const req=httpRequest(base+'/api/state',{method:'PUT',headers:{cookie:b,origin:base,'content-type':'application/json',
   'content-length':payload.length,'x-mirlex-organization':'mirlex:'+subjectIds[1]}},res=>{
   res.resume();
   res.once('end',()=>resolve(res.statusCode));
  });
  req.once('error',reject);
  req.write(payload.subarray(0,split));
  setTimeout(()=>req.end(payload.subarray(split)),30);
 });
 assert.equal(result,200);
 assert.equal((await state(b)).profile.name,'ООО Буква');
 const original=(await json(await send('document',a,'POST',file('Первичный.pdf')),201)).original;
 const op=(await json(await send('operation',a,'PUT',{...entry('Операция А'),documentId:original.documentId,
  version:(await state(a)).state.version}),200)).state.operations[0];
 const contract=await json(await send('contract',a,'PUT',{number:'Т-1',date:'2026-01-01',start:'2026-01-01',end:'2026-12-31',
  partyName:'Испытатель',partyInn:'1234567890',version:0}),201);
 const card=await json(await send('nomenclature',a,'PUT',{type:'production',code:'13.92.11.120',name:'Отдельная позиция номенклатуры',version:0}),201);
 const saved=await json(await send('report?form=PP741_APP1',a,'POST'),201);
 for(const route of ['document?id='+original.documentId+'&version=1','operation-history?id='+op.id,'contract?id='+contract.id])
  assert.equal((await send(route,b)).status,404,route);
 const version=(await state(b)).state.version;
 assert.equal((await send('operation',b,'PUT',{...entry('Чужая'),id:op.id,version})).status,404);
 assert.equal((await send('operation',b,'PUT',{...entry('Чужой оригинал'),documentId:original.documentId,version})).status,404);
 assert.equal((await send('nomenclature',b,'PUT',{...card.item,name:'Другая запись'})).status,409);
 assert.equal((await send('report?form=PP741_APP1&format=json&version='+saved.revision.version,b)).status,422);
 assert.equal((await send('state',b,'PUT',profile('Чужой Origin',version),{origin:'https://foreign.invalid'})).status,403);
 assert.equal((await send('state',b,'PUT',profile('Без Origin',version),{origin:''})).status,403);
 assert.equal((await send('state',b,'PUT',profile('Чужой контекст вкладки',version),
  {'x-mirlex-organization':'mirlex:'+subjectIds[0]})).status,409);
 assert.equal((await send('state',b,'PUT',profile('Нет контекста',version),{'x-mirlex-organization':''})).status,409);
 assert.deepEqual((await state(b)).state.operations,[]);
 assert.equal((await state(b)).record.grossKg,'0');
 assert.equal((await state(b)).state.version,version);
 const download=await send('document?id='+original.documentId+'&version=1',a);
 assert.deepEqual(Buffer.from(await download.arrayBuffer()),pdf);
 const preview=await send('report?form=PP741_APP1&version=1&format=html&preview=1',a);
 assert.match(preview.headers.get('content-security-policy'),/^sandbox;/);
 assert.equal(preview.headers.get('cache-control'),'no-store');
 assert.equal((await send('document',a,'POST',{...file('discarded.pdf'),file:Buffer.alloc(2*1024*1024+1).toString('base64')})).status,413);
 assert.equal((await send('document',a,'POST',{...file('discarded.pdf'),file:Buffer.from('not pdf').toString('base64')})).status,422);
 const word=await readFile(new URL('./acceptance/fixtures/organization-card.doc',import.meta.url));
 const recognized=await json(await send('organization-card',a,'POST',{name:'card.doc',file:word.toString('base64')}),200);
 assert.equal(recognized.fields.inn,'0199999992');
 assert.equal((await send('organization-card',a,'POST',{name:'broken.doc',file:Buffer.from('not word').toString('base64')})).status,422);
 tokens.delete(a.split('=')[1]);
 assert.equal((await send('state',a)).status,401);
 a=await login('a');
 assert.equal((await state(a)).state.operations[0].id,op.id);
});

test('Interrupted profile and import are atomic, database and application restart recover committed rows',{timeout:85000},async()=>{
 await provisionAccounts();
 const lock=await pool.connect();
 try{
  await lock.query(`create function operational_interruption() returns trigger language plpgsql as $$
   begin
    if TG_TABLE_NAME='mirlex2_demo_scenario' and to_jsonb(NEW)->>'name'='ООО Прерванное' then
     perform pg_advisory_xact_lock(761924);
    elsif TG_TABLE_NAME='mirlex2_operation_history' and to_jsonb(NEW)#>>'{snapshot,reference}'='Прерванный импорт' then
     perform pg_advisory_xact_lock(761924);
    end if;
    return NEW;
   end $$`);
  await lock.query('create trigger operational_profile before update on mirlex2_demo_scenario for each row execute function operational_interruption()');
  await lock.query('create trigger operational_import before insert on mirlex2_operation_history for each row execute function operational_interruption()');
  await lock.query('select pg_advisory_lock(761924)');
  async function interrupt(request){
   let stopped=false;
   for(let i=0;i<80&&!stopped;i++){
    const result=await pool.query(`select pg_terminate_backend(pid) as stopped from pg_stat_activity
     where pid<>pg_backend_pid() and datname=current_database() and wait_event='advisory'
     and (query like 'update mirlex2_demo_scenario%' or query like 'with updated as%')`);
    stopped=result.rows.some(row=>row.stopped);
    if(!stopped)await wait(30);
   }
   assert.ok(stopped,'transaction reached the isolated interruption point');
   assert.equal((await request).status,503);
  }
  const initial=await state(a);
  await interrupt(send('state',a,'PUT',profile('ООО Прерванное',initial.state.version)));
  assert.equal((await state(a)).profile.name,initial.profile.name);
  assert.equal((await state(a)).state.version,initial.state.version);
  const xlsx=book('Прерванный импорт');
  const preview=await json(await send('journal-import',a,'POST',xlsx),200);
  assert.ok(preview.proof);
  await interrupt(send('journal-import',a,'POST',{...xlsx,proof:preview.proof}));
  const after=await state(a);
  assert.deepEqual(after.state.operations,initial.state.operations);
  assert.deepEqual(after.documents,initial.documents);
  assert.equal(after.state.version,initial.state.version);
 }finally{
  await lock.query('select pg_advisory_unlock(761924)');
  await lock.query('drop trigger if exists operational_profile on mirlex2_demo_scenario');
  await lock.query('drop trigger if exists operational_import on mirlex2_operation_history');
  await lock.query('drop function if exists operational_interruption()');
  lock.release();
 }
 const xlsx=book('Возобновлённый импорт');
 const first=await json(await send('journal-import',a,'POST',xlsx),200);
 await json(await send('journal-import',a,'POST',{...xlsx,proof:first.proof}),200);
 assert.equal((await send('journal-import',a,'POST',{...xlsx,proof:first.proof})).status,409);
 const committed=await state(a);
 await run('docker',['stop',container]);
 const health=await fetch(base+'/healthz',{signal:AbortSignal.timeout(10000)});
 assert.equal(health.status,503);
 assert.equal(health.headers.get('retry-after'),'5');
 await run('docker',['start',container]);
 let ready=false;
 for(let i=0;i<30&&!ready;i++){
  ready=(await fetch(base+'/healthz',{signal:AbortSignal.timeout(10000)})).ok;
  if(!ready)await wait(300);
 }
 assert.ok(ready);
 assert.deepEqual((await state(a)).state.operations,committed.state.operations);
 await stop();
 await start();
 assert.deepEqual((await state(a)).state.operations,committed.state.operations);
 assert.equal((await send('journal-import',a,'POST',{...xlsx,proof:first.proof})).status,409);
 assert.equal((await state(a)).state.operations.filter(row=>row.reference==='Возобновлённый импорт').length,1);
});

test('Soak: seeded repeated uploads, import/edit, calculation and downloads with bounded resources',{timeout:180000},async t=>{
 await provisionAccounts();
 const durationMs=Number(process.env.MIRLEX_OPERATIONAL_SOAK_MS??60000);
 assert.ok(Number.isInteger(durationMs)&&durationMs>=10000&&durationMs<=150000);
 const next=random(seed^0x6291),latencies=[];
 const snapshots=[];
 const pid=child.pid;
 const sample=async()=>{
  const text=await readFile('/proc/'+pid+'/status','utf8');
  const files=(await readdir('/proc/'+pid+'/fd')).length;
  const {rows:[db]}=await pool.query(`select count(*)::int as connections,
    count(*) filter(where state='idle in transaction')::int as open_transactions
    from pg_stat_activity where datname=current_database()`);
  const result={rssMiB:Math.round(Number(text.match(/^VmRSS:\s+(\d+)/m)[1])/1024),files,...db,temp:(await readdir(dir)).length};
  snapshots.push(result);
  return result;
 };
 async function liveHeap(){
  const measurement=once(child,'message',{signal:AbortSignal.timeout(6000)});
  child.send('measure-live-heap');
  const [values]=await measurement;
  const mib=bytes=>Math.round(bytes/1024/1024);
  return {liveHeapMiB:mib(values.heapUsed),externalMiB:mib(values.external),arrayBuffersMiB:mib(values.arrayBuffers)};
 }
 const before={...await sample(),...await liveHeap()};
 const start=performance.now();
 let iterations=0;
 while(performance.now()-start<durationMs){
  const cycle=performance.now(),cookie=iterations%2?a:b;
  const beforeImport=await state(cookie);
  const original=await json(await send('document',cookie,'POST',file('Стабильный оригинал.pdf')),201);
  if(iterations>1)assert.equal(original.reused,true);
  const workbook=book('Длительный цикл '+iterations);
  const draft=await json(await send('journal-import',cookie,'POST',workbook),200);
  await json(await send('journal-import',cookie,'POST',{...workbook,proof:draft.proof}),200);
  const snapshot=await state(cookie);
  assert.equal(snapshot.state.operations.length,beforeImport.state.operations.length+1);
  const current=snapshot.state.operations.at(-1),quantity=String(1000+next(99));
  const edited=await json(await send('operation',cookie,'PUT',{...current,quantity,version:snapshot.state.version}),200);
  assert.equal(edited.state.operations.at(-1).quantity,quantity);
  assert.ok(Number(edited.calculation.requiredKg)>0);
  const report=await json(await send('report?form=PP741_APP1',cookie,'POST'),201);
  const download=await send('report?form=PP741_APP1&format=xlsx&version='+report.revision.version,cookie);
  assert.equal(download.status,200);
  assert.equal(Buffer.from(await download.arrayBuffer()).subarray(0,2).toString(),'PK');
  latencies.push(performance.now()-cycle);
  iterations++;
  if(iterations%5===0)await sample();
 }
 await wait(11500);
 const after={...await sample(),...await liveHeap()};
 assert.ok(after.liveHeapMiB<=before.liveHeapMiB+32,JSON.stringify({before,after}));
 assert.equal(after.temp,before.temp);
 assert.equal(after.open_transactions,0);
 assert.ok(after.connections<=before.connections+1);
 assert.ok(after.files<=before.files+5);
 const peakMiB=Math.max(...snapshots.map(row=>row.rssMiB));

 latencies.sort((x,y)=>x-y);
 const q=percentage=>Math.round(latencies[Math.ceil(latencies.length*percentage)-1]);
 assert.ok(iterations>=10);
 assert.ok(!/synthetic test password|example\.invalid|postgres:\/\/|ООО Буква|0199999992/.test(backendOutput),'log contains sensitive fixture data');
 t.diagnostic(JSON.stringify({durationMs,iterations,p50Ms:q(.5),p95Ms:q(.95),p99Ms:q(.99),peakMiB,before,after}));
 const rssLimit=process.env.MIRLEX_OPERATIONAL_RSS_LIMIT_MIB;
 if(rssLimit!==undefined){
  const limit=Number(rssLimit);
  assert.ok(Number.isInteger(limit)&&limit>0,'RSS limit must be a positive integer');
  assert.ok(peakMiB<=limit,'RSS peak '+peakMiB+' MiB exceeds configured '+limit+' MiB');
 }
});

test('Chromium retains an offline edit and rejects stale writes across authenticated tabs',{timeout:45000},async()=>{
 await provisionAccounts();
 const {chromium}=await import(process.env.MIRLEX_PLAYWRIGHT_PACKAGE||'playwright');
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const context=await browser.newContext();
  const first=await context.newPage();
  first.setDefaultTimeout(7500);
  await first.goto(base+'/?scenario=training');
  await first.getByRole('heading',{name:'Вход в MIRLEX'}).waitFor();
  assert.deepEqual(await first.locator('#scenario option').allTextContents(),['Моя организация']);
  await first.getByLabel('Электронная почта MIRLEX').fill('a@example.invalid');
  await first.getByLabel('Пароль MIRLEX').fill('synthetic test password');
  await first.getByRole('button',{name:'Войти',exact:true}).click();
  await first.getByRole('button',{name:'Выйти',exact:true}).waitFor();
  const second=await context.newPage();
  second.setDefaultTimeout(7500);
  await second.goto(base);
  for(const page of [first,second]){
   await page.getByRole('button',{name:'Выйти',exact:true}).waitFor();
   await page.locator('[data-section=organization]').click();
  }
  const editing=first.locator('input[name=name]');
  const submit=page=>page.getByRole('button',{name:'Сохранить и перейти к учёту'});
  await editing.fill('ООО Офлайн');
  await context.setOffline(true);
  await submit(first).click();
  await first.getByText('Нет связи с сервером. Повторите попытку.',{exact:true}).waitFor();
  assert.equal(await editing.inputValue(),'ООО Офлайн');
  await context.setOffline(false);
  await second.locator('input[name=name]').fill('ООО Сохранено в соседней вкладке');
  await submit(second).click();
  await second.getByRole('heading',{name:'Журнал операций'}).waitFor();
  await submit(first).click();
  await first.getByText('Данные изменились. Обновите страницу перед сохранением.',{exact:true}).waitFor();
  assert.equal(await editing.inputValue(),'ООО Офлайн');
  assert.equal((await state(a)).profile.name,'ООО Сохранено в соседней вкладке');
  const previousB=await state(b);
  await context.clearCookies();
  await context.addCookies([{name:'mirlex2_session',value:b.split('=')[1],url:base}]);
  await submit(first).click();
  await first.getByText('Организация в сессии изменилась. Откройте актуальную карточку перед сохранением.',{exact:true}).waitFor();
  assert.equal((await state(b)).state.version,previousB.state.version);
  assert.equal((await state(b)).profile.name,previousB.profile.name);
 }finally{await browser.close();}
});

test('T123 login modal keeps the HTTPS session through redirect, reload and logout',{timeout:45000},async()=>{
 await stop();
 const site='https://mirlex.pro',core='https://core.mirlex.pro',prefix='/rop-cabinet2/';
 await start({MIRLEX_STAGING_PUBLIC_URL:core+prefix,MIRLEX_TILDA_ORIGIN:site,
  MIRLEX_CABINET2_REGISTER_URL:site+'/fixture-register',MIRLEX_CABINET2_RECOVERY_URL:site+'/fixture-recovery'});
 const {chromium}=await import(process.env.MIRLEX_PLAYWRIGHT_PACKAGE||'playwright');
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const context=await browser.newContext();
  const entry=await readFile(new URL('./t123-rop-uchet.html',import.meta.url),'utf8');
  const cabinet=await readFile(new URL('./t123-rop-cabinet2.html',import.meta.url),'utf8');
  await context.route(site+'/**',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:
   new URL(route.request().url()).pathname==='/rop-uchet'?'<a href="#mirlex-cabinet2-login">Начать учёт</a>'+entry:cabinet}));
  await context.route(core+prefix+'**',async route=>{
   const request=route.request(),url=new URL(request.url());
   const response=await fetch(base+'/'+url.pathname.slice(prefix.length)+url.search,{method:request.method(),
    headers:await request.allHeaders(),body:request.postDataBuffer()??undefined});
   const headers=Object.fromEntries(response.headers);
   delete headers['transfer-encoding'];
   await route.fulfill({status:response.status,headers,body:Buffer.from(await response.arrayBuffer())});
  });
  const page=await context.newPage();
  page.setDefaultTimeout(7500);
  await page.goto(site+'/rop-uchet');
  await page.getByText('Начать учёт').click();
  const frame=page.frameLocator('dialog iframe');
  assert.equal(await frame.getByRole('link',{name:'Регистрация'}).getAttribute('href'),site+'/fixture-register');
  assert.equal(await frame.getByRole('link',{name:'Восстановить пароль'}).getAttribute('href'),site+'/fixture-recovery');
  await frame.getByLabel('Электронная почта MIRLEX').fill('a@example.invalid');
  await frame.getByLabel('Пароль MIRLEX').fill('wrong');
  await frame.getByRole('button',{name:'Войти'}).click();
  await frame.getByRole('status').getByText('Проверьте реквизиты входа и право на кабинет № 2.').waitFor();
  await frame.getByLabel('Пароль MIRLEX').fill('synthetic test password');
  await frame.getByRole('button',{name:'Войти'}).click();
  await page.waitForURL(site+'/rop-cabinet2');
  const app=page.frameLocator('iframe');
  await app.getByRole('button',{name:'Выйти',exact:true}).waitFor();
  const [cookie]=await context.cookies(core);
  assert.equal(cookie.name,'__Host-mirlex2_session');
  assert.equal(cookie.httpOnly,true);
  assert.equal(cookie.secure,true);
  await page.reload();
  await app.getByRole('button',{name:'Выйти',exact:true}).click();
  await app.getByRole('heading',{name:'Вход в MIRLEX'}).waitFor();
  assert.equal((await context.cookies(core)).length,0);
 }finally{await browser.close();}
});
