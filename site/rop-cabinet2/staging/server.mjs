import {httpsStagingUrl} from './t123.mjs';
import http from 'node:http';
import {parseArgs} from 'node:util';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {demoAct,loadDemoActEvidence} from './act-example.mjs';
import {ACT762_TSV_HEADER} from '../core/act762-intake.mjs';
import {previewStoredAct762,saveConfirmedAct762} from '../server/act762-workflow.mjs';
import {storeActOriginal,readActOriginal} from '../server/act-original-storage.mjs';
import {createReportDatabase} from '../server/report-database.mjs';
import {savePreparedReport,exportSavedReport} from '../server/report-workflow.mjs';
import {print1990Or750Form,supports1990Or750Form} from '../core/pp1990-750-forms.mjs';
import {reviewedWorkingDocuments,isReviewedWorkingForm} from '../server/pp1990-working-documents.mjs';
import {loadWorkingEvidence} from '../server/pp1990-working-evidence.mjs';
import {loadWorkingPayments} from '../server/pp1990-working-payments.mjs';
import {activities,flags,findProductionGoods,normalizeOperation,operationYear,validateSelections,workContext,workingPeriod} from './work-account.mjs';
import {availableForms,scenarioContext,scenarios,year as defaultYear} from './scenario.mjs';

const require=createRequire(import.meta.url);
const {Pool}=require(process.env.MIRLEX_PG_PACKAGE||'pg');
if(!process.env.MIRLEX_STAGING_DATABASE_URL)throw Error('MIRLEX_STAGING_DATABASE_URL is required');
const pool=new Pool({connectionString:process.env.MIRLEX_STAGING_DATABASE_URL,max:5});
if((await pool.query('select current_database() as name')).rows[0].name!=='mirlex_cabinet2_test')throw Error('TEST_DATABASE_REQUIRED');
await pool.query(await readFile(new URL('../server/report-revisions.sql',import.meta.url),'utf8'));
await pool.query(await readFile(new URL('../server/act-originals.sql',import.meta.url),'utf8'));
await pool.query(await readFile(new URL('../server/pp1990-750-accounting.sql',import.meta.url),'utf8'));
await pool.query(`create table if not exists mirlex2_demo_scenario (
 organization_id text primary key, name text not null, gross_kg text not null,
 version int not null default 1, visited boolean not null default false
)`);
await pool.query("alter table mirlex2_demo_scenario add column if not exists profile_details jsonb not null default '{}'::jsonb");
await pool.query("alter table mirlex2_demo_scenario add column if not exists operations jsonb not null default '[]'::jsonb");
await pool.query(`create table if not exists mirlex2_operation_history (
 organization_id text not null, operation_id uuid not null, version integer not null,
 snapshot jsonb not null, created_at timestamptz not null default now(),
 primary key (organization_id,operation_id,version)
)`);
const assets=new Map(await Promise.all([
 ['/','index.html','text/html'],['/app.mjs','app.mjs','text/javascript'],['/guide.mjs','guide.mjs','text/javascript'],['/style.css','style.css','text/css']
].map(async ([path,file,mime])=>[path,{mime,bytes:await readFile(new URL(file,import.meta.url))}])));
const profileFields={
 inn:/^(?:[0-9]{10}|[0-9]{12})$/,kpp:/^(?:[0-9]{9})?$/,ogrn:/^(?:[0-9]{13}|[0-9]{15})$/,
 legalForm:/^.{1,60}$/u,registrationDocument:/^.{1,150}$/u,okved:/^[0-9.]{2,12}$/,
 okato:/^[0-9]{8,11}$/,oktmo:/^(?:[0-9]{8}|[0-9]{11})$/,phone:/^[+0-9 ()-]{5,30}$/,preparerPosition:/^.{1,150}$/u,
 address:/^.{1,250}$/u,preparerName:/^.{1,150}$/u
};
const sessionId=/^[a-f0-9-]{36}$/;
const reply=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
const blocked=(reason,status=400)=>Object.assign(Error(reason),{status});
async function body(req,limit=4096){
 let raw='';
 for await(const part of req){raw+=part;if(raw.length>limit)throw blocked('INPUT_TOO_LARGE',413);}
 try{return JSON.parse(raw);}catch{throw blocked('INVALID_INPUT');}
}

function sendReport(res,output,{preview=false}={}){
 if(output.status!=='STAGING_EXPORT_PACKAGE')return reply(res,422,output);
 if(preview)res.setHeader('Content-Security-Policy',"sandbox; default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");
 res.writeHead(200,{'Content-Type':output.mime,'Cache-Control':'no-store',
  'Content-Disposition':(preview?'inline':'attachment')+'; filename="'+output.fileName+'"'});
 return res.end(Buffer.from(output.content,output.encoding));
}

const publicUrl=process.env.MIRLEX_STAGING_PUBLIC_URL;
const tildaUrl=process.env.MIRLEX_TILDA_ORIGIN;
if(Boolean(publicUrl)!==Boolean(tildaUrl))throw Error('PUBLIC_STAGING_AND_TILDA_URLS_REQUIRED_TOGETHER');
if(publicUrl)httpsStagingUrl(publicUrl);
const frameAncestors=tildaUrl?httpsStagingUrl(tildaUrl,{originOnly:true}).origin:"'none'";
const cookieProtection=publicUrl?'Secure; SameSite=None; Partitioned':'SameSite=Lax';
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors "+frameAncestors);
 try{
  const url=new URL(req.url,'http://staging.local');
  const asset=assets.get(url.pathname);
  let browser=req.headers.cookie?.match(/(?:^|;\s*)mirlex_demo=([^;]+)/)?.[1];
  if(asset&&req.method==='GET'){
   if(url.pathname==='/'&&!sessionId.test(browser||'')){
    browser=randomUUID();res.setHeader('Set-Cookie','mirlex_demo='+browser+'; Path=/; HttpOnly; '+cookieProtection);
   }
   res.writeHead(200,{'Content-Type':asset.mime+'; charset=utf-8','Cache-Control':'no-store'});
   return res.end(asset.bytes);
  }
  if(!sessionId.test(browser||''))throw blocked('DEMO_SESSION_REQUIRED',401);
  if(req.method!=='GET'&&req.headers['sec-fetch-site']==='cross-site')throw blocked('FORBIDDEN',403);
  const kind=url.searchParams.get('scenario')||'work';
  const working=kind==='work';
  const selectedYear=url.searchParams.get('year');
  const year=working&&selectedYear!==null?Number(selectedYear):defaultYear;
  if(![2026,2027].includes(year))throw blocked('REPORT_YEAR_UNSUPPORTED',422);
  if(!working&&!Object.hasOwn(scenarios,kind))throw blocked('UNKNOWN_SCENARIO',404);
  if(working&&url.pathname==='/api/catalog'&&req.method==='GET')
   return reply(res,200,{items:findProductionGoods(url.searchParams.get('q')??'')});
  const organizationId=browser+':'+kind;
  const session={authenticated:true,subjectId:browser};
  const authorize=async scope=>scope.subjectId===browser&&scope.organizationId===organizationId&&scope.year===year;
  const database=createReportDatabase({pool,authorize:(_client,scope)=>authorize(scope),
   verifySourceOwnership:async(client,{scope,sourceIds})=>{
    if(!await authorize(scope))return false;
    if(working){
     const result=await client.query(`select count(distinct source_id)::int as count from (
      select operation->>'id' as source_id from mirlex2_demo_scenario, jsonb_array_elements(operations) as operation
       where organization_id=$1 and operation->>'id'=any($2::text[])
      union
      select source_id from mirlex2_pp1990_750_source where organization_id=$1 and report_year=$3
       and source_id=any($2::text[]) and verified is true
      ) as sources`,[organizationId,sourceIds,year]);
     return result.rows[0].count===sourceIds.length;
    }
    for(const id of sourceIds){
     if(['doc1','act-1','contract-1'].includes(id))continue;
     if(!sessionId.test(id))return false;
     const original=await client.query('select 1 from mirlex2_act_original where organization_id=$1 and report_year=$2 and document_id=$3',
      [organizationId,year,id]);
     if(!original.rowCount)return false;
    }
    return true;
   }});
  const example=working?{name:'',grossKg:'0'}:scenarios[kind];
  await pool.query('insert into mirlex2_demo_scenario(organization_id,name,gross_kg) values($1,$2,$3) on conflict do nothing',[organizationId,example.name,example.grossKg]);
  const loadState=async()=> (await pool.query('select operations,profile_details as "profileDetails",name,gross_kg as "grossKg",version,visited from mirlex2_demo_scenario where organization_id=$1',[organizationId])).rows[0];
  let state=await loadState();
  const documentAuth=(_client,scope)=>authorize(scope);
  if(working&&url.pathname==='/api/document'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   if(req.method==='POST'){
    const data=await body(req,3*1024*1024);
    if(typeof data?.file!=='string'||!data.file.length||data.file.length>4*Math.ceil(2*1024*1024/3)||
       !/^[A-Za-z0-9+/]+={0,2}$/.test(data.file))throw blocked('INVALID_INPUT');
    const bytes=Buffer.from(data.file,'base64');
    if(bytes.length>2*1024*1024)throw blocked('INPUT_TOO_LARGE',413);
    const result=await storeActOriginal({pool,session,authorize:documentAuth,bytes,
     request:{organizationId,year,fileName:data.fileName,mimeType:data.mimeType}});
    return reply(res,result.status==='BLOCKED'?422:201,result);
   }
   if(req.method==='GET'){
    const result=await readActOriginal({pool,session,authorize:documentAuth,
     request:{organizationId,year,documentId:url.searchParams.get('id'),version:Number(url.searchParams.get('version'))}});
    if(result.status!=='STAGING_ORIGINAL_READ')throw blocked(result.reason,404);
    const {fileName,mimeType}=result.original;
    const inline=url.searchParams.get('preview')==='1'&&['image/png','image/jpeg'].includes(mimeType);
    const encoded=encodeURIComponent(fileName).replace(/['()*]/g,char=>'%'+char.charCodeAt(0).toString(16));
    res.writeHead(200,{'Content-Type':mimeType,'Cache-Control':'no-store',
     'Content-Disposition':(inline?'inline':'attachment')+"; filename*=UTF-8''"+encoded});
    return res.end(result.bytes);
   }
  }
  if(working&&url.pathname==='/api/operation-history'&&req.method==='GET'){
   const id=url.searchParams.get('id');
   if(!state.operations.some(item=>item.id===id&&operationYear(item)===year))throw blocked('OPERATION_NOT_FOUND',404);
   const {rows}=await pool.query('select version,snapshot,created_at from mirlex2_operation_history where organization_id=$1 and operation_id=$2 order by version desc',[organizationId,id]);
   return reply(res,200,{history:rows});
  }
  if(working&&url.pathname==='/api/operation'&&req.method==='PUT'){
   const edit=await body(req);
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   if(edit?.version!==state.version)throw blocked('STATE_CONFLICT',409);
   const existing=state.operations.find(item=>item.id===edit.id&&operationYear(item)===year);
   if(edit.id!=null&&!existing)throw blocked('OPERATION_NOT_FOUND',404);
   if(existing?.archived)throw blocked('OPERATION_ARCHIVED',422);
   if(edit.archive===true&&!existing)throw blocked('OPERATION_NOT_FOUND',404);
   const op=edit.archive===true?{...existing,archived:true}:normalizeOperation(edit,workContext(organizationId,state,[],{},year).profile,year);
   if(!op)throw blocked('INVALID_OPERATION',422);
   const id=existing?.id??randomUUID();
   if(edit.archive!==true&&edit.documentId){
    const doc=await readActOriginal({pool,session,authorize:documentAuth,
     request:{organizationId,year,documentId:edit.documentId,version:1}});
    if(doc.status!=='STAGING_ORIGINAL_READ')throw blocked('DOCUMENT_NOT_FOUND',404);
    op.documentId=doc.original.documentId;
   }
   const snapshot={...op,id};
   const operations=existing?state.operations.map(item=>item.id===id?snapshot:item):[...state.operations,snapshot];
   if(operations.length>1000)throw blocked('OPERATIONS_LIMIT',422);
   const result=await pool.query(`with updated as (
    update mirlex2_demo_scenario set operations=$2::jsonb,version=version+1 where organization_id=$1 and version=$3 returning version
   ) insert into mirlex2_operation_history(organization_id,operation_id,version,snapshot)
     select $1,$4,version,$5::jsonb from updated`,
    [organizationId,JSON.stringify(operations),edit.version,id,JSON.stringify(snapshot)]);
   if(result.rowCount!==1)throw blocked('STATE_CONFLICT',409);
   state=await loadState();
  }
  if(url.pathname==='/api/state'&&req.method==='PUT'){
   const edit=await body(req);
   if(!edit||typeof edit.name!=='string'||!edit.name.trim()||edit.name.length>150||
      typeof edit.grossKg!=='string'||!/^\d{1,8}$/.test(edit.grossKg)||(!working&&BigInt(edit.grossKg)===0n)||
      !Number.isSafeInteger(edit.version))throw blocked('INVALID_INPUT');
   if(kind==='experiment'&&BigInt(edit.grossKg)%10n!==0n)throw blocked('EXPERIMENT_MASS_PRECISION');
   const details=edit.profileDetails;
   if(details!==undefined&&(!details||typeof details!=='object'||Array.isArray(details)||
      Object.keys(details).some(key=>{
       if(working&&key==='activities')return !validateSelections(details[key],activities);
       if(working&&key==='flags')return !validateSelections(details[key],flags);
       return !Object.hasOwn(profileFields,key)||typeof details[key]!=='string'||
        (!profileFields[key].test(details[key].trim())&&!(working&&details[key].trim()===''&&
         ['legalForm','registrationDocument','okved','okato','oktmo','phone','preparerPosition'].includes(key)));
      })))throw blocked('INVALID_PROFILE');
   if(working&&!details?.activities?.length)throw blocked('ACTIVITY_REQUIRED',422);
   if(working&&state.operations.some(item=>!item.archived&&(activities.includes(item.type)&&!details.activities.includes(item.type)||
      flags.includes(item.type)&&!details.flags?.includes(item.type))))throw blocked('ACTIVITY_IN_USE',422);
   const result=await pool.query('update mirlex2_demo_scenario set name=$2,gross_kg=$3,version=version+1,visited=true,profile_details=profile_details || $5::jsonb where organization_id=$1 and version=$4',
    [organizationId,edit.name.trim(),working?'0':edit.grossKg,edit.version,
     JSON.stringify(Object.fromEntries(Object.entries(details??{}).map(([key,value])=>[key,typeof value==='string'?value.trim():value]))) ]);
   if(result.rowCount!==1)throw blocked('STATE_CONFLICT',409);
   state=await loadState();
  }
  const reviewed=working&&reviewedWorkingDocuments({pool,database,authorize:(_client,scope)=>authorize(scope),
   organizationId,year,session,operations:workingPeriod(state,year)});
  const context=async()=>{
   if(!working)return scenarioContext(organizationId,kind,state);
   const scope={pool,organizationId,year,operations:workingPeriod(state,year)};
   const [payments,evidence]=await Promise.all([loadWorkingPayments(scope),loadWorkingEvidence(scope)]);
   return workContext(organizationId,state,payments,evidence,year);
  };
  if((url.pathname==='/api/state'&&['GET','PUT'].includes(req.method))||(working&&url.pathname==='/api/operation'&&req.method==='PUT')){
   const {profile,record,records,calculation,reports,totals,releaseQuotes,releaseChoices}=await context();
   const {rows:history}=await pool.query('select report_id,version,created_at from mirlex2_report_revision where organization_id=$1 and report_year=$2 order by created_at desc,version desc',[organizationId,year]);
   const documents=working?(await pool.query(`select document_id as id,file_name as name,mime_type as mime,version,sha256
    from mirlex2_act_original where organization_id=$1 and report_year=$2 order by created_at desc`,[organizationId,year])).rows:[];
   const approved=reviewed?await reviewed.available(releaseQuotes):{sources:{},choices:{}};
   return reply(res,200,{state:working?{...state,operations:workingPeriod(state,year)}:state,profile,record,records,calculation,totals,history,year,documents,releaseChoices:releaseChoices??[],reviewedChoices:Object.fromEntries(Object.entries(approved.choices).map(([form,choices])=>[form,choices.map(({id,date,reference})=>({id,date,reference}))])),forms:[...new Set([
    ...Object.keys(reports),...Object.keys(approved.sources),...Object.keys(approved.choices),...(releaseChoices?.length?['PP1990_APP2']:[])
   ])]});
  }
  if(working&&url.pathname==='/api/act-template'&&req.method==='GET'){
   res.writeHead(200,{'Content-Type':'text/tab-separated-values; charset=utf-8','Content-Disposition':'attachment; filename="mirlex-act762.tsv"'});
   return res.end(ACT762_TSV_HEADER+'\n');
  }
  if(url.pathname==='/api/act'&&req.method==='POST'){
   if(working){
    if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
    const data=await body(req,2*1024*1024);
    if(data?.action!=='preview')throw blocked('VERIFIED_ACT_SOURCE_REQUIRED',422);
    if(!data.act||typeof data.act!=='object'||Array.isArray(data.act)||typeof data.tableText!=='string')throw blocked('INVALID_INPUT');
    const result=await previewStoredAct762({pool,session,authorize,authorizeDocument:documentAuth,
     request:{organizationId,year,act:data.act,tableText:data.tableText,original:data.original}});
    return reply(res,result.status==='BLOCKED'?422:200,result);
   }
   const data=await body(req,3*1024*1024);
   if(!data||typeof data.actNumber!=='string'||!data.actNumber.trim()||data.actNumber.length>80)
    throw blocked('INVALID_INPUT');
   const {profile}=scenarioContext(organizationId,kind,state);
   const request={organizationId,year,act:demoAct(profile,data.actNumber.trim()),sourceIds:['act-1','contract-1']};
   const services={pool,session,authorize,authorizeDocument:(_client,scope)=>authorize(scope),database};
   let result;
   if(data.action==='preview'){
    const bytes=typeof data.file==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(data.file)?Buffer.from(data.file,'base64'):undefined;
    if(data.file!=null&&!bytes)throw blocked('INVALID_INPUT');
    result=await previewStoredAct762({...services,request:{...request,fileName:data.fileName,mimeType:data.mimeType},bytes});
   }else if(data.action==='confirm'){
    result=await saveConfirmedAct762({...services,
     request:{...request,original:data.original,confirmationDigest:data.confirmationDigest},
     loadActEvidence:scope=>loadDemoActEvidence(scope,profile)});
   }else throw blocked('INVALID_INPUT');
   return reply(res,result.status==='BLOCKED'?422:200,result);
  }
  const actId=url.searchParams.get('act');
  if(url.pathname==='/api/act'&&req.method==='GET'&&/^act762-[a-f0-9]{64}$/.test(actId)){
   return sendReport(res,await exportSavedReport({session,request:{organizationId,year,reportId:actId,
    version:Number(url.searchParams.get('version')),format:url.searchParams.get('format')},authorize,readSavedRevision:database.readSavedRevision}));
  }
  const formId=url.searchParams.get('form');
  const generatedExperimentRecycling=working&&url.pathname==='/api/report'&&formId==='PP750_APP3'&&
   req.method==='POST'?(await context()).reports.PP750_APP3:null;
  if(reviewed&&url.pathname==='/api/report'&&isReviewedWorkingForm(formId)&&!generatedExperimentRecycling){
   const shipment=['PP750_INTENT_NOTICE','SURETY_299'].includes(formId)?url.searchParams.get('release'):null;
   if(shipment!==null&&!sessionId.test(shipment))throw blocked('INVALID_RELEASE_SCOPE',422);
   const request={organizationId,year,reportId:shipment?formId+':'+shipment:formId,formId};
   if(req.method==='POST'){
    const available=await reviewed.available((await context()).releaseQuotes);
    const sourceIds=shipment?available.choices[formId]?.find(c=>c.id===shipment)?.sourceIds:available.sources[formId];
    if(!sourceIds)throw blocked('FORM_OUTSIDE_SCENARIO',422);
    const saved=await reviewed.save({...request,sourceIds});
    return reply(res,saved.status==='DOCUMENT_SAVED'?201:422,saved);
   }
   if(req.method==='GET'){
    const format=url.searchParams.get('format');
    if(!['html','preview'].includes(format))throw blocked('FORMAT_UNAVAILABLE',422);
    const version=Number(url.searchParams.get('version'));
    let output=await reviewed.download({...request,version});
    if(formId==='PP750_APP3'&&output.status==='BLOCKED'&&Number.isSafeInteger(version)&&version>0){
     const saved=await database.readSavedRevision({...request,version,subjectId:session.subjectId,permission:'rop:draft:read'});
     if(saved?.prepared?.formId===formId)output=print1990Or750Form(saved.prepared);
    }
    if(output.status!=='DOCUMENT_READY')return reply(res,422,output);
    return sendReport(res,{...output,status:'STAGING_EXPORT_PACKAGE',encoding:'utf8'},{preview:format==='preview'});
   }
  }
  if(url.pathname==='/api/report'&&(Object.hasOwn(availableForms,formId)||working&&['PP1990_APP2','PP1990_APP3'].includes(formId))){
   const release=working&&formId==='PP1990_APP2'?url.searchParams.get('release'):null;
   if(release!==null&&!sessionId.test(release))throw blocked('INVALID_RELEASE_SCOPE',422);
   const reportRequest={organizationId,year,formId,reportId:release?formId+':'+release:formId,sourceIds:availableForms[formId]};
   if(req.method==='POST'){
    const {reports,reportSources,releaseReports}=await context();
    const selected=release&&Object.hasOwn(releaseReports,release)?releaseReports[release]:null;
    const input=release?selected?.input:reports[formId];
    if(!input)throw blocked('FORM_OUTSIDE_SCENARIO',422);
    if(working)reportRequest.sourceIds=selected?.sourceIds??reportSources[formId];
    const saved=await savePreparedReport({session,request:reportRequest,authorize,database,
     loadReportContext:async scope=>({...scope,authenticated:true,serverEvidenceVerified:true,input})});
    return reply(res,saved.status==='STAGING_SAVED_REPORT'?201:422,saved);
   }
   if(req.method==='GET'){
    const version=Number(url.searchParams.get('version'));
    const format=url.searchParams.get('format');
    if(working&&supports1990Or750Form(formId)&&['html','preview'].includes(format)){
     if(!Number.isSafeInteger(version)||version<1)throw blocked('EXPORT_REQUEST_REQUIRED',422);
     const saved=await database.readSavedRevision({...reportRequest,version,subjectId:session.subjectId,permission:'rop:draft:read'});
     if(saved?.prepared?.formId!==formId)throw blocked('SAVED_REVISION_SCOPE',422);
     const output=print1990Or750Form(saved.prepared);
     if(output.status!=='DOCUMENT_READY')return reply(res,422,output);
     return sendReport(res,{...output,status:'STAGING_EXPORT_PACKAGE',encoding:'utf8'},{preview:format==='preview'});
    }
    const output=await exportSavedReport({session,request:{...reportRequest,version,format},
     authorize,readSavedRevision:database.readSavedRevision});
    return sendReport(res,output);
   }
  }
  throw blocked('NOT_FOUND',404);
 }catch(error){reply(res,error.status??500,{reason:error.status?error.message:'STAGING_SERVER_ERROR'});if(!error.status)console.error(error.message);}
});
const {values}=parseArgs({options:{port:{type:'string'},host:{type:'string'},strictPort:{type:'boolean'}}});
const host=values.host||process.env.MIRLEX_STAGING_BIND||'127.0.0.1';
if(!['127.0.0.1','0.0.0.0'].includes(host)||host==='0.0.0.0'&&!publicUrl)
 throw Error('LOCAL_STAGING_HOST_REQUIRED');
const port=Number(values.port||process.env.MIRLEX_STAGING_PORT||process.env.PORT||3000);
server.listen(port,host,()=>console.log('MIRLEX staging listening on '+host+':'+port));
