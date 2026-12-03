import {build1991DeclaredBalance,build1991DeclaredTechnical} from '../core/pp1991-report.mjs';
import {build1486UnconfirmedDrafts,PP1486_TABLES} from '../core/pp1486-report.mjs';
import {reportingSources,reportJournalSources} from '../server/reporting-sources.mjs';
import {duplicatesJournalPayment,listNomenclature,saveNomenclature} from '../server/accounting-nomenclature.mjs';
import {parseOrganizationCard} from '../server/word-import-worker.mjs';
import {importBodyLimit,importFile,journalProof,journalTemplate,prepareJournalImport,saveJournalImport,WorkbookImportError} from '../server/work-file-import.mjs';
import {createOrganizationLookup} from '../server/dadata-organization.mjs';
import {duplicatesWorkingSource} from '../core/pp1990-working-journal.mjs';
import {organizationErrors} from '../core/organization-requisites.mjs';
import {trainingFiles,trainingRegistry} from './training-files.mjs';
import {createMirlexAuth} from './mirlex-auth.mjs';
import {httpsStagingUrl} from './t123.mjs';
import http from 'node:http';
import {parseArgs} from 'node:util';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {demoAct,loadDemoActEvidence} from './act-example.mjs';
import {checkRegistryEvidence} from '../core/recycler-evidence.mjs';
import {snapshotDigest} from '../core/draft-revisions.mjs';
import {ACT762_TSV_HEADER} from '../core/act762-intake.mjs';
import {previewStoredAct762,saveConfirmedAct762} from '../server/act762-workflow.mjs';
import {storeActOriginal,readActOriginal} from '../server/act-original-storage.mjs';
import {createReportDatabase} from '../server/report-database.mjs';
import {savePreparedReport,saveExportDraft,saveDeclaredMaterialBalance,saveDeclaredTechnicalDossier,exportSavedReport} from '../server/report-workflow.mjs';
import {print1990Or750Form,supports1990Or750Form} from '../core/pp1990-750-forms.mjs';
import {reviewedWorkingDocuments,isReviewedWorkingForm} from '../server/pp1990-working-documents.mjs';
import {loadWorkingEvidence} from '../server/pp1990-working-evidence.mjs';
import {loadWorkingPayments} from '../server/pp1990-working-payments.mjs';
import {activities,flags,canLinkSupply,findImportGoods,journalOperationLimit,workingProfile,findProductionGoods,normalizeOperation,operationInputError,operationYear,validateSelections,workContext,workingPeriod} from './work-account.mjs';
import {availableForms,scenarioContext,scenarios,year as defaultYear} from './scenario.mjs';

const require=createRequire(import.meta.url);
const {Pool}=require(process.env.MIRLEX_PG_PACKAGE||'pg');
if(!process.env.MIRLEX_STAGING_DATABASE_URL)throw Error('MIRLEX_STAGING_DATABASE_URL is required');
const schema=process.env.MIRLEX_STAGING_SCHEMA;
if(schema!==undefined&&schema!=='cabinet2_staging')throw Error('INVALID_STAGING_SCHEMA');
const pool=new Pool({connectionString:process.env.MIRLEX_STAGING_DATABASE_URL,max:5,connectionTimeoutMillis:5000,
 ...(schema?{options:'-c search_path=cabinet2_staging'}:{})});
pool.on('error',()=>console.error('STAGING_DATABASE_CONNECTION_LOST'));
if(schema&&(await pool.query('select current_schema() as name')).rows[0].name!==schema)
 throw Error('STAGING_SCHEMA_REQUIRED');
if((await pool.query('select current_database() as name')).rows[0].name!=='mirlex_cabinet2_test')throw Error('TEST_DATABASE_REQUIRED');
await pool.query(await readFile(new URL('../server/report-revisions.sql',import.meta.url),'utf8'));
await pool.query(await readFile(new URL('../server/act-originals.sql',import.meta.url),'utf8'));
await pool.query(await readFile(new URL('./work-schema.sql',import.meta.url),'utf8'));
await pool.query(await readFile(new URL('./accounting-nomenclature.sql',import.meta.url),'utf8'));
await pool.query(await readFile(new URL('../server/pp1990-750-accounting.sql',import.meta.url),'utf8'));
const registryPath=process.env.MIRLEX_CABINET2_REGISTRY_FILE;
async function matchStoredRegistry(act,training){
 if(!training&&!registryPath)return {status:'REVIEW_REQUIRED',reason:'REGISTRY_SOURCE_REQUIRED'};
 try{
  const {kind,asOf,records}=training?trainingRegistry:JSON.parse(await readFile(registryPath,'utf8'));
  if(!['synthetic','official'].includes(kind)||!Array.isArray(records))
   return {status:'REVIEW_REQUIRED',reason:'REGISTRY_SOURCE_INVALID'};
  if(!training&&kind==='synthetic')return {status:'REVIEW_REQUIRED',reason:'OFFICIAL_EVIDENCE_REQUIRED'};
  const matches=records.filter(record=>record.inn===act.executorInn&&record.registryNumber===act.registryNumber);
  if(matches.length!==1)return {status:'REVIEW_REQUIRED',reason:'REGISTRY_RECORD_REQUIRED',kind};
  return {...checkRegistryEvidence({act,record:matches[0],
   asOf:kind==='synthetic'?asOf:new Date().toISOString().slice(0,10)}),kind};
 }catch{return {status:'REVIEW_REQUIRED',reason:'REGISTRY_SOURCE_UNAVAILABLE'};}
}
const assets=new Map(await Promise.all([
 ['/','index.html','text/html'],['/app.mjs','app.mjs','text/javascript'],['/guide.mjs','guide.mjs','text/javascript'],['/organization-requisites.mjs','../core/organization-requisites.mjs','text/javascript'],['/style.css','style.css','text/css']
].map(async ([path,file,mime])=>[path,{mime,bytes:await readFile(new URL(file,import.meta.url))}])));
const organizationLookup=createOrganizationLookup(process.env.DADATA_API_KEY,fetch,code=>console.warn('DaData: '+code));
const profileFields={
 inn:/^(?:[0-9]{10}|[0-9]{12})$/,kpp:/^(?:[0-9]{9})?$/,ogrn:/^(?:[0-9]{13}|[0-9]{15})$/,
 legalForm:/^.{1,60}$/u,registrationDocument:/^.{1,150}$/u,okved:/^[0-9.]{2,12}$/,
 okpo:/^(?:[0-9]{8}|[0-9]{10})$/,okato:/^[0-9]{8,11}$/,oktmo:/^(?:[0-9]{8}|[0-9]{11})$/,phone:/^[+0-9 ()-]{5,30}$/,preparerPosition:/^.{1,150}$/u,
 address:/^.{1,250}$/u,preparerName:/^.{1,150}$/u
};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const dateValue=value=>{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const date=new Date(value);
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
};
function contractSnapshot(input){
 const text=(key,maximum)=>typeof input?.[key]==='string'&&input[key].trim().length>0&&input[key].trim().length<=maximum&&
  !/[\p{Cc}\p{Cs}\u2028\u2029]/u.test(input[key]);
 if(!text('number',80)||!text('partyName',150)||!text('partyInn',12)||
    !/^(?:\d{10}|\d{12})$/.test(input.partyInn.trim())||!dateValue(input.date)||
    !dateValue(input.start)||!dateValue(input.end)||input.start>input.end)return null;
 return {number:input.number.trim(),partyName:input.partyName.trim(),partyInn:input.partyInn.trim(),
  date:input.date,start:input.start,end:input.end};
}
const sessionId=/^[a-f0-9-]{36}$/;
const reply=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
const blocked=(reason,status=400)=>Object.assign(Error(reason),{status});
async function body(req,limit=4096){
 const chunks=[];
 let size=0;
 for await(const part of req.iterator({destroyOnReturn:false})){
  size+=part.length;
  if(size>limit)throw blocked('INPUT_TOO_LARGE',413);
  chunks.push(part);
 }
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,size)));}
 catch{throw blocked('INVALID_INPUT');}
}

function databaseUnavailable(error){
 return /^(08|57P0[123])/.test(error.code??'')||
  ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','EPIPE'].includes(error.code)||
  ['Connection terminated unexpectedly','Connection terminated due to connection timeout',
   'timeout exceeded when trying to connect'].includes(error.message);
}

function sendReport(res,output,{preview=false}={}){
 if(output.status!=='STAGING_EXPORT_PACKAGE')return reply(res,422,output);
 const inline=preview&&output.mime==='text/html;charset=utf-8';
 if(inline)res.setHeader('Content-Security-Policy',"sandbox; default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");
 res.writeHead(200,{'Content-Type':output.mime,'Cache-Control':'no-store',
  'Content-Disposition':(inline?'inline':'attachment')+'; filename="'+output.fileName+'"'});
 return res.end(Buffer.from(output.content,output.encoding));
}

const publicUrl=process.env.MIRLEX_STAGING_PUBLIC_URL;
const tildaUrl=process.env.MIRLEX_TILDA_ORIGIN;
if(Boolean(publicUrl)!==Boolean(tildaUrl))throw Error('PUBLIC_STAGING_AND_TILDA_URLS_REQUIRED_TOGETHER');
if(publicUrl)httpsStagingUrl(publicUrl);
const frameAncestors=tildaUrl?httpsStagingUrl(tildaUrl,{originOnly:true}).origin:"'none'";
const cookieProtection=publicUrl?'Secure; SameSite=None; Partitioned':'SameSite=Lax';
const authOrigin=process.env.MIRLEX_CABINET2_AUTH_ORIGIN;
const authOrganizations=process.env.MIRLEX_CABINET2_AUTH_ORGANIZATIONS;
if(Boolean(authOrigin)!==Boolean(authOrganizations))throw Error('MIRLEX_AUTH_CONFIGURATION_REQUIRED');
const mirlexAuth=authOrigin?createMirlexAuth(authOrigin,authOrganizations.split(',').map(id=>id.trim())):null;
const authenticatedOnly=process.env.MIRLEX_CABINET2_MODE==='authenticated';
if(process.env.MIRLEX_CABINET2_MODE&&!['staging','authenticated'].includes(process.env.MIRLEX_CABINET2_MODE))
 throw Error('CABINET2_MODE_INVALID');
if(authenticatedOnly&&!mirlexAuth)throw Error('MIRLEX_AUTH_CONFIGURATION_REQUIRED');
const authCookie=authenticatedOnly&&publicUrl?'__Host-mirlex2_session':'mirlex2_session';
const server=http.createServer({requestTimeout:30000,headersTimeout:10000},async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors "+frameAncestors);
 try{
  const url=new URL(req.url,'http://staging.local');
  if(url.pathname==='/healthz'&&req.method==='GET'){
   await pool.query('select 1 from mirlex2_demo_scenario limit 1');
   return reply(res,200,{status:'ok'});
  }
  const asset=assets.get(url.pathname);
  let browser=req.headers.cookie?.match(/(?:^|;\s*)mirlex_demo=([^;]+)/)?.[1];
  if(asset&&req.method==='GET'){
   if(!authenticatedOnly&&url.pathname==='/'&&!sessionId.test(browser||'')){
    browser=randomUUID();res.setHeader('Set-Cookie','mirlex_demo='+browser+'; Path=/; HttpOnly; '+cookieProtection);
   }
   res.writeHead(200,{'Content-Type':asset.mime+'; charset=utf-8','Cache-Control':'no-store'});
   return res.end(authenticatedOnly&&url.pathname==='/'?String(asset.bytes).replace(
    '<main id="mirlex-cabinet2">','<main id="mirlex-cabinet2" data-authenticated-only="true">'):asset.bytes);
  }
  if(!authenticatedOnly&&!sessionId.test(browser||''))throw blocked('DEMO_SESSION_REQUIRED',401);
  if(req.method!=='GET'){
   const allowedOrigin=publicUrl?new URL(publicUrl).origin:'http://'+req.headers.host;
   const origin=req.headers.origin;
   if(req.headers['sec-fetch-site']==='cross-site'||(authenticatedOnly?origin!==allowedOrigin:
      origin&&origin!==allowedOrigin&&origin!=='http://'+req.headers.host))throw blocked('FORBIDDEN',403);
  }
  const kind=url.searchParams.get('scenario')||'work';
  if(authenticatedOnly&&kind!=='work')throw blocked('SCENARIO_UNAVAILABLE',404);
  const training=kind==='training';
  if(training&&url.pathname==='/api/training-file'&&req.method==='GET'){
   const name=url.searchParams.get('file');
   const file=trainingFiles.get(name);
   if(!file)throw blocked('NOT_FOUND',404);
   res.writeHead(200,{'Content-Type':file.mime,'Cache-Control':'no-store','Content-Disposition':'attachment; filename="'+name+'"'});
   return res.end(file.content);
  }
  const working=kind==='work'||training;
  const selectedYear=url.searchParams.get('year');
  const year=working&&selectedYear!==null?Number(selectedYear):defaultYear;
  if(![2026,2027].includes(year))throw blocked('REPORT_YEAR_UNSUPPORTED',422);
  if(!working&&!Object.hasOwn(scenarios,kind))throw blocked('UNKNOWN_SCENARIO',404);
  if(!authenticatedOnly&&working&&url.pathname==='/api/catalog'&&req.method==='GET')
   return reply(res,200,{items:['eaeu','nonEaeu'].includes(url.searchParams.get('type'))?findImportGoods(url.searchParams.get('q')??'',year):
    findProductionGoods(url.searchParams.get('q')??'',url.searchParams.get('type'),year)});
  const token=req.headers.cookie?.split(';').map(pair=>pair.trim()).find(pair=>pair.startsWith(authCookie+'='))?.slice(authCookie.length+1);
  if(!training&&working&&mirlexAuth&&url.pathname==='/api/session'&&req.method==='POST'){
   const data=await body(req);
   if(data?.logout===true){
    res.setHeader('Set-Cookie',authCookie+'=; Path=/; Max-Age=0; HttpOnly; '+cookieProtection);
    try{await mirlexAuth.logout(token);}catch{}
    return reply(res,200,{authenticated:false});
   }
   let issued;
   try{issued=await mirlexAuth.login(data??{});}catch{throw blocked('MIRLEX_AUTH_UNAVAILABLE',503);}
   if(!issued)throw blocked('MIRLEX_ACCESS_DENIED',403);
   res.setHeader('Set-Cookie',authCookie+'='+issued+'; Path=/; HttpOnly; '+cookieProtection);
   return reply(res,200,{authenticated:true});
  }
  let identity;
  if(!training&&working&&mirlexAuth){
   try{identity=await mirlexAuth.resolve(token);}catch{throw blocked('MIRLEX_AUTH_UNAVAILABLE',503);}
   if(!identity)throw blocked('MIRLEX_LOGIN_REQUIRED',401);
  }
  if(authenticatedOnly&&req.method!=='GET'&&req.headers['x-mirlex-organization']!==identity.organizationId)
   throw blocked('ORGANIZATION_CONTEXT_CHANGED',409);
  if(authenticatedOnly&&url.pathname==='/api/catalog'&&req.method==='GET')
   return reply(res,200,{items:['eaeu','nonEaeu'].includes(url.searchParams.get('type'))?findImportGoods(url.searchParams.get('q')??'',year):
    findProductionGoods(url.searchParams.get('q')??'',url.searchParams.get('type'),year)});
  if(working&&url.pathname==='/api/organization-lookup'&&req.method==='POST'){
   const {status,...result}=await organizationLookup(await body(req));
   return reply(res,status,result);
  }
  const organizationId=identity?.organizationId??browser+':'+kind;
  const session={authenticated:true,subjectId:identity?.subjectId??browser};
  const authorize=async scope=>scope.subjectId===session.subjectId&&scope.organizationId===organizationId&&scope.year===year;
  const database=createReportDatabase({pool,authorize:(_client,scope)=>authorize(scope),
   verifySourceOwnership:async(client,{scope,sourceIds})=>{
    if(!await authorize(scope))return false;
    if(working){
     const result=await client.query(`select count(distinct source_id)::int as count from (
      select operation->>'id' as source_id from mirlex2_demo_scenario, jsonb_array_elements(operations) as operation
       where organization_id=$1 and operation->>'id'=any($2::text[])
      union
      select document_id::text as source_id from mirlex2_act_original
       where organization_id=$1 and report_year=$3 and document_id::text=any($2::text[])
        and $4::text ~ '^PP1991_(ROP|SHARE)_TECHNICAL where organization_id=$1 and report_year=$3
       and source_id=any($2::text[]) and verified is true
      ) as sources`,[organizationId,sourceIds,year,scope.reportId]);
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
  if(working&&url.pathname==='/api/nomenclature'&&req.method==='PUT'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   const {status,...result}=await saveNomenclature(pool,organizationId,await body(req),{uuid,activities,findProductionGoods,year});
   return reply(res,status,result);
  }
  if(working&&url.pathname==='/api/organization-card'&&req.method==='POST'){
   const file=importFile(await body(req,importBodyLimit),['doc','docx']);
   if(!file)throw blocked('INVALID_WORD_CARD',422);
   let extracted;
   try{extracted=await parseOrganizationCard(file);}
   catch(error){if(error.message==='WORD_IMPORT_BUSY')throw blocked(error.message,503);
    throw blocked('INVALID_WORD_CARD',422);}
   return reply(res,200,extracted);
  }
  if(working&&url.pathname==='/api/journal-import-template'&&req.method==='GET'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition':'attachment; filename="mirlex-journal.xlsx"','Cache-Control':'no-store'});
   return res.end(journalTemplate());
  }
  if(working&&url.pathname==='/api/journal-import'&&req.method==='POST'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   const data=await body(req,importBodyLimit);
   const file=importFile(data,['xlsx']);
   if(!file)throw blocked('INVALID_JOURNAL_FILE',422);
   const proof=journalProof(file,organizationId,year,state.version);
   if(data.proof!==undefined&&data.proof!==proof)throw blocked('STATE_CONFLICT',409);
   const profile=workingProfile(organizationId,state);
   let rows;
   try{rows=await prepareJournalImport(file.buffer,{profile,operations:state.operations,year,operationYear,normalizeOperation,operationInputError});}
   catch(error){
    if(error instanceof WorkbookImportError)return reply(res,422,{reason:error.reason,...error.context});
    throw blocked('INVALID_JOURNAL_FILE',422);
   }
   const valid=rows.filter(row=>row.operation).length;
   const invalid=rows.filter(row=>row.input&&!row.operation).length;
   const unreadSheets=rows.filter(row=>!row.input).length;
   const ready=valid>0&&!invalid&&!unreadSheets&&state.operations.length+valid<=journalOperationLimit;
   if(data.proof===undefined)return reply(res,200,{rows,proof:ready?proof:null,summary:{valid,invalid,unreadSheets},
    issue:!rows.length?'В книге нет строк операций.':state.operations.length+valid>journalOperationLimit?'Превышен лимит журнала в '+journalOperationLimit+' операций.':null});
   if(!ready)throw blocked('INVALID_JOURNAL_FILE',422);
   if(!await authorize({organizationId,year,subjectId:session.subjectId,permission:'rop:document:write'}))
    throw blocked('FORBIDDEN',403);
   const count=await saveJournalImport(pool,{organizationId,year,version:state.version,subjectId:session.subjectId,file,rows});
   if(count!==rows.length)throw blocked('STATE_CONFLICT',409);
   return reply(res,200,{count});
  }
  if(working&&url.pathname==='/api/document'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   if(req.method==='POST'){
    const data=await body(req,3*1024*1024);
    if(typeof data?.file!=='string'||!data.file.length||data.file.length>4*Math.ceil(2*1024*1024/3)||
       !/^[A-Za-z0-9+/]+={0,2}$/.test(data.file))throw blocked('INVALID_INPUT');
    const bytes=Buffer.from(data.file,'base64');
    if(bytes.length>2*1024*1024)throw blocked('INPUT_TOO_LARGE',413);
    const result=await storeActOriginal({pool,session,authorize:documentAuth,bytes,
     request:{organizationId,year,fileName:data.fileName,mimeType:data.mimeType,reuseIdentical:true}});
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
  const contracts=async()=> (await pool.query(`select distinct on (contract_id)
    contract_id as id,version,snapshot from mirlex2_contract_revision
    where organization_id=$1 order by contract_id,version desc`,[organizationId])).rows;
  const contractVersion=async (id,version)=> (await pool.query(`select contract_id as id,version,snapshot
    from mirlex2_contract_revision where organization_id=$1 and contract_id=$2 and version=$3`,
   [organizationId,id,version])).rows[0];
  if(working&&url.pathname==='/api/contract'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   if(req.method==='GET'){
    const id=url.searchParams.get('id');
    if(!id)return reply(res,200,{contracts:await contracts()});
    if(!uuid.test(id))throw blocked('CONTRACT_NOT_FOUND',404);
    const result=await pool.query(`select contract_id as id,version,snapshot,created_at
     from mirlex2_contract_revision where organization_id=$1 and contract_id=$2 order by version desc`,[organizationId,id]);
    if(!result.rowCount)throw blocked('CONTRACT_NOT_FOUND',404);
    return reply(res,200,{history:result.rows});
   }
   if(req.method==='PUT'){
    const edit=await body(req);
    const snapshot=contractSnapshot(edit);
    if(!snapshot||!Number.isSafeInteger(edit.version)||edit.version<0||edit.version>=2147483647||
       (edit.id==null?edit.version!==0:!uuid.test(edit.id)||edit.version===0))throw blocked('INVALID_CONTRACT',422);
    const id=edit.id??randomUUID();
    if(edit.id!=null&&!await contractVersion(id,edit.version))throw blocked('CONTRACT_NOT_FOUND',404);
    if(edit.documentId){
     const result=await readActOriginal({pool,session,authorize:documentAuth,
      request:{organizationId,year,documentId:edit.documentId,version:1}});
     if(result.status!=='STAGING_ORIGINAL_READ')throw blocked('DOCUMENT_NOT_FOUND',404);
     snapshot.original={id:result.original.documentId,version:1,sha256:result.original.sha256};
    }
    snapshot.reviewStatus=snapshot.original?'TECHNICAL_CHECK_PASSED':'ORIGINAL_REQUIRED';
    const result=await pool.query(`insert into mirlex2_contract_revision(organization_id,contract_id,version,snapshot)
     values ($1,$2,$3,$4::jsonb) on conflict do nothing returning contract_id as id,version,snapshot`,
     [organizationId,id,edit.version+1,JSON.stringify(snapshot)]);
    if(!result.rowCount)throw blocked('STATE_CONFLICT',409);
    return reply(res,edit.version===0?201:200,result.rows[0]);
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
   const profile=workingProfile(organizationId,state);
   if(existing){
    if(activities.includes(existing.type))profile.activities=[...profile.activities,existing.type];
    if(flags.includes(existing.type))profile.flags=[...profile.flags,existing.type];
   }
   const op=edit.archive===true?{...existing,archived:true}:normalizeOperation(edit,profile,year);
   if(!op)return reply(res,422,{reason:'INVALID_OPERATION',detail:operationInputError(edit,profile,year)});
   const id=existing?.id??randomUUID();
   if(edit.archive!==true&&edit.documentId){
    const doc=await readActOriginal({pool,session,authorize:documentAuth,
     request:{organizationId,year,documentId:edit.documentId,version:1}});
    if(doc.status!=='STAGING_ORIGINAL_READ')throw blocked('DOCUMENT_NOT_FOUND',404);
    op.documentId=doc.original.documentId;
   }
   if(edit.archive!==true&&op.exportDetails){
    const refs=op.exportDetails.transferDocumentRefs??[];
    for(const ref of refs){
     const [documentId,version]=ref.split(':');
     const doc=await readActOriginal({pool,session,authorize:documentAuth,
      request:{organizationId,year,documentId,version:Number(version)}});
     if(doc.status!=='STAGING_ORIGINAL_READ')throw blocked('DOCUMENT_NOT_FOUND',404);
    }
   }
   if(edit.archive!==true&&edit.contractId){
    if(!uuid.test(edit.contractId)||!Number.isSafeInteger(edit.contractVersion)||edit.contractVersion<1||edit.contractVersion>2147483647)
     throw blocked('CONTRACT_NOT_FOUND',404);
    const contract=await contractVersion(edit.contractId,edit.contractVersion);
    if(!contract)throw blocked('CONTRACT_NOT_FOUND',404);
    if(op.date<contract.snapshot.start||op.date>contract.snapshot.end)throw blocked('CONTRACT_PERIOD_CONFLICT',422);
    op.contract={id:contract.id,version:contract.version};
   }
   if(edit.archive!==true){
    const sourceId=edit.sourceOperationId===undefined?existing?.sourceOperationId:edit.sourceOperationId;
    if(sourceId){
     const source=workingPeriod(state,year).find(item=>item.id===sourceId);
     if(!source||!canLinkSupply(op.type,source.type)||source.archived&&sourceId!==existing?.sourceOperationId)
      throw blocked('INVALID_OPERATION_SOURCE',422);
     op.sourceOperationId=source.id;
    }
   }
   if(existing?.importedFromWorkbook){
    op.importedFromWorkbook=true;
    if(existing.sourceLine)op.sourceLine=existing.sourceLine;
   }
   const snapshot={...op,id};
   if(duplicatesJournalPayment(snapshot,state.operations))throw blocked('DUPLICATE_PAYMENT',422);
   if(!snapshot.archived&&duplicatesWorkingSource(snapshot,workingPeriod(state,year)))
    throw blocked('DUPLICATE_OPERATION_LINE',422);
   const operations=existing?state.operations.map(item=>item.id===id?snapshot:item):[...state.operations,snapshot];
   if(operations.length>journalOperationLimit)throw blocked('OPERATIONS_LIMIT',422);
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
   if(!edit||(!working&&(typeof edit.name!=='string'||!edit.name.trim()||edit.name.length>150))||
      typeof edit.grossKg!=='string'||!/^\d{1,8}$/.test(edit.grossKg)||(!working&&BigInt(edit.grossKg)===0n)||
      !Number.isSafeInteger(edit.version))throw blocked('INVALID_INPUT');
   if(kind==='experiment'&&BigInt(edit.grossKg)%10n!==0n)throw blocked('EXPERIMENT_MASS_PRECISION');
   const details=edit.profileDetails;
   if(details!==undefined&&(!details||typeof details!=='object'||Array.isArray(details)||
      Object.keys(details).some(key=>working&&['activities','flags'].includes(key)
       ? !validateSelections(details[key],key==='activities'?activities:flags)
       : !Object.hasOwn(profileFields,key)||(!working&&(typeof details[key]!=='string'||!profileFields[key].test(details[key].trim()))))))
    throw blocked('INVALID_PROFILE');
   if(working){
    const profile={...state.profileDetails,...details,name:edit.name};
    const fields=organizationErrors(profile);
    if(!profile.activities?.length)fields.activities='Выберите хотя бы один вид деятельности.';
    if(Object.keys(fields).length)return reply(res,422,{reason:'INVALID_PROFILE',fields});
   }
   const result=await pool.query('update mirlex2_demo_scenario set name=$2,gross_kg=$3,version=version+1,visited=true,profile_details=profile_details || $5::jsonb where organization_id=$1 and version=$4',
    [organizationId,edit.name.trim(),working?'0':edit.grossKg,edit.version,
     JSON.stringify(Object.fromEntries(Object.entries(details??{}).map(([key,value])=>[key,typeof value==='string'?value.trim():value]))) ]);
   if(result.rowCount!==1)throw blocked('STATE_CONFLICT',409);
   state=await loadState();
  }
  const scopedOperations=working?workingPeriod(state,year):[];
  const reportingProfile=working?workingProfile(organizationId,state):null;
  if(reportingProfile){
   const roles=new Set(reportingProfile.roles);
   for(const operation of scopedOperations.filter(item=>!item.archived)){
    if(['production','packaging'].includes(operation.type))roles.add('producer');
    if(['eaeu','nonEaeu'].includes(operation.type))roles.add('importer');
   }
   reportingProfile.roles=[...roles];
  }
  const reviewed=working&&reviewedWorkingDocuments({pool,database,authorize:(_client,scope)=>authorize(scope),
   organizationId,year,session,operations:scopedOperations,organization:reportingProfile});
  const exportDrafts=()=>{
   const entries=scopedOperations.filter(op=>op.type==='export'&&!op.archived);
   return Object.fromEntries(PP1486_TABLES.map(t=>{
    const formId='PP1486_APP'+t.appendix;
    const rows=entries.filter(op=>op.exportDetails?.type===t.type);
    // Explicit, versioned transfer-document references were ownership-checked on save.
    // The draft does not certify their legal sufficiency.
    const result=build1486UnconfirmedDrafts({organizationId,year,documents:rows.map(op=>({
     ...op.exportDetails,id:op.id,organizationId,actualExportDate:op.date
    }))});
    return [formId,{result,sourceIds:rows.map(op=>op.id)}];
   }));
  };
  const materialDrafts=()=>{
   const active=scopedOperations.filter(op=>!op.archived);
   const production=new Map(active.filter(op=>['production','packaging'].includes(op.type)).map(op=>[op.id,op]));
   return Object.fromEntries(['ROP','SHARE'].map(procedure=>{
    const formId='PP1991_'+procedure+'_APP1';
    const entries=active.filter(op=>op.type==='secondary'&&op.secondaryDetails?.procedure===procedure);
    const rows=entries.map(op=>{
     const source=production.get(op.sourceOperationId);
     return {...op.secondaryDetails,id:op.id,organizationId,year,procedure,
      productKey:source?.id,productName:source?.name,productOkpd2:source?.code};
    });
    const result=build1991DeclaredBalance({procedure,organizationId,year,organization:reportingProfile,rows});
    const sourceIds=[...new Set(entries.flatMap(op=>[op.id,op.sourceOperationId]).filter(Boolean))];
    return [formId,{result,sourceIds}];
   }));
  };
  const context=async()=>{
   if(!working)return scenarioContext(organizationId,kind,state);
   const scope={pool,organizationId,year,operations:workingPeriod(state,year)};
   const [payments,evidence]=await Promise.all([loadWorkingPayments(scope),loadWorkingEvidence(scope)]);
   return workContext(organizationId,state,payments,evidence,year);
  };
  if((url.pathname==='/api/state'&&['GET','PUT'].includes(req.method))||(working&&url.pathname==='/api/operation'&&req.method==='PUT')){
   const {profile,record,records,calculation,reports,totals,releaseQuotes,releaseChoices,massReleaseChoices}=await context();
   const {rows:history}=await pool.query('select report_id,version,created_at from mirlex2_report_revision where organization_id=$1 and report_year=$2 order by created_at desc,version desc',[organizationId,year]);
   const documents=working?(await pool.query(`select document_id as id,file_name as name,mime_type as mime,version,sha256
    from mirlex2_act_original where organization_id=$1 and report_year=$2 order by created_at desc`,[organizationId,year])).rows:[];
   const approved=reviewed?await reviewed.available(releaseQuotes):{sources:{},choices:{}};
   const materialForms=working?Object.entries(materialDrafts()).filter(([,v])=>v.result.status==='STAGING_DECLARED_MATERIAL_BALANCE').map(([key])=>key):[];
   const exportForms=working?Object.entries(exportDrafts()).filter(([,v])=>v.result.status==='STAGING_UNCONFIRMED_EXPORT_DRAFTS').map(([key])=>key):[];
   return reply(res,200,{state:working?{...state,operations:workingPeriod(state,year)}:state,profile,record,records,calculation,totals,history,year,documents,
    ...(working?{reportingSources:reportingSources({profile,calculation,operations:workingPeriod(state,year),releaseChoices})}:{}),
    mirlexAuthenticated:Boolean(identity),training,nomenclature:working?await listNomenclature(pool,organizationId):[],contracts:working?await contracts():[],releaseChoices:releaseChoices??[],massReleaseChoices:massReleaseChoices??[],reviewedSourceIssues:approved.blocked??{},reviewedChoices:Object.fromEntries(Object.entries(approved.choices).map(([form,choices])=>[form,choices.map(({id,date,reference})=>({id,date,reference}))])),forms:[...new Set([
    ...materialForms,...exportForms,...Object.keys(reports),...Object.keys(approved.sources),...Object.keys(approved.choices),...(releaseChoices?.length?['PP1990_APP2']:[]),...(massReleaseChoices?.length?['PP741_APP2']:[])
   ])]});
  }
  if(working&&url.pathname==='/api/act-intake'&&req.method==='GET'){
   const {rows}=await pool.query(`select act_id as id,version,snapshot from mirlex2_act_intake
    where organization_id=$1 order by created_at desc limit 100`,[organizationId]);
   return reply(res,200,{drafts:rows});
  }
  if(working&&url.pathname==='/api/act-template'&&req.method==='GET'){
   res.writeHead(200,{'Content-Type':'text/tab-separated-values; charset=utf-8','Content-Disposition':'attachment; filename="mirlex-act762.tsv"'});
   return res.end(ACT762_TSV_HEADER+'\n');
  }
  if(url.pathname==='/api/act'&&req.method==='POST'){
   if(working){
    if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
    const data=await body(req,2*1024*1024);
    if(!['preview','save-intake'].includes(data?.action))throw blocked('VERIFIED_ACT_SOURCE_REQUIRED',422);
    if(!data.act||typeof data.act!=='object'||Array.isArray(data.act)||typeof data.tableText!=='string')throw blocked('INVALID_INPUT');
    let act=data.act,contract;
    if(data.contract){
     if(!uuid.test(data.contract.id)||!Number.isSafeInteger(data.contract.version)||data.contract.version<1||data.contract.version>2147483647)
      throw blocked('CONTRACT_NOT_FOUND',404);
     contract=await contractVersion(data.contract.id,data.contract.version);
     if(!contract)throw blocked('CONTRACT_NOT_FOUND',404);
     const {snapshot}=contract;
     if(act.periodStart<snapshot.start||act.periodEnd>snapshot.end||act.executorInn!==snapshot.partyInn)
      throw blocked('CONTRACT_PARTY_OR_PERIOD_CONFLICT',422);
     act={...act,contractNumber:snapshot.number,contractDate:snapshot.date};
    }
    const result=await previewStoredAct762({pool,session,authorize,authorizeDocument:documentAuth,
     request:{organizationId,year,act,tableText:data.tableText,original:data.original}});
    if(result.status==='BLOCKED')return reply(res,422,result);
    const linkage=contract?{id:contract.id,version:contract.version}:null;
    const digest=snapshotDigest({shape:result.confirmationDigest,contract:linkage});
    const registry=await matchStoredRegistry(result.act,training);
    const preview={...result,contract:linkage,confirmationDigest:digest,registry};
    if(data.action==='preview')return reply(res,200,preview);
    if(data.confirmationDigest!==digest)throw blocked('ACT_CONFIRMATION_REQUIRED',422);
    const actId=snapshotDigest({executorInn:result.act.executorInn.trim(),actDate:result.act.actDate,actNumber:result.act.actNumber.trim()});
    const client=await pool.connect();
    try{
     await client.query('begin');
     await client.query('select pg_advisory_xact_lock(hashtextextended($1,0))',[organizationId+':intake:'+actId]);
     const prior=await client.query('select version from mirlex2_act_intake where organization_id=$1 and act_id=$2 and digest=$3',
      [organizationId,actId,digest]);
     const revision=prior.rows[0]??(await client.query(`insert into mirlex2_act_intake(organization_id,act_id,version,digest,snapshot)
      select $1,$2,coalesce(max(version),0)+1,$3,$4::jsonb from mirlex2_act_intake
      where organization_id=$1 and act_id=$2 returning version`,
      [organizationId,actId,digest,JSON.stringify({act:result.act,original:result.original,contract:linkage,registry,
       status:'TECHNICAL_INTAKE',creditedMass:null,officialReportAllowed:false})])).rows[0];
     await client.query('commit');
     return reply(res,prior.rowCount?200:201,{status:'TECHNICAL_INTAKE',id:actId,version:revision.version,creditedMass:null});
    }catch(error){await client.query('rollback');throw error;}
    finally{client.release();}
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
    version:Number(url.searchParams.get('version')),format:url.searchParams.get('format')},authorize,readSavedRevision:database.readSavedRevision}),{preview:url.searchParams.get('preview')==='1'});
  }
  const formId=url.searchParams.get('form');
  if(working&&url.pathname==='/api/report'&&/^PP1991_(ROP|SHARE)_TECHNICAL$/.test(formId??'')){
   const request={organizationId,year,formId,reportId:formId};
   if(req.method==='POST'){
    if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
    const input=await body(req,512*1024);
    if(!input||!Array.isArray(input.sites)||!Array.isArray(input.attachments)||input.attachments.length>100)throw blocked('INVALID_INPUT',422);
    const copies=[];
    for(const a of input.attachments){
     if(!a||!uuid.test(a.documentId??'')||!Number.isSafeInteger(a.version)||a.version<1||a.version>2147483647||typeof a.kind!=='string')throw blocked('INVALID_INPUT',422);
     const loaded=await readActOriginal({pool,session,authorize:documentAuth,request:{organizationId,year,documentId:a.documentId,version:a.version}});
     if(loaded.status!=='STAGING_ORIGINAL_READ')throw blocked('DOCUMENT_NOT_FOUND',404);
     copies.push({organizationId,documentId:a.documentId,version:a.version,kind:a.kind,name:loaded.original.fileName,sha256:loaded.original.sha256});
    }
    const result=build1991DeclaredTechnical({procedure:formId.includes('_ROP_')?'ROP':'SHARE',organizationId,year,organization:reportingProfile,
     applicationDate:input.applicationDate,assessmentMode:input.assessmentMode,remoteAssessmentCapability:input.remoteAssessmentCapability,
     sites:input.sites.map(s=>s&&typeof s==='object'?{...s,organizationId}:null),attachments:copies});
    if(result.status!=='STAGING_DECLARED_TECHNICAL_DRAFT')return reply(res,422,result);
    const saved=await saveDeclaredTechnicalDossier({session,request,result,authorize,database});
    return reply(res,saved.status==='STAGING_SAVED_REPORT'?201:422,saved);
   }
   if(req.method==='GET'){
    const output=await exportSavedReport({session,request:{...request,version:Number(url.searchParams.get('version')),format:url.searchParams.get('format')},
     authorize,readSavedRevision:database.readSavedRevision});
    return sendReport(res,output,{preview:url.searchParams.get('preview')==='1'});
   }
  }
  if(working&&url.pathname==='/api/report'&&/^PP1991_(ROP|SHARE)_APP1$/.test(formId??'')){
   const request={organizationId,year,formId,reportId:formId};
   if(req.method==='POST'){
    const {result,sourceIds}=materialDrafts()[formId];
    if(result.status!=='STAGING_DECLARED_MATERIAL_BALANCE')return reply(res,422,result);
    const journalSources=await reportJournalSources({pool,organizationId,year,operations:scopedOperations,sourceIds});
    const saved=await saveDeclaredMaterialBalance({session,request:{...request,sourceIds},result,authorize,database,journalSources});
    return reply(res,saved.status==='STAGING_SAVED_REPORT'?201:422,saved);
   }
   if(req.method==='GET'){
    const output=await exportSavedReport({session,request:{...request,version:Number(url.searchParams.get('version')),format:url.searchParams.get('format')},
     authorize,readSavedRevision:database.readSavedRevision});
    return sendReport(res,output,{preview:url.searchParams.get('preview')==='1'});
   }
  }
  if(working&&url.pathname==='/api/report'&&/^PP1486_APP[123]$/.test(formId??'')){
   const request={organizationId,year,formId,reportId:formId};
   if(req.method==='POST'){
    const {result,sourceIds}=exportDrafts()[formId];
    if(result.status!=='STAGING_UNCONFIRMED_EXPORT_DRAFTS')return reply(res,422,result);
    const journalSources=await reportJournalSources({pool,organizationId,year,operations:scopedOperations,sourceIds});
    const saved=await saveExportDraft({session,request:{...request,sourceIds},result,authorize,database,journalSources});
    return reply(res,saved.status==='STAGING_SAVED_REPORT'?201:422,saved);
   }
   if(req.method==='GET'){
    const output=await exportSavedReport({session,request:{...request,version:Number(url.searchParams.get('version')),format:url.searchParams.get('format')},
     authorize,readSavedRevision:database.readSavedRevision});
    return sendReport(res,output,{preview:url.searchParams.get('preview')==='1'});
   }
  }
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
  if(url.pathname==='/api/report'&&(Object.hasOwn(availableForms,formId)||working&&['PP741_APP2','PP1990_APP2','PP1990_APP3'].includes(formId))){
   const release=working&&['PP741_APP2','PP1990_APP2'].includes(formId)?url.searchParams.get('release'):null;
   if(release!==null&&!sessionId.test(release))throw blocked('INVALID_RELEASE_SCOPE',422);
   const reportRequest={organizationId,year,formId,reportId:release?formId+':'+release:formId,sourceIds:availableForms[formId]};
   if(req.method==='POST'){
    const {reports,reportSources,releaseReports,massReleaseReports,massReleaseChoices}=await context();
    const mass=formId==='PP741_APP2';
    const choices=mass?massReleaseReports:releaseReports;
    const releaseId=release??(mass&&massReleaseChoices?.length===1?massReleaseChoices[0].id:null);
    const selected=releaseId&&Object.hasOwn(choices,releaseId)?choices[releaseId]:null;
    if(releaseId)reportRequest.reportId=formId+':'+releaseId;
    const input=releaseId?selected?.input:reports[formId];
    if(!input)throw blocked('FORM_OUTSIDE_SCENARIO',422);
    if(working)reportRequest.sourceIds=selected?.sourceIds??reportSources[formId];
    const journalSources=working&&reportRequest.sourceIds?await reportJournalSources({pool,organizationId,year,
     operations:workingPeriod(state,year),sourceIds:reportRequest.sourceIds}):undefined;
    const saved=await savePreparedReport({session,request:reportRequest,authorize,database,journalSources,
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
    return sendReport(res,output,{preview:url.searchParams.get('preview')==='1'});
   }
  }
  throw blocked('NOT_FOUND',404);
 }catch(error){
  if(req.destroyed&&!req.complete||res.destroyed)return;
  const unavailable=!error.status&&databaseUnavailable(error);
  if(error.status===413)res.setHeader('Connection','close');
  if(unavailable)res.setHeader('Retry-After','5');
  const status=error.status??(unavailable?503:500);
  const reason=error.status?error.message:unavailable?'STAGING_DATABASE_UNAVAILABLE':'STAGING_SERVER_ERROR';
  if(!error.status)console.error(reason);
  if(!res.headersSent)reply(res,status,{reason});
  else res.destroy();
 }
});
const {values}=parseArgs({options:{port:{type:'string'},host:{type:'string'},strictPort:{type:'boolean'}}});
const host=values.host||process.env.MIRLEX_STAGING_BIND||'127.0.0.1';
if(!['127.0.0.1','0.0.0.0'].includes(host)||host==='0.0.0.0'&&!publicUrl)
 throw Error('LOCAL_STAGING_HOST_REQUIRED');
const port=Number(values.port||process.env.MIRLEX_STAGING_PORT||process.env.PORT||3000);
server.listen(port,host,()=>console.log('MIRLEX staging listening on '+host+':'+server.address().port));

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
  if(working&&url.pathname==='/api/nomenclature'&&req.method==='PUT'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   const {status,...result}=await saveNomenclature(pool,organizationId,await body(req),{uuid,activities,findProductionGoods,year});
   return reply(res,status,result);
  }
  if(working&&url.pathname==='/api/organization-card'&&req.method==='POST'){
   const file=importFile(await body(req,importBodyLimit),['doc','docx']);
   if(!file)throw blocked('INVALID_WORD_CARD',422);
   let extracted;
   try{extracted=await parseOrganizationCard(file);}
   catch(error){if(error.message==='WORD_IMPORT_BUSY')throw blocked(error.message,503);
    throw blocked('INVALID_WORD_CARD',422);}
   return reply(res,200,extracted);
  }
  if(working&&url.pathname==='/api/journal-import-template'&&req.method==='GET'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition':'attachment; filename="mirlex-journal.xlsx"','Cache-Control':'no-store'});
   return res.end(journalTemplate());
  }
  if(working&&url.pathname==='/api/journal-import'&&req.method==='POST'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   const data=await body(req,importBodyLimit);
   const file=importFile(data,['xlsx']);
   if(!file)throw blocked('INVALID_JOURNAL_FILE',422);
   const proof=journalProof(file,organizationId,year,state.version);
   if(data.proof!==undefined&&data.proof!==proof)throw blocked('STATE_CONFLICT',409);
   const profile=workingProfile(organizationId,state);
   let rows;
   try{rows=await prepareJournalImport(file.buffer,{profile,operations:state.operations,year,operationYear,normalizeOperation,operationInputError});}
   catch(error){
    if(error instanceof WorkbookImportError)return reply(res,422,{reason:error.reason,...error.context});
    throw blocked('INVALID_JOURNAL_FILE',422);
   }
   const valid=rows.filter(row=>row.operation).length;
   const invalid=rows.filter(row=>row.input&&!row.operation).length;
   const unreadSheets=rows.filter(row=>!row.input).length;
   const ready=valid>0&&!invalid&&!unreadSheets&&state.operations.length+valid<=journalOperationLimit;
   if(data.proof===undefined)return reply(res,200,{rows,proof:ready?proof:null,summary:{valid,invalid,unreadSheets},
    issue:!rows.length?'В книге нет строк операций.':state.operations.length+valid>journalOperationLimit?'Превышен лимит журнала в '+journalOperationLimit+' операций.':null});
   if(!ready)throw blocked('INVALID_JOURNAL_FILE',422);
   if(!await authorize({organizationId,year,subjectId:session.subjectId,permission:'rop:document:write'}))
    throw blocked('FORBIDDEN',403);
   const count=await saveJournalImport(pool,{organizationId,year,version:state.version,subjectId:session.subjectId,file,rows});
   if(count!==rows.length)throw blocked('STATE_CONFLICT',409);
   return reply(res,200,{count});
  }
  if(working&&url.pathname==='/api/document'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   if(req.method==='POST'){
    const data=await body(req,3*1024*1024);
    if(typeof data?.file!=='string'||!data.file.length||data.file.length>4*Math.ceil(2*1024*1024/3)||
       !/^[A-Za-z0-9+/]+={0,2}$/.test(data.file))throw blocked('INVALID_INPUT');
    const bytes=Buffer.from(data.file,'base64');
    if(bytes.length>2*1024*1024)throw blocked('INPUT_TOO_LARGE',413);
    const result=await storeActOriginal({pool,session,authorize:documentAuth,bytes,
     request:{organizationId,year,fileName:data.fileName,mimeType:data.mimeType,reuseIdentical:true}});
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
  const contracts=async()=> (await pool.query(`select distinct on (contract_id)
    contract_id as id,version,snapshot from mirlex2_contract_revision
    where organization_id=$1 order by contract_id,version desc`,[organizationId])).rows;
  const contractVersion=async (id,version)=> (await pool.query(`select contract_id as id,version,snapshot
    from mirlex2_contract_revision where organization_id=$1 and contract_id=$2 and version=$3`,
   [organizationId,id,version])).rows[0];
  if(working&&url.pathname==='/api/contract'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   if(req.method==='GET'){
    const id=url.searchParams.get('id');
    if(!id)return reply(res,200,{contracts:await contracts()});
    if(!uuid.test(id))throw blocked('CONTRACT_NOT_FOUND',404);
    const result=await pool.query(`select contract_id as id,version,snapshot,created_at
     from mirlex2_contract_revision where organization_id=$1 and contract_id=$2 order by version desc`,[organizationId,id]);
    if(!result.rowCount)throw blocked('CONTRACT_NOT_FOUND',404);
    return reply(res,200,{history:result.rows});
   }
   if(req.method==='PUT'){
    const edit=await body(req);
    const snapshot=contractSnapshot(edit);
    if(!snapshot||!Number.isSafeInteger(edit.version)||edit.version<0||edit.version>=2147483647||
       (edit.id==null?edit.version!==0:!uuid.test(edit.id)||edit.version===0))throw blocked('INVALID_CONTRACT',422);
    const id=edit.id??randomUUID();
    if(edit.id!=null&&!await contractVersion(id,edit.version))throw blocked('CONTRACT_NOT_FOUND',404);
    if(edit.documentId){
     const result=await readActOriginal({pool,session,authorize:documentAuth,
      request:{organizationId,year,documentId:edit.documentId,version:1}});
     if(result.status!=='STAGING_ORIGINAL_READ')throw blocked('DOCUMENT_NOT_FOUND',404);
     snapshot.original={id:result.original.documentId,version:1,sha256:result.original.sha256};
    }
    snapshot.reviewStatus=snapshot.original?'TECHNICAL_CHECK_PASSED':'ORIGINAL_REQUIRED';
    const result=await pool.query(`insert into mirlex2_contract_revision(organization_id,contract_id,version,snapshot)
     values ($1,$2,$3,$4::jsonb) on conflict do nothing returning contract_id as id,version,snapshot`,
     [organizationId,id,edit.version+1,JSON.stringify(snapshot)]);
    if(!result.rowCount)throw blocked('STATE_CONFLICT',409);
    return reply(res,edit.version===0?201:200,result.rows[0]);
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
   const profile=workingProfile(organizationId,state);
   if(existing){
    if(activities.includes(existing.type))profile.activities=[...profile.activities,existing.type];
    if(flags.includes(existing.type))profile.flags=[...profile.flags,existing.type];
   }
   const op=edit.archive===true?{...existing,archived:true}:normalizeOperation(edit,profile,year);
   if(!op)return reply(res,422,{reason:'INVALID_OPERATION',detail:operationInputError(edit,profile,year)});
   const id=existing?.id??randomUUID();
   if(edit.archive!==true&&edit.documentId){
    const doc=await readActOriginal({pool,session,authorize:documentAuth,
     request:{organizationId,year,documentId:edit.documentId,version:1}});
    if(doc.status!=='STAGING_ORIGINAL_READ')throw blocked('DOCUMENT_NOT_FOUND',404);
    op.documentId=doc.original.documentId;
   }
   if(edit.archive!==true&&op.exportDetails){
    const refs=op.exportDetails.transferDocumentRefs??[];
    for(const ref of refs){
     const [documentId,version]=ref.split(':');
     const doc=await readActOriginal({pool,session,authorize:documentAuth,
      request:{organizationId,year,documentId,version:Number(version)}});
     if(doc.status!=='STAGING_ORIGINAL_READ')throw blocked('DOCUMENT_NOT_FOUND',404);
    }
   }
   if(edit.archive!==true&&edit.contractId){
    if(!uuid.test(edit.contractId)||!Number.isSafeInteger(edit.contractVersion)||edit.contractVersion<1||edit.contractVersion>2147483647)
     throw blocked('CONTRACT_NOT_FOUND',404);
    const contract=await contractVersion(edit.contractId,edit.contractVersion);
    if(!contract)throw blocked('CONTRACT_NOT_FOUND',404);
    if(op.date<contract.snapshot.start||op.date>contract.snapshot.end)throw blocked('CONTRACT_PERIOD_CONFLICT',422);
    op.contract={id:contract.id,version:contract.version};
   }
   if(edit.archive!==true){
    const sourceId=edit.sourceOperationId===undefined?existing?.sourceOperationId:edit.sourceOperationId;
    if(sourceId){
     const source=workingPeriod(state,year).find(item=>item.id===sourceId);
     if(!source||!canLinkSupply(op.type,source.type)||source.archived&&sourceId!==existing?.sourceOperationId)
      throw blocked('INVALID_OPERATION_SOURCE',422);
     op.sourceOperationId=source.id;
    }
   }
   if(existing?.importedFromWorkbook){
    op.importedFromWorkbook=true;
    if(existing.sourceLine)op.sourceLine=existing.sourceLine;
   }
   const snapshot={...op,id};
   if(duplicatesJournalPayment(snapshot,state.operations))throw blocked('DUPLICATE_PAYMENT',422);
   if(!snapshot.archived&&duplicatesWorkingSource(snapshot,workingPeriod(state,year)))
    throw blocked('DUPLICATE_OPERATION_LINE',422);
   const operations=existing?state.operations.map(item=>item.id===id?snapshot:item):[...state.operations,snapshot];
   if(operations.length>journalOperationLimit)throw blocked('OPERATIONS_LIMIT',422);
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
   if(!edit||(!working&&(typeof edit.name!=='string'||!edit.name.trim()||edit.name.length>150))||
      typeof edit.grossKg!=='string'||!/^\d{1,8}$/.test(edit.grossKg)||(!working&&BigInt(edit.grossKg)===0n)||
      !Number.isSafeInteger(edit.version))throw blocked('INVALID_INPUT');
   if(kind==='experiment'&&BigInt(edit.grossKg)%10n!==0n)throw blocked('EXPERIMENT_MASS_PRECISION');
   const details=edit.profileDetails;
   if(details!==undefined&&(!details||typeof details!=='object'||Array.isArray(details)||
      Object.keys(details).some(key=>working&&['activities','flags'].includes(key)
       ? !validateSelections(details[key],key==='activities'?activities:flags)
       : !Object.hasOwn(profileFields,key)||(!working&&(typeof details[key]!=='string'||!profileFields[key].test(details[key].trim()))))))
    throw blocked('INVALID_PROFILE');
   if(working){
    const profile={...state.profileDetails,...details,name:edit.name};
    const fields=organizationErrors(profile);
    if(!profile.activities?.length)fields.activities='Выберите хотя бы один вид деятельности.';
    if(Object.keys(fields).length)return reply(res,422,{reason:'INVALID_PROFILE',fields});
   }
   const result=await pool.query('update mirlex2_demo_scenario set name=$2,gross_kg=$3,version=version+1,visited=true,profile_details=profile_details || $5::jsonb where organization_id=$1 and version=$4',
    [organizationId,edit.name.trim(),working?'0':edit.grossKg,edit.version,
     JSON.stringify(Object.fromEntries(Object.entries(details??{}).map(([key,value])=>[key,typeof value==='string'?value.trim():value]))) ]);
   if(result.rowCount!==1)throw blocked('STATE_CONFLICT',409);
   state=await loadState();
  }
  const scopedOperations=working?workingPeriod(state,year):[];
  const reportingProfile=working?workingProfile(organizationId,state):null;
  if(reportingProfile){
   const roles=new Set(reportingProfile.roles);
   for(const operation of scopedOperations.filter(item=>!item.archived)){
    if(['production','packaging'].includes(operation.type))roles.add('producer');
    if(['eaeu','nonEaeu'].includes(operation.type))roles.add('importer');
   }
   reportingProfile.roles=[...roles];
  }
  const reviewed=working&&reviewedWorkingDocuments({pool,database,authorize:(_client,scope)=>authorize(scope),
   organizationId,year,session,operations:scopedOperations,organization:reportingProfile});
  const exportDrafts=()=>{
   const entries=scopedOperations.filter(op=>op.type==='export'&&!op.archived);
   return Object.fromEntries(PP1486_TABLES.map(t=>{
    const formId='PP1486_APP'+t.appendix;
    const rows=entries.filter(op=>op.exportDetails?.type===t.type);
    // Explicit, versioned transfer-document references were ownership-checked on save.
    // The draft does not certify their legal sufficiency.
    const result=build1486UnconfirmedDrafts({organizationId,year,documents:rows.map(op=>({
     ...op.exportDetails,id:op.id,organizationId,actualExportDate:op.date
    }))});
    return [formId,{result,sourceIds:rows.map(op=>op.id)}];
   }));
  };
  const materialDrafts=()=>{
   const active=scopedOperations.filter(op=>!op.archived);
   const production=new Map(active.filter(op=>['production','packaging'].includes(op.type)).map(op=>[op.id,op]));
   return Object.fromEntries(['ROP','SHARE'].map(procedure=>{
    const formId='PP1991_'+procedure+'_APP1';
    const entries=active.filter(op=>op.type==='secondary'&&op.secondaryDetails?.procedure===procedure);
    const rows=entries.map(op=>{
     const source=production.get(op.sourceOperationId);
     return {...op.secondaryDetails,id:op.id,organizationId,year,procedure,
      productKey:source?.id,productName:source?.name,productOkpd2:source?.code};
    });
    const result=build1991DeclaredBalance({procedure,organizationId,year,organization:reportingProfile,rows});
    const sourceIds=[...new Set(entries.flatMap(op=>[op.id,op.sourceOperationId]).filter(Boolean))];
    return [formId,{result,sourceIds}];
   }));
  };
  const context=async()=>{
   if(!working)return scenarioContext(organizationId,kind,state);
   const scope={pool,organizationId,year,operations:workingPeriod(state,year)};
   const [payments,evidence]=await Promise.all([loadWorkingPayments(scope),loadWorkingEvidence(scope)]);
   return workContext(organizationId,state,payments,evidence,year);
  };
  if((url.pathname==='/api/state'&&['GET','PUT'].includes(req.method))||(working&&url.pathname==='/api/operation'&&req.method==='PUT')){
   const {profile,record,records,calculation,reports,totals,releaseQuotes,releaseChoices,massReleaseChoices}=await context();
   const {rows:history}=await pool.query('select report_id,version,created_at from mirlex2_report_revision where organization_id=$1 and report_year=$2 order by created_at desc,version desc',[organizationId,year]);
   const documents=working?(await pool.query(`select document_id as id,file_name as name,mime_type as mime,version,sha256
    from mirlex2_act_original where organization_id=$1 and report_year=$2 order by created_at desc`,[organizationId,year])).rows:[];
   const approved=reviewed?await reviewed.available(releaseQuotes):{sources:{},choices:{}};
   const materialForms=working?Object.entries(materialDrafts()).filter(([,v])=>v.result.status==='STAGING_DECLARED_MATERIAL_BALANCE').map(([key])=>key):[];
   const exportForms=working?Object.entries(exportDrafts()).filter(([,v])=>v.result.status==='STAGING_UNCONFIRMED_EXPORT_DRAFTS').map(([key])=>key):[];
   return reply(res,200,{state:working?{...state,operations:workingPeriod(state,year)}:state,profile,record,records,calculation,totals,history,year,documents,
    ...(working?{reportingSources:reportingSources({profile,calculation,operations:workingPeriod(state,year),releaseChoices})}:{}),
    mirlexAuthenticated:Boolean(identity),training,nomenclature:working?await listNomenclature(pool,organizationId):[],contracts:working?await contracts():[],releaseChoices:releaseChoices??[],massReleaseChoices:massReleaseChoices??[],reviewedSourceIssues:approved.blocked??{},reviewedChoices:Object.fromEntries(Object.entries(approved.choices).map(([form,choices])=>[form,choices.map(({id,date,reference})=>({id,date,reference}))])),forms:[...new Set([
    ...materialForms,...exportForms,...Object.keys(reports),...Object.keys(approved.sources),...Object.keys(approved.choices),...(releaseChoices?.length?['PP1990_APP2']:[]),...(massReleaseChoices?.length?['PP741_APP2']:[])
   ])]});
  }
  if(working&&url.pathname==='/api/act-intake'&&req.method==='GET'){
   const {rows}=await pool.query(`select act_id as id,version,snapshot from mirlex2_act_intake
    where organization_id=$1 order by created_at desc limit 100`,[organizationId]);
   return reply(res,200,{drafts:rows});
  }
  if(working&&url.pathname==='/api/act-template'&&req.method==='GET'){
   res.writeHead(200,{'Content-Type':'text/tab-separated-values; charset=utf-8','Content-Disposition':'attachment; filename="mirlex-act762.tsv"'});
   return res.end(ACT762_TSV_HEADER+'\n');
  }
  if(url.pathname==='/api/act'&&req.method==='POST'){
   if(working){
    if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
    const data=await body(req,2*1024*1024);
    if(!['preview','save-intake'].includes(data?.action))throw blocked('VERIFIED_ACT_SOURCE_REQUIRED',422);
    if(!data.act||typeof data.act!=='object'||Array.isArray(data.act)||typeof data.tableText!=='string')throw blocked('INVALID_INPUT');
    let act=data.act,contract;
    if(data.contract){
     if(!uuid.test(data.contract.id)||!Number.isSafeInteger(data.contract.version)||data.contract.version<1||data.contract.version>2147483647)
      throw blocked('CONTRACT_NOT_FOUND',404);
     contract=await contractVersion(data.contract.id,data.contract.version);
     if(!contract)throw blocked('CONTRACT_NOT_FOUND',404);
     const {snapshot}=contract;
     if(act.periodStart<snapshot.start||act.periodEnd>snapshot.end||act.executorInn!==snapshot.partyInn)
      throw blocked('CONTRACT_PARTY_OR_PERIOD_CONFLICT',422);
     act={...act,contractNumber:snapshot.number,contractDate:snapshot.date};
    }
    const result=await previewStoredAct762({pool,session,authorize,authorizeDocument:documentAuth,
     request:{organizationId,year,act,tableText:data.tableText,original:data.original}});
    if(result.status==='BLOCKED')return reply(res,422,result);
    const linkage=contract?{id:contract.id,version:contract.version}:null;
    const digest=snapshotDigest({shape:result.confirmationDigest,contract:linkage});
    const registry=await matchStoredRegistry(result.act,training);
    const preview={...result,contract:linkage,confirmationDigest:digest,registry};
    if(data.action==='preview')return reply(res,200,preview);
    if(data.confirmationDigest!==digest)throw blocked('ACT_CONFIRMATION_REQUIRED',422);
    const actId=snapshotDigest({executorInn:result.act.executorInn.trim(),actDate:result.act.actDate,actNumber:result.act.actNumber.trim()});
    const client=await pool.connect();
    try{
     await client.query('begin');
     await client.query('select pg_advisory_xact_lock(hashtextextended($1,0))',[organizationId+':intake:'+actId]);
     const prior=await client.query('select version from mirlex2_act_intake where organization_id=$1 and act_id=$2 and digest=$3',
      [organizationId,actId,digest]);
     const revision=prior.rows[0]??(await client.query(`insert into mirlex2_act_intake(organization_id,act_id,version,digest,snapshot)
      select $1,$2,coalesce(max(version),0)+1,$3,$4::jsonb from mirlex2_act_intake
      where organization_id=$1 and act_id=$2 returning version`,
      [organizationId,actId,digest,JSON.stringify({act:result.act,original:result.original,contract:linkage,registry,
       status:'TECHNICAL_INTAKE',creditedMass:null,officialReportAllowed:false})])).rows[0];
     await client.query('commit');
     return reply(res,prior.rowCount?200:201,{status:'TECHNICAL_INTAKE',id:actId,version:revision.version,creditedMass:null});
    }catch(error){await client.query('rollback');throw error;}
    finally{client.release();}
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
    version:Number(url.searchParams.get('version')),format:url.searchParams.get('format')},authorize,readSavedRevision:database.readSavedRevision}),{preview:url.searchParams.get('preview')==='1'});
  }
  const formId=url.searchParams.get('form');
  if(working&&url.pathname==='/api/report'&&/^PP1991_(ROP|SHARE)_APP1$/.test(formId??'')){
   const request={organizationId,year,formId,reportId:formId};
   if(req.method==='POST'){
    const {result,sourceIds}=materialDrafts()[formId];
    if(result.status!=='STAGING_DECLARED_MATERIAL_BALANCE')return reply(res,422,result);
    const journalSources=await reportJournalSources({pool,organizationId,year,operations:scopedOperations,sourceIds});
    const saved=await saveDeclaredMaterialBalance({session,request:{...request,sourceIds},result,authorize,database,journalSources});
    return reply(res,saved.status==='STAGING_SAVED_REPORT'?201:422,saved);
   }
   if(req.method==='GET'){
    const output=await exportSavedReport({session,request:{...request,version:Number(url.searchParams.get('version')),format:url.searchParams.get('format')},
     authorize,readSavedRevision:database.readSavedRevision});
    return sendReport(res,output,{preview:url.searchParams.get('preview')==='1'});
   }
  }
  if(working&&url.pathname==='/api/report'&&/^PP1486_APP[123]$/.test(formId??'')){
   const request={organizationId,year,formId,reportId:formId};
   if(req.method==='POST'){
    const {result,sourceIds}=exportDrafts()[formId];
    if(result.status!=='STAGING_UNCONFIRMED_EXPORT_DRAFTS')return reply(res,422,result);
    const journalSources=await reportJournalSources({pool,organizationId,year,operations:scopedOperations,sourceIds});
    const saved=await saveExportDraft({session,request:{...request,sourceIds},result,authorize,database,journalSources});
    return reply(res,saved.status==='STAGING_SAVED_REPORT'?201:422,saved);
   }
   if(req.method==='GET'){
    const output=await exportSavedReport({session,request:{...request,version:Number(url.searchParams.get('version')),format:url.searchParams.get('format')},
     authorize,readSavedRevision:database.readSavedRevision});
    return sendReport(res,output,{preview:url.searchParams.get('preview')==='1'});
   }
  }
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
  if(url.pathname==='/api/report'&&(Object.hasOwn(availableForms,formId)||working&&['PP741_APP2','PP1990_APP2','PP1990_APP3'].includes(formId))){
   const release=working&&['PP741_APP2','PP1990_APP2'].includes(formId)?url.searchParams.get('release'):null;
   if(release!==null&&!sessionId.test(release))throw blocked('INVALID_RELEASE_SCOPE',422);
   const reportRequest={organizationId,year,formId,reportId:release?formId+':'+release:formId,sourceIds:availableForms[formId]};
   if(req.method==='POST'){
    const {reports,reportSources,releaseReports,massReleaseReports,massReleaseChoices}=await context();
    const mass=formId==='PP741_APP2';
    const choices=mass?massReleaseReports:releaseReports;
    const releaseId=release??(mass&&massReleaseChoices?.length===1?massReleaseChoices[0].id:null);
    const selected=releaseId&&Object.hasOwn(choices,releaseId)?choices[releaseId]:null;
    if(releaseId)reportRequest.reportId=formId+':'+releaseId;
    const input=releaseId?selected?.input:reports[formId];
    if(!input)throw blocked('FORM_OUTSIDE_SCENARIO',422);
    if(working)reportRequest.sourceIds=selected?.sourceIds??reportSources[formId];
    const journalSources=working&&reportRequest.sourceIds?await reportJournalSources({pool,organizationId,year,
     operations:workingPeriod(state,year),sourceIds:reportRequest.sourceIds}):undefined;
    const saved=await savePreparedReport({session,request:reportRequest,authorize,database,journalSources,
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
    return sendReport(res,output,{preview:url.searchParams.get('preview')==='1'});
   }
  }
  throw blocked('NOT_FOUND',404);
 }catch(error){
  if(req.destroyed&&!req.complete||res.destroyed)return;
  const unavailable=!error.status&&databaseUnavailable(error);
  if(error.status===413)res.setHeader('Connection','close');
  if(unavailable)res.setHeader('Retry-After','5');
  const status=error.status??(unavailable?503:500);
  const reason=error.status?error.message:unavailable?'STAGING_DATABASE_UNAVAILABLE':'STAGING_SERVER_ERROR';
  if(!error.status)console.error(reason);
  if(!res.headersSent)reply(res,status,{reason});
  else res.destroy();
 }
});
const {values}=parseArgs({options:{port:{type:'string'},host:{type:'string'},strictPort:{type:'boolean'}}});
const host=values.host||process.env.MIRLEX_STAGING_BIND||'127.0.0.1';
if(!['127.0.0.1','0.0.0.0'].includes(host)||host==='0.0.0.0'&&!publicUrl)
 throw Error('LOCAL_STAGING_HOST_REQUIRED');
const port=Number(values.port||process.env.MIRLEX_STAGING_PORT||process.env.PORT||3000);
server.listen(port,host,()=>console.log('MIRLEX staging listening on '+host+':'+server.address().port));
