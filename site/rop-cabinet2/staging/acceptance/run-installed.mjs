import http from 'node:http';
import {spawn} from 'node:child_process';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

const checkout=resolve(process.argv[2]??'/opt/mirlex-cabinet2-staging');
const listenPort=(value,fallback)=>{
 const parsed=Number(value??fallback);
 if(!Number.isInteger(parsed)||parsed<1024||parsed>65535)throw Error('Invalid acceptance port');
 return parsed;
};
const port=listenPort(process.env.MIRLEX_ACCEPTANCE_PORT,3310);
const isolatedPort=listenPort(process.env.MIRLEX_ACCEPTANCE_BACKEND_PORT,3311);
if(port===isolatedPort)throw Error('Acceptance and backend ports must differ');
const isolatedOnly=process.argv.includes('--isolated-only');
const accountingOnly=process.argv.includes('--accounting-only');
const reportingOnly=process.argv.includes('--reporting-only');
const live='http://127.0.0.1:3000', isolated='http://127.0.0.1:'+isolatedPort;
const stage='site/rop-cabinet2/staging';
const password=(await readFile(process.env.MIRLEX_ACCEPTANCE_PASSWORD_FILE,'utf8')).trim();
if(!/^[a-f0-9]{64}$/.test(password))throw Error('Use a private file with a 32-byte hex password');
const credential=Buffer.from('Basic '+Buffer.from('acceptance:'+password).toString('base64'));
const csrf=randomBytes(24).toString('hex');
const origins=new Set([`http://127.0.0.1:${port}`,`http://localhost:${port}`]);
const env=Object.fromEntries(['PATH','HOME','LANG','TMPDIR','npm_config_cache','npm_config_offline','MIRLEX_PLAYWRIGHT_PACKAGE','MIRLEX_CHROMIUM_BINARY']
 .filter(key=>process.env[key]).map(key=>[key,process.env[key]]));
let report=null, artifacts=null, running=false, activeRun=null;

function processRun(command,args,{cwd=checkout,extra={},timeout=180000}={}){
 const child=spawn(command,args,{cwd,env:{...env,...extra},detached:true,stdio:['ignore','pipe','pipe']});
 let output='';
 const capture=buffer=>{output=(output+buffer.toString()).slice(-18000);};
 child.stdout.on('data',capture);
 child.stderr.on('data',capture);
 const stop=()=>{try{process.kill(-child.pid,'SIGTERM');}catch{}};
 const timer=setTimeout(stop,timeout);
 const done=new Promise(resolve=>{
  child.once('error',error=>resolve({code:1,output:error.message}));
  child.once('close',code=>resolve({code:code??1,output}));
 }).finally(()=>clearTimeout(timer));
 return {stop,done, output:()=>output};
}
async function git(...args){
 const result=await processRun('git',args).done;
 if(result.code)throw Error('Не удалось проверить Git checkout');
 return result.output.trim();
}
async function ready(base){
 const response=await fetch(base+'/healthz',{signal:AbortSignal.timeout(1500)});
 if(!response.ok||(await response.json()).status!=='ok')throw Error('healthz failed');
}
async function external(){
 const result=(service,status,reason)=>report.blocks.push({name:service,status,reason});
 try{
  const session=await fetch(live+'/',{signal:AbortSignal.timeout(4000)});
  const cookie=session.headers.get('set-cookie')?.split(';')[0];
  if(!session.ok||!cookie)throw Error('Не получена испытательная сессия');
  const response=await fetch(live+'/api/organization-lookup?scenario=training',{
   method:'POST',headers:{cookie,'content-type':'application/json'},
   body:JSON.stringify({query:'7707083893'}),signal:AbortSignal.timeout(7000)
  });
  const reply=await response.json();
  if(response.status===503||response.status===429)result('DaData','BLOCKED','Провайдер или ключ недоступен. См. код DaData в журнале тестового сервиса.');
  else if(response.ok&&reply.items?.some(item=>item.inn==='7707083893'))result('DaData','PASS','Получена организация по контрольному ИНН.');
  else result('DaData','FAIL','HTTP '+response.status+' или отсутствует контрольный ИНН.');
 }catch{result('DaData','BLOCKED','Испытательный HTTP-маршрут недоступен.');}
 // Auth is read-only and goes directly to the configured existing test issuer.
 if(!process.env.MIRLEX_ACCEPTANCE_AUTH_FILE){
  result('MIRLEX Auth','BLOCKED','Не задана отдельная испытательная учётная запись.');
  return;
 }
 try{
  const {origin,organizationId,email,password}=JSON.parse(await readFile(process.env.MIRLEX_ACCEPTANCE_AUTH_FILE,'utf8'));
  const {createMirlexAuth}=await import('../mirlex-auth.mjs');
  const auth=createMirlexAuth(origin,[organizationId]);
  const token=await auth.login({email,password});
  if(!token)result('MIRLEX Auth','FAIL','Вход или принадлежность к испытательной организации отклонены.');
  else{
   await auth.logout(token);
   result('MIRLEX Auth','PASS','Вход и принадлежность к испытательной организации подтверждены. Отправлен запрос выхода.');
  }
 }catch{result('MIRLEX Auth','BLOCKED','Проверьте конфигурацию и доступность испытательного поставщика авторизации.');}
}

async function run(){
 running=true;
 report={status:'RUNNING',blocks:[],screenshots:[]};
 let scratch,backend;
 try{
  const sha=await git('rev-parse','HEAD');
  report.sha=sha;
  if(!/^[a-f0-9]{40}$/.test(sha)||await git('status','--porcelain','--untracked-files=no'))
   throw Error('Checkout должен содержать установленный коммит без незакоммиченных изменений.');
  if(!isolatedOnly){
   await ready(live);
   await external();
  }
  scratch=await mkdtemp(join(tmpdir(),'mirlex-acceptance-'));
  const copy=join(scratch,'source.tar');
  const archived=await processRun('git',['archive','--output='+copy,sha,stage,'site/rop-cabinet2/core',
   'site/rop-cabinet2/server','site/rop-cabinet2/data','rop-2414.json']).done;
  if(archived.code||(await processRun('tar',['-xf',copy,'-C',scratch]).done).code)throw Error('Не удалось подготовить копию установленного SHA.');
  const cwd=join(scratch,stage);
  // A fresh database from run-local.sh, with no inherited application DSN or secrets.

  const dbFile=join(scratch,'database.env');
  backend=processRun('bash',['run-local.sh','--port',String(isolatedPort)],{cwd,timeout:600000,
   extra:{MIRLEX_STAGING_SCHEMA:'cabinet2_staging',MIRLEX_STAGING_DATABASE_URL_FILE:dbFile}});
  const boot=await Promise.race([
   backend.done.then(value=>({error:value.output})),
   (async()=>{for(let attempt=0;attempt<45;attempt++){
    try{if(backend.output().includes('MIRLEX staging listening on 127.0.0.1:'+isolatedPort)){await ready(isolated);return {};}}catch{}
    await new Promise(r=>setTimeout(r,1000));
   }return {error:'Истекло время запуска испытательной PostgreSQL или приложения.'};})()
  ]);
  if(boot.error!==undefined)throw Error('Испытательная копия недоступна. '+boot.error.slice(-3000));
  const dsn=(await readFile(dbFile,'utf8')).match(/^export MIRLEX_STAGING_DATABASE_URL=(postgres:\/\/postgres:[a-f0-9]+@127\.0\.0\.1:\d+\/mirlex_cabinet2_test)\n$/)?.[1];
  if(!dsn)throw Error('Не получено подключение к новой испытательной базе.');
  const images=join(scratch,'images');
  for(const [name,files,pattern] of [
   ['Адаптивность пяти разделов',['browser-layout.test.mjs'],'CSS px'],
   ['Пять разделов и восемь вкладок учёта',['browser-layout.test.mjs'],'Организация →|lookup|F001–F010'],
   ['Проверка API кабинета и договоров',['browser-workflow.test.mjs'],'.*'],
   ['Сквозной учёт и модель восьми вкладок',['accounting-acceptance.test.mjs'],'.*'],
   ['Формы и содержимое выгрузок из учёта',['reporting-browser.test.mjs'],'.*'],
   ['Подтверждённые операции и отчётность',['working-fee-browser.test.mjs'],'mixed journal entries'],
   ['Карточки Word, журнал до 10 000 строк, повторный вход и выгрузка',['work-file-browser.test.mjs'],accountingOnly||reportingOnly?'Word → Excel preview':'.*'],
   ['Границы Word и Excel, форматы и поля',['work-file-stress.test.mjs'],'.*'],
   ['Monte Carlo, 3-way и 4-way',['../core/stress-journal.test.mjs'],'.*'],
   ['Модель переходов кабинета, 1296 последовательностей',['work-transition.test.mjs'],'.*'],
   ['Балансы отчётности и версии подтверждений',['reporting-core.test.mjs','verified-export-secondary.test.mjs','../server/pp1990-working-evidence.test.mjs'],'.*'],
   ['Серверная матрица 120 профилей',['final-core.test.mjs'],'.*'],
   ['Импортёр вне ЕАЭС и выгрузка',['working-fee-browser.test.mjs'],'Non-EAEU importer']
  ].filter(([,files])=>!(accountingOnly||reportingOnly)||!files.some(file=>['work-file-stress.test.mjs',
   'work-transition.test.mjs','final-core.test.mjs','../core/stress-journal.test.mjs'].includes(file)))){
   const outcome=await processRun(process.execPath,['--test','--test-name-pattern='+pattern,...files],{cwd,extra:{
    MIRLEX_STAGING_TEST_URL:isolated,MIRLEX_LAYOUT_WIDTHS:'1200,960,640,480,320',
    MIRLEX_SCREENSHOTS:images,MIRLEX_BROWSER_ENGINES:'chromium',MIRLEX_STAGING_DATABASE_URL:dsn,MIRLEX_STAGING_SCHEMA:'cabinet2_staging',PGOPTIONS:'-c search_path=cabinet2_staging'
   }}).done;
   // Node's test runner exits 0 even when --test-name-pattern matches no tests.
   // Require evidence of at least one executed, passing test before recording PASS.
   const tests=Number(outcome.output.match(/^(?:# tests|ℹ tests) (\d+)\s*$/m)?.[1]??0);
   const passed=Number(outcome.output.match(/^(?:# pass|ℹ pass) (\d+)\s*$/m)?.[1]??0);
   const failed=Number(outcome.output.match(/^(?:# fail|ℹ fail) (\d+)\s*$/m)?.[1]??0);
   const status=outcome.code||failed||!tests||!passed?'FAIL':'PASS';
   report.blocks.push({name,status,reason:outcome.output+
    (status==='FAIL'&&!outcome.code&&!failed?'\nAcceptance requires at least one executed passing test; empty or fully skipped selection is not PASS.':'')});
  }
  if(!accountingOnly&&!reportingOnly){
   const load=await processRun('bash',['run-stress-local.sh'],{cwd}).done;
   report.blocks.push({name:'Нагрузка, конкурентные записи и восстановление PostgreSQL',
    status:load.code?'FAIL':'PASS',reason:load.output});
   const operational=await processRun('bash',['run-stress-local.sh','--operational'],{cwd}).done;
   report.blocks.push({name:'Авторизация, изоляция и длительная эксплуатация',
    status:operational.code?'FAIL':'PASS',reason:operational.output});
  }
  report.screenshots=(await readdir(images).catch(()=>[])).filter(name=>/^[\w-]+\.png$/.test(name));
  if(await git('rev-parse','HEAD')!==sha)throw Error('Установленная версия изменилась в ходе проверки.');
 }catch(error){report.blocks.push({name:'Испытательный контур',status:'BLOCKED',reason:error.message});}
 finally{
  if(backend){backend.stop();await backend.done;}
  const old=artifacts;
  artifacts=scratch;
  if(old)await rm(old,{recursive:true,force:true}).catch(()=>{});
  report.status=report.blocks.some(block=>block.status==='FAIL')?'FAIL':
   report.blocks.some(block=>block.status==='BLOCKED')?'BLOCKED':'PASS';
  running=false;
 }
}

const page=`<!doctype html><html lang="ru"><meta charset="utf-8"><title>Приёмка кабинета № 2</title>
<h1>Приёмка кабинета № 2</h1><button id="run">Запустить проверку</button>
<p id="status" role="status"></p><div id="blocks"></div><div id="screenshots"></div>
<script nonce="${csrf}">
const run=document.getElementById('run');
async function refresh(){
 const report=await (await fetch('/report')).json();
 if(!report)return;
 run.disabled=report.status==='RUNNING';
 document.getElementById('status').textContent=report.status+' · '+(report.sha||'');
 document.getElementById('blocks').replaceChildren(...report.blocks.map(block=>{
  const details=document.createElement('details'), summary=document.createElement('summary'), reason=document.createElement('pre');
  summary.textContent=block.status+' — '+block.name;
  reason.textContent=block.reason;
  details.append(summary,reason);
  return details;
 }));
 document.getElementById('screenshots').replaceChildren(...report.screenshots.map(name=>{
  const link=document.createElement('a');
  link.href='/screenshots/'+name;
  link.textContent=name+' ';
  return link;
 }));
}
run.onclick=async()=>{
 run.disabled=true;
 try{await fetch('/run',{method:'POST',headers:{'X-Acceptance-Request':'${csrf}'}});}
 finally{await refresh();}
};
setInterval(()=>refresh().catch(()=>{}),1500);
refresh().catch(()=>{});
</script></html>`;

const server=http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'nonce-${csrf}'; connect-src 'self'; frame-ancestors 'none'`);
 const send=(status,body,type='text/plain; charset=utf-8')=>{
  res.writeHead(status,{'Content-Type':type});
  res.end(body);
 };
 if(!origins.has('http://'+req.headers.host))return send(403,'Forbidden');
 const received=Buffer.from(req.headers.authorization??'');
 if(received.length!==credential.length||!timingSafeEqual(received,credential)){
  res.setHeader('WWW-Authenticate','Basic realm="MIRLEX acceptance"');
  return send(401,'Authorization required');
 }
 if(req.method==='GET'&&req.url==='/')return send(200,page,'text/html; charset=utf-8');
 if(req.method==='GET'&&req.url==='/report')return send(200,JSON.stringify(report),'application/json');
 if(req.method==='POST'&&req.url==='/run'){
  if(req.headers.origin!=='http://'+req.headers.host||req.headers['x-acceptance-request']!==csrf)
   return send(403,'Forbidden');
  if(running)return send(409,'Already running');
  activeRun=run();
  return send(202,'Accepted');
 }
 const screenshot=req.url.match(/^\/screenshots\/([\w-]+\.png)$/)?.[1];
 if(req.method==='GET'&&artifacts&&report?.screenshots.includes(screenshot)){
  try{return send(200,await readFile(join(artifacts,'images',screenshot)),'image/png');}catch{}
 }
 return send(404,'Not found');
}).listen(port,'127.0.0.1',()=>console.log('MIRLEX acceptance listening on 127.0.0.1:'+port));

for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{
 server.close();
 await activeRun;
 if(artifacts)await rm(artifacts,{recursive:true,force:true}).catch(()=>{});
});
