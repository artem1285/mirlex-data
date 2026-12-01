import http from 'node:http';
import {parseArgs} from 'node:util';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {createReportDatabase} from '../server/report-database.mjs';
import {savePreparedReport,exportSavedReport} from '../server/report-workflow.mjs';
import {availableForms,scenarioContext,scenarios,year} from './scenario.mjs';

const require=createRequire(import.meta.url);
const {Pool}=require(process.env.MIRLEX_PG_PACKAGE||'pg');
if(!process.env.MIRLEX_STAGING_DATABASE_URL)throw Error('MIRLEX_STAGING_DATABASE_URL is required');
const pool=new Pool({connectionString:process.env.MIRLEX_STAGING_DATABASE_URL,max:5});
if((await pool.query('select current_database() as name')).rows[0].name!=='mirlex_cabinet2_test')throw Error('TEST_DATABASE_REQUIRED');
await pool.query(await readFile(new URL('../server/report-revisions.sql',import.meta.url),'utf8'));
await pool.query(`create table if not exists mirlex2_demo_scenario (
 organization_id text primary key, name text not null, gross_kg text not null,
 version int not null default 1, visited boolean not null default false
)`);
const assets=new Map(await Promise.all([
 ['/','index.html','text/html'],['/app.mjs','app.mjs','text/javascript'],['/style.css','style.css','text/css']
].map(async ([path,file,mime])=>[path,{mime,bytes:await readFile(new URL(file,import.meta.url))}])));
const sessionId=/^[a-f0-9-]{36}$/;
const reply=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
const blocked=(reason,status=400)=>Object.assign(Error(reason),{status});
async function body(req){
 let raw='';
 for await(const part of req){raw+=part;if(raw.length>4096)throw blocked('INPUT_TOO_LARGE',413);}
 try{return JSON.parse(raw);}catch{throw blocked('INVALID_INPUT');}
}

const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'");
 try{
  const url=new URL(req.url,'http://staging.local');
  const asset=assets.get(url.pathname);
  let browser=req.headers.cookie?.match(/(?:^|;\s*)mirlex_demo=([^;]+)/)?.[1];
  if(asset&&req.method==='GET'){
   if(url.pathname==='/'&&!sessionId.test(browser||'')){
    browser=randomUUID();res.setHeader('Set-Cookie','mirlex_demo='+browser+'; Path=/; HttpOnly; SameSite=Lax');
   }
   res.writeHead(200,{'Content-Type':asset.mime+'; charset=utf-8','Cache-Control':'no-store'});
   return res.end(asset.bytes);
  }
  if(!sessionId.test(browser||''))throw blocked('DEMO_SESSION_REQUIRED',401);
  if(req.method!=='GET'&&req.headers['sec-fetch-site']==='cross-site')throw blocked('FORBIDDEN',403);
  const kind=url.searchParams.get('scenario')||'producer';
  if(!Object.hasOwn(scenarios,kind))throw blocked('UNKNOWN_SCENARIO',404);
  const organizationId=browser+':'+kind;
  const session={authenticated:true,subjectId:browser};
  const authorize=async scope=>scope.subjectId===browser&&scope.organizationId===organizationId&&scope.year===year;
  const database=createReportDatabase({pool,authorize:(_client,scope)=>authorize(scope),
   verifySourceOwnership:async(_client,{scope,sourceIds})=>await authorize(scope)&&
    sourceIds.every(id=>['doc1','act-1','contract-1'].includes(id))});
  const example=scenarios[kind];
  await pool.query('insert into mirlex2_demo_scenario(organization_id,name,gross_kg) values($1,$2,$3) on conflict do nothing',[organizationId,example.name,example.grossKg]);
  if(url.pathname==='/api/state'&&req.method==='PUT'){
   const edit=await body(req);
   if(!edit||typeof edit.name!=='string'||!edit.name.trim()||edit.name.length>150||
      typeof edit.grossKg!=='string'||!/^\d{1,8}$/.test(edit.grossKg)||BigInt(edit.grossKg)===0n||
      !Number.isSafeInteger(edit.version))throw blocked('INVALID_INPUT');
   const result=await pool.query('update mirlex2_demo_scenario set name=$2,gross_kg=$3,version=version+1,visited=true where organization_id=$1 and version=$4',
    [organizationId,edit.name.trim(),edit.grossKg,edit.version]);
   if(result.rowCount!==1)throw blocked('STATE_CONFLICT',409);
  }
  const {rows:[state]}=await pool.query('select name,gross_kg as "grossKg",version,visited from mirlex2_demo_scenario where organization_id=$1',[organizationId]);
  if(url.pathname==='/api/state'&&['GET','PUT'].includes(req.method)){
   const {profile,record,calculation}=scenarioContext(organizationId,kind,state);
   const {rows:history}=await pool.query('select report_id,version,created_at from mirlex2_report_revision where organization_id=$1 and report_year=$2 order by created_at desc,version desc',[organizationId,year]);
   return reply(res,200,{state,profile,record,calculation,history,year});
  }
  const formId=url.searchParams.get('form');
  if(url.pathname==='/api/report'&&Object.hasOwn(availableForms,formId)){
   const reportRequest={organizationId,year,formId,reportId:formId,sourceIds:availableForms[formId]};
   if(req.method==='POST'){
    const {reports}=scenarioContext(organizationId,kind,state);
    const saved=await savePreparedReport({session,request:reportRequest,authorize,database,
     loadReportContext:async scope=>({...scope,authenticated:true,serverEvidenceVerified:true,input:reports[formId]})});
    return reply(res,saved.status==='STAGING_SAVED_REPORT'?201:422,saved);
   }
   if(req.method==='GET'){
    const version=Number(url.searchParams.get('version'));
    const output=await exportSavedReport({session,request:{...reportRequest,version,format:url.searchParams.get('format')},
     authorize,readSavedRevision:database.readSavedRevision});
    if(output.status!=='STAGING_EXPORT_PACKAGE')return reply(res,422,output);
    res.writeHead(200,{'Content-Type':output.mime,'Cache-Control':'no-store',
     'Content-Disposition':'attachment; filename="'+output.fileName+'"'});
    return res.end(Buffer.from(output.content,output.encoding));
   }
  }
  throw blocked('NOT_FOUND',404);
 }catch(error){reply(res,error.status??500,{reason:error.status?error.message:'STAGING_SERVER_ERROR'});if(!error.status)console.error(error.message);}
});
const {values}=parseArgs({options:{port:{type:'string'},host:{type:'string'},strictPort:{type:'boolean'}}});
if(values.host&&values.host!=='127.0.0.1')throw Error('LOCAL_STAGING_HOST_REQUIRED');
const port=Number(values.port||process.env.MIRLEX_STAGING_PORT||process.env.PORT||3000);
server.listen(port,'127.0.0.1',()=>console.log('MIRLEX staging at http://127.0.0.1:'+port));
