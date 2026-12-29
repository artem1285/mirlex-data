import {exactKgUnits} from '../core/journal-mass.mjs';
import calculationRates from '../data/pp1041.v2026-03-11.json' with {type:'json'};
import {calculationRegisterId,calculationSnapshot,calculationWorkbook,completeCalculation,saveCalculationRevision} from '../server/calculation-register.mjs';
import {draftXlsx} from '../core/draft-xlsx.mjs';
import {specializedTypes,exportSpecializedLedger} from '../server/specialized-accounting.mjs';
import {workingRopClassification,normalizeRopCode} from '../core/working-rop-classification.mjs';
import {build1991DeclaredBalance,build1991DeclaredTechnical,build1991DeclaredProduction} from '../core/pp1991-report.mjs';
import {build1486UnconfirmedDrafts,PP1486_TABLES} from '../core/pp1486-report.mjs';
import {build868Draft} from '../core/pp868-report.mjs';
import {reportingSources,reportJournalSources} from '../server/reporting-sources.mjs';
import {changeNomenclature,duplicatesJournalPayment,findDuplicateJournalPayment,insertJournalNomenclature,journalNomenclature,listNomenclature,saveNomenclature} from '../server/accounting-nomenclature.mjs';
import {parseActWord,parseOrganizationCard} from '../server/word-import-worker.mjs';
import {importBodyLimit,importFile,journalProof,journalTemplate,nomenclatureColumns,operationLabels as excelOperationLabels,readNomenclatureWorkbook,prepareJournalImport,saveJournalImport,WorkbookImportError} from '../server/work-file-import.mjs';
import {createOrganizationLookup} from '../server/dadata-organization.mjs';
import {duplicatesWorkingSource,needsGroup40Reclassification,workingSourceGuard} from '../core/pp1990-working-journal.mjs';
import {organizationErrors} from '../core/organization-requisites.mjs';
import {trainingFiles,trainingRegistry} from './training-files.mjs';
import {accountLinks,createMirlexAuth} from './mirlex-auth.mjs';
import {httpsStagingUrl} from './t123.mjs';
import http from 'node:http';
import {parseArgs} from 'node:util';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {demoAct,loadDemoActEvidence} from './act-example.mjs';
import {checkRegistryEvidence} from '../core/recycler-evidence.mjs';
import {snapshotDigest} from '../core/draft-revisions.mjs';
import {exportAct762Intake} from '../server/act762-intake-export.mjs';
import {ACT762_TSV_HEADER} from '../core/act762-intake.mjs';
import {previewStoredAct762,saveConfirmedAct762} from '../server/act762-workflow.mjs';
import {storeActOriginal,readActOriginal} from '../server/act-original-storage.mjs';
import {changeDocumentRegistry,documentMetadata,documentRegistryHistory,listDocumentRegistry,documentHead,documentKinds} from '../server/document-registry.mjs';
import {createReportDatabase} from '../server/report-database.mjs';
import {savePartialReport,savePreparedReport,saveExportDraft,saveDeclaredMaterialBalance,saveDeclaredTechnicalDossier,saveDeclaredProductionStatement,exportSavedReport} from '../server/report-workflow.mjs';
import {prepareProtectedReport,REPORT_TYPES} from '../core/protected-report-preparation.mjs';
import {partialReport,previewSchema,reportDeadline,reportPreviewMetrics} from '../core/report-preview.mjs';
import {renderPreparedReportPreview} from '../core/prepared-report-export.mjs';
import {print1990Or750Form,supports1990Or750Form} from '../core/pp1990-750-forms.mjs';
import {reviewedWorkingDocuments,isReviewedWorkingForm} from '../server/pp1990-working-documents.mjs';
import {loadWorkingEvidence} from '../server/pp1990-working-evidence.mjs';
import {loadWorkingPayments} from '../server/pp1990-working-payments.mjs';
import {activities,flags,canLinkSupply,findImportGoods,journalOperationLimit,workingProfile,findProductionGoods,normalizePackagingDetails,packagingMaterials,normalizeOperation,operationInputError,operationYear,validateSelections,workContext,workingPeriod} from './work-account.mjs';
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
await pool.query(await readFile(new URL('./document-registry.sql',import.meta.url),'utf8'));
await pool.query(await readFile(new URL('./accounting-nomenclature.sql',import.meta.url),'utf8'));
await pool.query(await readFile(new URL('./accounting-nomenclature-details.sql',import.meta.url),'utf8'));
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
 ['/','index.html','text/html'],['/auth-entry','auth-entry.html','text/html'],['/auth-entry.mjs','auth-entry.mjs','text/javascript'],['/app.mjs','app.mjs','text/javascript'],['/guide.mjs','guide.mjs','text/javascript'],['/organization-requisites.mjs','../core/organization-requisites.mjs','text/javascript'],['/pp868-fields.mjs','../core/pp868-fields.mjs','text/javascript'],['/report-deadlines.mjs','../core/report-deadlines.mjs','text/javascript'],['/journal-mass.mjs','../core/journal-mass.mjs','text/javascript'],['/style.css','style.css','text/css']
].map(async ([path,file,mime])=>[path,{mime,bytes:await readFile(new URL(file,import.meta.url))}])));
const organizationLookup=createOrganizationLookup(process.env.DADATA_API_KEY,fetch,code=>console.warn('DaData: '+code));
const profileFields={
 shortName:/^.{1,150}$/u,
 inn:/^(?:[0-9]{10}|[0-9]{12})$/,kpp:/^(?:[0-9]{9})?$/,ogrn:/^(?:[0-9]{13}|[0-9]{15})$/,
 legalForm:/^.{1,60}$/u,registrationDocument:/^.{1,150}$/u,okved:/^[0-9.]{2,12}$/,
 okpo:/^(?:[0-9]{8}|[0-9]{10})$/,okato:/^[0-9]{8,11}$/,oktmo:/^(?:[0-9]{8}|[0-9]{11})$/,phone:/^[+0-9 ()-]{5,30}$/,preparerPosition:/^.{1,150}$/u,
 email:/^.{1,150}$/u,address:/^.{1,250}$/u,preparerName:/^.{1,150}$/u,signerName:/^.{0,150}$/u,signerAuthority:/^.{0,250}$/u
};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const dateValue=value=>{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const date=new Date(value);
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
};
function exportSourceKind(source){
 if(!source)return null;
 return source.type==='packaging'||source.packagingGroup||source.packagingMark||source.packagingMaterial||
  source.code.includes('/')?'packaging':'goods';
}
function primaryDocumentRequisites(type,date){
 if((type!==undefined&&type!==''&&!documentKinds.includes(type))||
    (date!==undefined&&date!==''&&!dateValue(date)))
  throw blocked('INVALID_PRIMARY_DOCUMENT_REQUISITES',422);
 return {...(type?{primaryDocumentType:type}:{}),...(date?{primaryDocumentDate:date}:{})};
}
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
const accountActions=mirlexAuth?accountLinks(authOrigin,process.env.MIRLEX_CABINET2_REGISTER_URL,
 process.env.MIRLEX_CABINET2_RECOVERY_URL,key=>console.warn(key+': MIRLEX_ACCOUNT_LINK_INVALID')):[];
const accountLabels=['Регистрация','Восстановить пароль'];
const accountMarkup=accountActions.flatMap((url,index)=>url?
 ['<p><a target="_blank" rel="noopener noreferrer" href="'+url.replaceAll('&','&amp;').replaceAll('"','&quot;')+'">'+
 accountLabels[index]+'</a></p>']:[]).join('')+(accountActions.some(url=>!url)?
 '<p>Если нужная ссылка отсутствует, обратитесь к администратору MIRLEX.</p>':'');
const authCookie=authenticatedOnly&&publicUrl?'__Host-mirlex2_session':'mirlex2_session';
// Removal of an empty saved profile must not race a write based on that profile.
// Normal writes keep their existing optimistic concurrency and do not block each other.
const profileWrites=new Map();
function guardProfileRemoval(organizationId,removing){
 const scope=profileWrites.get(organizationId)??{writes:0,removing:false};
 if(scope.removing||removing&&scope.writes)throw blocked('STATE_CONFLICT',409);
 if(removing)scope.removing=true;else scope.writes++;
 profileWrites.set(organizationId,scope);
 return ()=>{
  if(removing)scope.removing=false;else scope.writes--;
  if(!scope.removing&&!scope.writes)profileWrites.delete(organizationId);
 };
}
// All existing Cabinet 2 dependent tables; deliberately include archives and all years.
const organizationDependents=[
 'mirlex2_operation_history','mirlex2_nomenclature','mirlex2_document_registry','mirlex2_act_original',
 'mirlex2_contract_revision','mirlex2_act_intake','mirlex2_report_revision','mirlex2_report_head',
 'mirlex2_pp1990_750_source','mirlex2_pp1990_750_snapshot'
];
async function removeEmptyOrganization(organizationId,version){
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  await client.query("SET LOCAL lock_timeout='2s'");
  // Lock the current profile; preserve its immutable authenticated scope, never delete related rows.
  const {rows:[saved]}=await client.query('select visited,version,operations from mirlex2_demo_scenario where organization_id=$1 for update',[organizationId]);
  if(!saved||!saved.visited||saved.version!==version)throw blocked('STATE_CONFLICT',409);
  await client.query('LOCK TABLE '+organizationDependents.join(', ')+' IN SHARE MODE');
  const {rows:[related]}=await client.query('select '+organizationDependents.map(table=>
   'exists(select 1 from '+table+' where organization_id=$1)').join(' or ')+' as linked',[organizationId]);
  if(saved.operations.length||related.linked)throw blocked('ORGANIZATION_HAS_LINKS',409);
  // Only reset the empty cabinet card; account/membership and every data table remain untouched.
  await client.query("update mirlex2_demo_scenario set name='',gross_kg='0',profile_details='{}'::jsonb,visited=false,version=version+1 where organization_id=$1",[organizationId]);
  await client.query('COMMIT');
 }catch(error){
  await client.query('ROLLBACK').catch(()=>{});
  if(error.code==='55P03'||error.code==='40P01')throw blocked('STATE_CONFLICT',409);
  throw error;
 }finally{client.release();}
}

const server=http.createServer({requestTimeout:30000,headersTimeout:10000},async(req,res)=>{
 let releaseProfileWrite;
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors "+frameAncestors);
 try{
  const url=new URL(req.url,'http://staging.local');
  // An installed HTTPS proxy must stay closed if the service restarts in staging mode.
  if(/^core\.mirlex\.pro(?::443)?$/i.test(req.headers.host??'')&&(!authenticatedOnly||!publicUrl))
   throw blocked('NOT_FOUND',404);
  if(url.pathname==='/healthz'&&req.method==='GET'){
   await pool.query('select 1 from mirlex2_demo_scenario limit 1');
   return reply(res,200,{status:'ok'});
  }
  if(url.pathname==='/auth-entry'&&(!authenticatedOnly||!publicUrl))throw blocked('NOT_FOUND',404);
  const asset=assets.get(url.pathname);
  let browser=req.headers.cookie?.match(/(?:^|;\s*)mirlex_demo=([^;]+)/)?.[1];
  if(asset&&req.method==='GET'){
   if(!authenticatedOnly&&url.pathname==='/'&&!sessionId.test(browser||'')){
    browser=randomUUID();res.setHeader('Set-Cookie','mirlex_demo='+browser+'; Path=/; HttpOnly; '+cookieProtection);
   }
   if(url.pathname==='/auth-entry')
    res.setHeader('Content-Security-Policy',res.getHeader('Content-Security-Policy')+"; form-action 'none'");
   res.writeHead(200,{'Content-Type':asset.mime+'; charset=utf-8','Cache-Control':'no-store'});
   if(url.pathname==='/auth-entry')return res.end(String(asset.bytes).replace('<!-- ACCOUNT_LINKS -->',()=>accountMarkup));
   return res.end(authenticatedOnly&&url.pathname==='/'?String(asset.bytes).replace(
    '<main id="mirlex-cabinet2">','<main id="mirlex-cabinet2" data-authenticated-only="true">')
    .replace('<!-- ACCOUNT_LINKS -->',()=>accountMarkup):asset.bytes);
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
  if(authenticatedOnly&&working&&url.pathname==='/api/session'&&req.method==='GET'){
   try{return reply(res,200,{authenticated:Boolean(await mirlexAuth.resolve(token))});}
   catch{throw blocked('MIRLEX_AUTH_UNAVAILABLE',503);}
  }
  if(!training&&working&&mirlexAuth&&url.pathname==='/api/session'&&req.method==='POST'){
   const data=await body(req);
   if(data?.logout===true){
    res.setHeader('Set-Cookie',authCookie+'=; Path=/; Max-Age=0; HttpOnly; '+cookieProtection);
    let revoked=false;
    try{revoked=await mirlexAuth.logout(token);}catch{}
    return reply(res,200,{authenticated:false,revoked});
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
  const removingOrganization=working&&url.pathname==='/api/state'&&req.method==='DELETE';
  if(removingOrganization&&req.headers['x-mirlex-organization']!==organizationId)
   throw blocked('ORGANIZATION_CONTEXT_CHANGED',409);
  if(working&&req.method!=='GET')releaseProfileWrite=guardProfileRemoval(organizationId,removingOrganization);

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
        and $4::text in ('PP1991_ROP_TECHNICAL','PP1991_SHARE_TECHNICAL')
      union
      select source_id from mirlex2_pp1990_750_source where organization_id=$1 and report_year=$3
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
  if(removingOrganization){
   const edit=await body(req);
   if(!Number.isSafeInteger(edit?.version))throw blocked('INVALID_INPUT');
   await removeEmptyOrganization(organizationId,edit.version);
   return reply(res,200,{removed:true});
  }

  const documentAuth=(_client,scope)=>authorize(scope);
  if(working&&url.pathname==='/api/packaging-materials'&&req.method==='GET'){
   return reply(res,200,{materials:packagingMaterials()});
  }
  if(working&&url.pathname==='/api/accounting-export'&&['GET','POST'].includes(req.method)){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   const register=url.searchParams.get('register');
   if(!['journal','nomenclature'].includes(register))throw blocked('INVALID_INPUT',422);
   let journal=workingPeriod(state,year);
   if(req.method==='POST'){
    const {ids}=(await body(req,512*1024))??{};
    const index=new Map(journal.map(item=>[item.id,item]));
    if(register!=='journal'||!Array.isArray(ids)||!ids.length||ids.length>journalOperationLimit||
       new Set(ids).size!==ids.length||ids.some(id=>!index.has(id)))throw blocked('INVALID_INPUT',422);
    journal=ids.map(id=>index.get(id));
   }
   const rows=register==='journal'?
    [['Дата','Тип','Наименование','Код','Маркировка упаковки','Количество','Реквизиты документа','Состояние'],
     ...journal.map(op=>[op.date,op.type,op.name,op.code,op.packagingMark??'',op.quantity,op.reference,op.archived?'Архив':'Действует'])]:
    [Object.values(nomenclatureColumns),
     ...(url.searchParams.get('template')==='1'?[]:await listNomenclature(pool,organizationId)).map(item=>[item.name,item.code,excelOperationLabels[item.type]??item.type,item.article??'',item.unitMassKg??'',item.details.characteristics??''])];
   const content=draftXlsx([{name:register==='journal'?'Журнал':'Номенклатура',rows}]);
   res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition':'attachment; filename="'+register+'-'+year+'.xlsx"','Cache-Control':'no-store'});
   return res.end(content);
  }
  if(working&&url.pathname==='/api/nomenclature-import'&&req.method==='POST'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   const payload=await body(req,importBodyLimit),file=importFile(payload,['xlsx']);
   if(!file)throw blocked('INVALID_NOMENCLATURE',422);
   let parsed;
   try{parsed=await readNomenclatureWorkbook(file.buffer,{mapping:payload.mapping,edits:payload.edits,withLayout:true});}
   catch(error){
    if(error instanceof WorkbookImportError)return reply(res,422,{reason:error.reason,...error.context});
    throw error;
   }
   const rows=[],seen=new Set();
   for(const {row,candidate} of parsed.rows){
    candidate.code=normalizeRopCode(candidate.type,candidate.code);
    const checked=await saveNomenclature(pool,organizationId,{...candidate,version:0},
     {uuid,activities,findProductionGoods,year,preview:true});
    const identity=JSON.stringify([candidate.type,candidate.code.trim().toUpperCase(),candidate.name.normalize('NFKC').trim().toLocaleLowerCase('ru').replace(/\s+/gu,' ')]);
    const reason=checked.reason??(seen.has(identity)?'DUPLICATE_NOMENCLATURE':undefined);
    if(!reason)seen.add(identity);
    const marked=candidate.code.includes('/');
    const classification=!reason?workingRopClassification({...candidate,code:marked?'':candidate.code,
     packagingMark:marked?candidate.code:''},year):undefined;
    rows.push({row,candidate,reason,classification});
   }
   return reply(res,200,{rows,layout:parsed.layout,issue:parsed.issue});
  }
  if(working&&url.pathname==='/api/nomenclature'&&req.method==='PUT'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   const edit=await body(req,512*1024);
   const {status,...result}=edit?.action?await changeNomenclature(pool,organizationId,edit,uuid):
    await saveNomenclature(pool,organizationId,edit,{uuid,activities,findProductionGoods,year,normalizePackagingDetails});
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
  if(working&&url.pathname==='/api/rop-classification'&&req.method==='POST'){
   const data=await body(req);
   if(!data||Object.values(data).some(value=>typeof value!=='string'||value.length>150))
    throw blocked('INVALID_INPUT',422);
   return reply(res,200,{classification:workingRopClassification(data,year)});
  }
  if(working&&url.pathname==='/api/journal-import-template'&&req.method==='GET'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition':'attachment; filename="mirlex-journal.xlsx"','Cache-Control':'no-store'});
   return res.end(journalTemplate());
  }
  if(working&&url.pathname==='/api/specialized-ledger'&&['GET','POST'].includes(req.method)){
   const scope=url.searchParams.get('scope'),types=Object.hasOwn(specializedTypes,scope)?specializedTypes[scope]:null;
   if(!types)throw blocked('INVALID_INPUT',422);
   const explicit=req.method==='POST';
   const ids=explicit?(await body(req,512*1024))?.ids:url.searchParams.get('ids')?.split(',');
   if(explicit&&(!Array.isArray(ids)||!ids.length||ids.length>journalOperationLimit||
      ids.some(id=>typeof id!=='string'||!uuid.test(id))||new Set(ids).size!==ids.length))
    throw blocked('INVALID_INPUT',422);
   const selected=ids?new Set(ids):null;
   const operations=workingPeriod(state,year).filter(op=>types.includes(op.type)&&(!selected||selected.has(op.id)));
   if(selected&&operations.length!==selected.size)throw blocked('INVALID_INPUT',422);
   res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition':'attachment; filename="mirlex-'+scope+'-'+year+'.xlsx"','Cache-Control':'no-store'});
   return res.end(exportSpecializedLedger(operations));
  }
  if(working&&url.pathname==='/api/journal-import'&&req.method==='POST'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   const data=await body(req,importBodyLimit);
   const file=importFile(data,['xlsx']);
   if(!file)throw blocked('INVALID_JOURNAL_FILE',422);
   const {mapping={},edits={}}=data;
   if([mapping,edits].some(value=>!value||Array.isArray(value)||typeof value!=='object')||
     Object.keys(mapping).length>12||Object.keys(edits).length>500||
     Object.values(mapping).some(value=>!value||typeof value!=='object'||!value.columns||Array.isArray(value.columns)||typeof value.columns!=='object'))
    throw blocked('INVALID_JOURNAL_MAPPING',422);
   const scope=url.searchParams.get('scope');
   if(scope!==null&&!Object.hasOwn(specializedTypes,scope))throw blocked('INVALID_INPUT',422);
   const types=scope?specializedTypes[scope]:null;
   const layouts=[];
   const proof=journalProof(file,organizationId,year,state.version,mapping,edits,scope);
   if(data.proof!==undefined&&data.proof!==proof)throw blocked('STATE_CONFLICT',409);
   const profile=workingProfile(organizationId,state);
   let rows;
   try{rows=await prepareJournalImport(file.buffer,{profile,operations:state.operations,year,operationYear,normalizeOperation,operationInputError,mapping,edits,layouts});}
   catch(error){
    if(error instanceof WorkbookImportError)return reply(res,422,{reason:error.reason,...error.context});
    throw blocked('INVALID_JOURNAL_FILE',422);
   }
   if(types)for(const row of rows){
    if(row.operation&&!types.includes(row.operation.type)){
     delete row.operation;
     row.error='Вид операции не относится к этой вкладке.';
    }
   }
   const valid=rows.filter(row=>row.operation).length;
   const invalid=rows.filter(row=>row.input&&!row.operation).length;
   const unreadSheets=rows.filter(row=>!row.input).length;
   const ready=valid>0&&!invalid&&!unreadSheets&&state.operations.length+valid<=journalOperationLimit;
   if(data.proof===undefined)return reply(res,200,{rows,layouts,proof:ready?proof:null,selectionProof:valid>0&&!unreadSheets?proof:null,summary:{valid,invalid,unreadSheets},
    issue:!rows.length?'В книге нет строк операций.':state.operations.length+valid>journalOperationLimit?'Превышен лимит журнала в '+journalOperationLimit+' операций.':null});
   if(data.selectedRows!==undefined){
    const selected=data.selectedRows;
    if(!Array.isArray(selected)||!selected.length||selected.length>rows.length||
       new Set(selected).size!==selected.length||selected.some(index=>!Number.isSafeInteger(index)||index<0||index>=rows.length||!rows[index].operation)||unreadSheets||
       state.operations.length+selected.length>journalOperationLimit)throw blocked('INVALID_JOURNAL_FILE',422);
    rows=selected.map(index=>rows[index]);
   }else if(!ready)throw blocked('INVALID_JOURNAL_FILE',422);
   if(!await authorize({organizationId,year,subjectId:session.subjectId,permission:'rop:document:write'}))
    throw blocked('FORBIDDEN',403);
   const count=await saveJournalImport(pool,{organizationId,year,version:state.version,subjectId:session.subjectId,file,rows});
   if(count!==rows.length)throw blocked('STATE_CONFLICT',409);
   return reply(res,200,{count});
  }
  if(working&&url.pathname==='/api/document-registry'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   if(req.method==='GET'){
    if(await documentAuth(null,{organizationId,year,subjectId:session.subjectId,permission:'rop:document:read'})!==true)throw blocked('FORBIDDEN',403);
    const id=url.searchParams.get('id');
    return reply(res,200,id?await documentRegistryHistory(pool,organizationId,year,id):{documents:await listDocumentRegistry(pool,organizationId,year)});
   }
   if(req.method==='PUT')return reply(res,200,await changeDocumentRegistry({pool,organizationId,year,edit:await body(req,512*1024),authorize:documentAuth,session}));
  }
  if(working&&url.pathname==='/api/document'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   if(req.method==='POST'){
    const data=await body(req,3*1024*1024);
    if(typeof data?.file!=='string'||!data.file.length||data.file.length>4*Math.ceil(2*1024*1024/3)||
       !/^[A-Za-z0-9+/]+={0,2}$/.test(data.file))throw blocked('INVALID_INPUT');
    const bytes=Buffer.from(data.file,'base64');
    if(bytes.length>2*1024*1024)throw blocked('INPUT_TOO_LARGE',413);
    const metadata=data.metadata===undefined?undefined:documentMetadata(data.metadata,{partial:Boolean(data.documentId)});
    if(data.metadata!==undefined&&!metadata||data.documentId!==undefined&&(!metadata||!uuid.test(data.documentId)||!Number.isSafeInteger(data.expectedVersion)||data.expectedVersion<1||!Number.isSafeInteger(data.expectedRevision)||data.expectedRevision<0)||
       data.uploadToken!==undefined&&!uuid.test(data.uploadToken)||data.separateReason!==undefined&&(typeof data.separateReason!=='string'||!data.separateReason.trim()||data.separateReason.length>250))throw blocked('INVALID_DOCUMENT_METADATA',422);
    const result=await storeActOriginal({pool,session,authorize:documentAuth,bytes,
     request:{organizationId,year,fileName:data.fileName,mimeType:data.mimeType,reuseIdentical:true,
      ...(metadata?{registry:{metadata,expectedRevision:data.expectedRevision,separateReason:data.separateReason?.trim(),uploadToken:data.uploadToken}}:{}),
      ...(data.documentId?{documentId:data.documentId,expectedVersion:data.expectedVersion}:{})}});
    return reply(res,result.status==='BLOCKED'?result.reason==='DUPLICATE_DOCUMENT'||result.reason==='DOCUMENT_VERSION_CONFLICT'?409:422:201,result);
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
  const contracts=async(includeArchived=false)=> (await pool.query(`select distinct on (contract_id)
    contract_id as id,version,snapshot from mirlex2_contract_revision
    where organization_id=$1 order by contract_id,version desc`,[organizationId])).rows.filter(row=>includeArchived||!row.snapshot.archived);
  const contractVersion=async (id,version)=> (await pool.query(`select contract_id as id,version,snapshot
    from mirlex2_contract_revision where organization_id=$1 and contract_id=$2 and version=$3`,
   [organizationId,id,version])).rows[0];
  if(working&&url.pathname==='/api/contract'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   if(req.method==='GET'){
    const id=url.searchParams.get('id');
    if(!id)return reply(res,200,{contracts:await contracts(url.searchParams.get('includeArchived')==='1')});
    if(!uuid.test(id))throw blocked('CONTRACT_NOT_FOUND',404);
    const result=await pool.query(`select contract_id as id,version,snapshot,created_at
     from mirlex2_contract_revision where organization_id=$1 and contract_id=$2 order by version desc`,[organizationId,id]);
    if(!result.rowCount)throw blocked('CONTRACT_NOT_FOUND',404);
    return reply(res,200,{history:result.rows});
   }
   if(req.method==='PUT'){
    const edit=await body(req);
    if(['archive','restore'].includes(edit?.action)){
     if(!uuid.test(edit.id??'')||!Number.isSafeInteger(edit.version)||edit.version<1)throw blocked('INVALID_CONTRACT',422);
     const previous=(await contracts(true)).find(row=>row.id===edit.id);
     if(!previous||previous.version!==edit.version||Boolean(previous.snapshot.archived)!==(edit.action==='restore'))throw blocked('STATE_CONFLICT',409);
     if(edit.action==='archive'&&(state.operations.some(op=>!op.archived&&op.contract?.id===edit.id)||
        (await pool.query(`select 1 from mirlex2_act_intake where organization_id=$1 and snapshot::text like '%'||$2||'%' limit 1`,[organizationId,edit.id])).rowCount))throw blocked('CONTRACT_HAS_LINKS',409);
     const result=await pool.query(`insert into mirlex2_contract_revision(organization_id,contract_id,version,snapshot)
      values($1,$2,$3,$4::jsonb) on conflict do nothing returning contract_id as id,version,snapshot`,
      [organizationId,edit.id,edit.version+1,JSON.stringify({...previous.snapshot,archived:edit.action==='archive'})]);
     if(!result.rowCount)throw blocked('STATE_CONFLICT',409);
     return reply(res,200,result.rows[0]);
    }
    const snapshot=contractSnapshot(edit);
    if(!snapshot||!Number.isSafeInteger(edit.version)||edit.version<0||edit.version>=2147483647||
       (edit.id==null?edit.version!==0:!uuid.test(edit.id)||edit.version===0))throw blocked('INVALID_CONTRACT',422);
    const id=edit.id??randomUUID();
    const previous=edit.id!=null?await contractVersion(id,edit.version):null;
    if(edit.id!=null&&!previous)throw blocked('CONTRACT_NOT_FOUND',404);
    if(previous?.snapshot.archived)throw blocked('CONTRACT_ARCHIVED',422);
    if(edit.documentId===undefined&&previous?.snapshot.original)snapshot.original=previous.snapshot.original;
    if(edit.documentId){
     const documentVersion=edit.documentVersion??1;
     if(!uuid.test(edit.documentId))throw blocked('DOCUMENT_NOT_FOUND',404);
     const document=await documentHead(pool,organizationId,year,edit.documentId);
     if(!document||document.snapshot.archived||!Number.isSafeInteger(documentVersion)||documentVersion<1)throw blocked('DOCUMENT_NOT_FOUND',404);
     const result=await readActOriginal({pool,session,authorize:documentAuth,
      request:{organizationId,year,documentId:edit.documentId,version:documentVersion}});
     if(result.status!=='STAGING_ORIGINAL_READ')throw blocked('DOCUMENT_NOT_FOUND',404);
     snapshot.original={id:result.original.documentId,version:documentVersion,year,sha256:result.original.sha256};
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
  const validPackagingParent=(child,parent)=>Boolean(parent&&parent.id!==child.id&&!parent.archived&&
   !parent.packagingParentId&&parent.packagingStatus!=='none'&&parent.date===child.date&&
   (child.packagingGroup&&child.type===parent.type&&/^\d{10}$/.test(parent.code)||
    child.type==='packaging'&&parent.type==='production'));
  if(working&&url.pathname==='/api/journal-status'&&req.method==='PUT'){
   const edit=await body(req,512*1024);
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   if(edit?.version!==state.version)throw blocked('STATE_CONFLICT',409);
   const actions=['archive','restore','clear','edit-requisites','hide-archived'];
   if(!actions.includes(edit.action)||
      (edit.action==='clear'?edit.ids!==undefined:!Array.isArray(edit.ids)||!edit.ids.length||
       edit.ids.length>journalOperationLimit||!edit.ids.every(id=>typeof id==='string'&&uuid.test(id))))
    throw blocked('INVALID_INPUT',422);
   const period=workingPeriod(state,year), restoring=edit.action==='restore',hiding=edit.action==='hide-archived';
   const ids=new Set(edit.ids??[]);
   const affected=period.filter(op=>(edit.action==='clear'||ids.has(op.id))&&Boolean(op.archived)===(restoring||hiding));
   if(edit.action!=='clear'&&affected.length!==ids.size)throw blocked('STATE_CONFLICT',409);
   const editing=edit.action==='edit-requisites';
   const requisites=editing?primaryDocumentRequisites(edit.primaryDocumentType,edit.primaryDocumentDate):null;
   if(editing&&!Object.keys(requisites).length)throw blocked('INVALID_PRIMARY_DOCUMENT_REQUISITES',422);
   if(hiding&&affected.some(op=>!['production','packaging','eaeu','nonEaeu','payment','export'].includes(op.type)))
    throw blocked('INVALID_INPUT',422);
   const changes=new Map(affected.map(op=>{
    if(hiding)return [op.id,{...op,archiveCleared:true}];
    if(editing)return [op.id,{...op,...requisites}];
    const record={...op,archived:!restoring};
    if(restoring)delete record.archiveCleared;
    return [op.id,record];
   }));
   const nextPeriod=new Map(period.map(op=>[op.id,changes.get(op.id)??op]));
   for(const entry of nextPeriod.values()){
    const parentId=entry.packagingParentId;
    if(entry.archived||!parentId||!changes.has(entry.id)&&!changes.has(parentId))continue;
    if(!validPackagingParent(entry,nextPeriod.get(parentId)))
     throw blocked(restoring?'INVALID_PACKAGING_PARENT':'PACKAGING_HAS_LINKED_ROWS',422);
   }
   if(restoring){
    const actIds=[...new Set(affected.filter(op=>op.recyclingAct).map(op=>op.recyclingAct.id))];
    if(actIds.length){
     const {rows}=await pool.query(`select distinct on (act_id) act_id,snapshot->>'archived' as archived
      from mirlex2_act_intake where organization_id=$1 and act_id=any($2::text[])
       and snapshot#>>'{act,reportingYear}'=$3 order by act_id,version desc`,[organizationId,actIds,String(year)]);
     if(rows.length!==actIds.length||rows.some(item=>item.archived==='true'))throw blocked('ACT_DRAFT_NOT_FOUND',422);
    }
    for(const entry of changes.values()){
     if(entry.type!=='export'||!entry.sourceOperationId)continue;
     const source=nextPeriod.get(entry.sourceOperationId);
     const used=[...nextPeriod.values()].filter(op=>!op.archived&&op.type==='export'&&op.sourceOperationId===entry.sourceOperationId)
      .reduce((sum,op)=>sum+exactKgUnits(op.quantity),0n);
     if(!source||source.archived||used>exactKgUnits(source.quantity))throw blocked('EXPORT_SOURCE_MASS_EXCEEDED',422);
    }
    const guard=workingSourceGuard(period);
    const payments=state.operations.filter(op=>op.type==='payment'&&!op.archived);
    for(const entry of changes.values()){
     if(duplicatesJournalPayment(entry,payments))throw blocked('DUPLICATE_PAYMENT',422);
     if(guard(entry))throw blocked('DUPLICATE_OPERATION_LINE',422);
     if(entry.type==='payment')payments.push(entry);
    }
   }
   if(changes.size){
    const operations=state.operations.map(op=>changes.get(op.id)??op);
    const result=await pool.query(`with updated as (
     update mirlex2_demo_scenario set operations=$2::jsonb,version=version+1 where organization_id=$1 and version=$3 returning version
    ) insert into mirlex2_operation_history(organization_id,operation_id,version,snapshot)
     select $1,(entry->>'id')::uuid,updated.version,entry from updated cross join jsonb_array_elements($4::jsonb) entry`,
    [organizationId,JSON.stringify(operations),edit.version,JSON.stringify([...changes.values()])]);
    if(result.rowCount!==changes.size)throw blocked('STATE_CONFLICT',409);
    state=await loadState();
   }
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
   const op=edit.archive===true?{...existing,archived:true}:normalizeOperation({...edit,...(edit.importDate===undefined&&['eaeu','nonEaeu'].includes(edit.type)&&existing?.importDate?{importDate:existing.importDate}:{})},profile,year);
   if(!op)return reply(res,422,{reason:'INVALID_OPERATION',detail:operationInputError(edit,profile,year)});
   if(existing&&edit.archive!==true&&needsGroup40Reclassification(existing)&&
      needsGroup40Reclassification({...op,ropStatus:undefined})&&edit.reclassifyGroup40!==true){
    if(existing.ropStatus)op.ropStatus=existing.ropStatus;
    else delete op.ropStatus;
   }
   const id=existing?.id??randomUUID();
   const period=workingPeriod(state,year);
   const children=period.filter(item=>item.packagingParentId===id&&!item.archived);
   if(edit.archive===true&&children.length)throw blocked('PACKAGING_HAS_LINKED_ROWS',422);
   if(edit.archive!==true){
    const packagingDefaults={...existing,actualMarking:existing?.actualMarkingRaw??existing?.actualMarking,packagingGroup:existing?.packagingGroup??existing?.packagingMaterial?.group,
     materialReference:existing?.packagingMaterial?.reference};
    const details=Object.fromEntries(['packagingGroup','actualMarking','packagingStatus','packagingParentId','materialReference'].map(key=>
     [key,edit[key]===undefined?packagingDefaults[key]:edit[key]]));
    if(!normalizePackagingDetails(details,op))throw blocked('PACKAGING_MARKING_CONFLICT',422);
    if(children.some(child=>!validPackagingParent(child,{...op,id,packagingParentId:details.packagingParentId})))
     throw blocked('PACKAGING_HAS_LINKED_ROWS',422);
    if(details.packagingParentId){
     const parent=period.find(item=>item.id===details.packagingParentId);
     if(!validPackagingParent({...op,id},parent))
      throw blocked('INVALID_PACKAGING_PARENT',422);
     op.packagingParentId=parent.id;
    }
   }
   if(edit.archive!==true&&edit.documentId){
    if(!uuid.test(edit.documentId))throw blocked('DOCUMENT_NOT_FOUND',404);
    const registryHead=await documentHead(pool,organizationId,year,edit.documentId);
    const documentVersion=edit.documentVersion??(existing?.documentId===edit.documentId?existing.documentVersion??1:1);
    if(!Number.isSafeInteger(documentVersion)||documentVersion<1||documentVersion>2147483647)throw blocked('DOCUMENT_NOT_FOUND',404);
    if(registryHead?.snapshot.archived&&(existing?.documentId!==edit.documentId||(existing?.documentVersion??1)!==documentVersion))throw blocked('DOCUMENT_ARCHIVED',422);
    const doc=await readActOriginal({pool,session,authorize:documentAuth,
     request:{organizationId,year,documentId:edit.documentId,version:documentVersion}});
    if(doc.status!=='STAGING_ORIGINAL_READ')throw blocked('DOCUMENT_NOT_FOUND',404);
    op.documentId=doc.original.documentId;
    if(documentVersion>1)op.documentVersion=documentVersion;
   }
   if(edit.archive!==true&&op.type==='nonEaeu'){
    if(edit.securityOriginal===undefined&&existing?.securityOriginal)op.securityOriginal=existing.securityOriginal;
    if(edit.securityOriginal!=null){
     const {id:documentId,version}=edit.securityOriginal;
     if(!uuid.test(documentId??'')||!Number.isSafeInteger(version)||version<1||version>2147483647)
      throw blocked('DOCUMENT_NOT_FOUND',404);
     const doc=await readActOriginal({pool,session,authorize:documentAuth,request:{organizationId,year,documentId,version}});
     if(doc.status!=='STAGING_ORIGINAL_READ')throw blocked('DOCUMENT_NOT_FOUND',404);
     op.securityOriginal={id:doc.original.documentId,version:Number(doc.original.version)};
    }
   }
   if(edit.archive!==true&&op.type==='recycling'){
    const actLink=edit.recyclingAct===undefined?existing?.recyclingAct:edit.recyclingAct;
    if(actLink!=null){
     const {id:actId,version}=actLink;
     if(!/^[a-f0-9]{64}$/.test(actId??'')||!Number.isSafeInteger(version)||version<1||version>2147483647)
      throw blocked('ACT_DRAFT_NOT_FOUND',404);
     const {rows:[saved]}=await pool.query(`select snapshot->'act' as act from mirlex2_act_intake
      where organization_id=$1 and snapshot#>>'{act,reportingYear}'=$2 and act_id=$3 and version=$4
       and coalesce((select latest.snapshot->>'archived' from mirlex2_act_intake latest
        where latest.organization_id=$1 and latest.act_id=$3 order by latest.version desc limit 1),'false')<>'true'
       and coalesce(snapshot->>'archived','false')<>'true'`,
     [organizationId,String(year),actId,version]);
     if(!saved)throw blocked('ACT_DRAFT_NOT_FOUND',404);
     if(op.date<saved.act.periodStart||op.date>saved.act.periodEnd)throw blocked('ACT_OPERATION_PERIOD_CONFLICT',422);
     op.recyclingAct={id:actId,version,number:saved.act.actNumber};
    }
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
    if(!(existing?.contract?.id===contract.id&&existing.contract.version===contract.version)&&
       !(await contracts()).some(row=>row.id===contract.id))throw blocked('CONTRACT_ARCHIVED',422);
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
    if(existing.workbookSource)op.workbookSource=existing.workbookSource;
    if(existing.sourceLine)op.sourceLine=existing.sourceLine;
    else delete op.sourceLine;
   }
   if(edit.archive!==true&&op.type==='export'){
    for(const [key,max] of [['destinationCountry',80],['exportThirdParty',150]]){
     const value=edit[key]??existing?.[key];
     if(value!=null&&(typeof value!=='string'||value.trim().length>max||/[\p{Cc}]/u.test(value)))
      throw blocked('INVALID_EXPORT_DETAILS',422);
     if(value?.trim())op[key]=value.trim();
    }
    const kind=edit.exportKind??existing?.exportKind;
    if(kind&&!['goods','packaging'].includes(kind))throw blocked('INVALID_EXPORT_DETAILS',422);
    const source=period.find(item=>item.id===op.sourceOperationId);
    if(source){
     const expected=exportSourceKind(source);
     if(kind&&kind!==expected)throw blocked('INVALID_EXPORT_DETAILS',422);
     const used=period.filter(item=>item.id!==id&&!item.archived&&item.type==='export'&&item.sourceOperationId===source.id)
      .reduce((sum,item)=>sum+exactKgUnits(item.quantity),0n);
     if(used+exactKgUnits(op.quantity)>exactKgUnits(source.quantity))throw blocked('EXPORT_SOURCE_MASS_EXCEEDED',422);
     op.exportKind=expected;
    }else if(kind)op.exportKind=kind;
   }
   if(edit.archive!==true)Object.assign(op,primaryDocumentRequisites(
    edit.primaryDocumentType??existing?.primaryDocumentType,edit.primaryDocumentDate??existing?.primaryDocumentDate));
   const snapshot={...op,id};
   const paymentDuplicate=findDuplicateJournalPayment(snapshot,state.operations);
   if(paymentDuplicate){
    const existingIds=period.some(operation=>operation.id===paymentDuplicate.id)?[paymentDuplicate.id]:[];
    return reply(res,422,{reason:'DUPLICATE_PAYMENT',existingIds});
   }
   if(!snapshot.archived&&duplicatesWorkingSource(snapshot,period)){
    const existingIds=period.filter(item=>item.id!==id&&duplicatesWorkingSource(snapshot,[item]))
     .slice(0,20).map(item=>item.id);
    return reply(res,422,{reason:'DUPLICATE_OPERATION_LINE',existingIds});
   }
   if(edit.archive!==true){
    const sameLine=existing?.sourceLine===snapshot.sourceLine&&
     existing?.reference===snapshot.reference&&existing?.documentId===snapshot.documentId;
    const reason=edit.distinctOperationReason??(sameLine?existing?.distinctOperationReason:undefined);
    if(reason!==undefined){
     if(!snapshot.sourceLine||typeof reason!=='string'||!reason.trim()||reason.trim().length>250||/[\p{Cc}]/u.test(reason))
      return reply(res,422,{reason:'INVALID_DISTINCT_OPERATION_REASON'});
     snapshot.distinctOperationReason=reason.trim();
    }
   }
   const batch=[snapshot];
   if(edit.packagingRows!==undefined){
    const rows=edit.packagingRows;
    if(existing||!Array.isArray(rows)||!rows.length||rows.length>41||op.packagingParentId||
       op.packagingStatus==='none'||op.packagingGroup||op.packagingMark||
       !['production','eaeu','nonEaeu'].includes(op.type))
     throw blocked('INVALID_PACKAGING_PARENT',422);
    const guard=workingSourceGuard([...period,snapshot]);
    const type=op.type==='production'?'packaging':op.type;
    const materials=packagingMaterials(),usedMaterials=new Set();
    for(const row of rows){
     if(!row||typeof row!=='object'||Array.isArray(row)||!Number.isInteger(row.materialIndex))
      throw blocked('PACKAGING_MARKING_CONFLICT',422);
     const material=materials[row.materialIndex];
     if(!material||material.name!==row.materialName||material.group!==row.materialGroup||usedMaterials.has(row.materialIndex))
      throw blocked('PACKAGING_MARKING_CONFLICT',422);
     usedMaterials.add(row.materialIndex);
     const child=normalizeOperation({type,name:material.name,date:op.date,reference:op.reference,
      quantity:row.quantity,code:type==='packaging'?row.code:'',
      ...(type==='packaging'?{}:{packagingMark:row.referenceMarking})},profile,year);
     if(!child||!normalizePackagingDetails({packagingGroup:material.group,actualMarking:row.actualMarking,
       materialReference:row.referenceMarking},child)||child.packagingMaterial.name!==material.name)
      throw blocked('PACKAGING_MARKING_CONFLICT',422);
     const linked={...child,id:randomUUID(),packagingParentId:id,
      ...(snapshot.documentId?{documentId:snapshot.documentId,...(snapshot.documentVersion?{documentVersion:snapshot.documentVersion}:{})}:{}),
      ...(snapshot.primaryDocumentType?{primaryDocumentType:snapshot.primaryDocumentType}:{}),
      ...(snapshot.primaryDocumentDate?{primaryDocumentDate:snapshot.primaryDocumentDate}:{}),...(snapshot.contract?{contract:snapshot.contract}:{})};
     if(!validPackagingParent(linked,snapshot))throw blocked('INVALID_PACKAGING_PARENT',422);
     if(guard(linked))throw blocked('DUPLICATE_OPERATION_LINE',422);
     batch.push(linked);
    }
   }
   const operations=existing?state.operations.map(item=>item.id===id?snapshot:item):[...state.operations,...batch];
   if(operations.length>journalOperationLimit)throw blocked('OPERATIONS_LIMIT',422);
   const result=await pool.query(`with updated as (
    update mirlex2_demo_scenario set operations=$2::jsonb,version=version+1 where organization_id=$1 and version=$3 returning version
   ), positions as (
    ${insertJournalNomenclature('$5')}
   ) insert into mirlex2_operation_history(organization_id,operation_id,version,snapshot)
     select $1,(entry->>'id')::uuid,version,entry from updated cross join jsonb_array_elements($4::jsonb) as entry`,
    [organizationId,JSON.stringify(operations),edit.version,JSON.stringify(batch),
     JSON.stringify(journalNomenclature(existing?[]:batch))]);
   if(result.rowCount!==batch.length)throw blocked('STATE_CONFLICT',409);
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
    if(!Array.isArray(profile.activities)||!profile.activities.length)fields.activities='Выберите хотя бы один вид деятельности.';
    if(profile.flags?.includes('secondary')&&!profile.activities?.some(item=>item==='production'||item==='packaging'))
     fields.flags='Вторичное сырьё доступно при производстве товаров или упаковки.';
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
      productKey:source?.id,productName:source?.name,productOkpd2:source?.code,...(procedure==='ROP'?{ropBaseMassKg:source?.quantity}:{})};
    });
    const result=build1991DeclaredBalance({procedure,organizationId,year,organization:reportingProfile,rows});
    const sourceIds=[...new Set(entries.flatMap(op=>[op.id,op.sourceOperationId]).filter(Boolean))];
    return [formId,{result,sourceIds}];
   }));
  };
  let nomenclatureCache;
  const report868=async()=>{
   const nomenclature=await (nomenclatureCache??=listNomenclature(pool,organizationId,{includeArchived:true}));
   const input={organizationId,year,organization:reportingProfile,operations:scopedOperations,nomenclature,asOf:new Date().toISOString().slice(0,10),serverEvidenceVerified:true};
   return Object.fromEntries([4,5].map(appendix=>['PP868_APP'+appendix,{input,result:build868Draft({...input,appendix})}]));
  };
  const context=async()=>{
   if(!working)return scenarioContext(organizationId,kind,state);
   const scope={pool,organizationId,year,operations:workingPeriod(state,year)};
   const [payments,evidence]=await Promise.all([loadWorkingPayments(scope),loadWorkingEvidence(scope)]);
   const context=workContext(organizationId,state,payments,evidence,year);
   const journalById=new Map(scope.operations.map(operation=>[operation.id,operation]));
   const exportCategories=Object.fromEntries(scope.operations.filter(operation=>operation.type==='export').map(operation=>
    [operation.id,exportSourceKind(journalById.get(operation.sourceOperationId))??operation.exportKind??null]));
   const verifiedExports={};
   if(Array.isArray(evidence.evidence?.positions)){
    const evidenceIds=new Set(evidence.evidence.sourceIds);
    const calculated=new Map(context.calculation.positions?.map(row=>[row.id,row]));
    const exportsByReference=new Map(), linksByOperation=new Map();
    for(const operation of scope.operations){
     if(operation.type!=='export'||operation.archived||!evidenceIds.has(operation.id))continue;
     const key=JSON.stringify([operation.reference,operation.sourceOperationId]);
     const matching=exportsByReference.get(key)??[];
     matching.push(operation);
     exportsByReference.set(key,matching);
    }
    for(const evidencePosition of evidence.evidence.positions){
     const proof=evidencePosition?.export;
     const position=calculated.get(evidencePosition?.rowId);
     if(!position||proof?.verified!==true||position.exportKg!==proof.kg)continue;
     const matches=position.sourceIds.flatMap(id=>exportsByReference.get(JSON.stringify([proof.reference,id]))??[]);
     if(matches.length!==1||exactKgUnits(proof.kg)>exactKgUnits(matches[0].quantity))continue;
     const {id,sourceOperationId}=matches[0];
     const links=linksByOperation.get(id)??[];
     links.push({sourceOperationId,group:position.group,kg:proof.kg});
     linksByOperation.set(id,links);
    }
    for(const [id,links] of linksByOperation)if(links.length===1)verifiedExports[id]=links[0];
   }
   if(['/api/state','/api/operation','/api/journal-status','/api/report','/api/report-preview'].includes(url.pathname)){
    for(const [form,{input,result}] of Object.entries(await report868()))if(result.status==='STAGING_REPORT_DRAFT'){
     context.reports[form]=input;context.reportSources[form]=result.sourceIds;
    }
   }
   return {...context,exportCategories,verifiedExports,confirmedPaymentIds:context.calculation.paymentBalance?.status==='RECONCILED'?
    [...new Set(payments.filter(item=>item.verified===true&&item.accountingReconciled===true).map(item=>item.operationId))]:[]};
  };
  if(working&&url.pathname==='/api/calculation'&&['GET','POST'].includes(req.method)){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   const scope={organizationId,year,reportId:calculationRegisterId,subjectId:session.subjectId};
   const version=url.searchParams.get('version');
   let model;
   if(version!==null){
    if(req.method!=='GET'||!/^\d+$/.test(version)||!Number.isSafeInteger(Number(version))||Number(version)<1)throw blocked('INVALID_INPUT',422);
    const saved=await database.readSavedRevision({...scope,version:Number(version)});
    if(!saved)throw blocked('REPORT_NOT_FOUND',404);
    model=JSON.parse(saved.prepared.snapshot);
   }else{
    const snapshot=calculationSnapshot(await context(),workingPeriod(state,year),year);
    model=snapshot.model;
    if(req.method==='POST'){
     const input=await body(req);
     if(!Number.isSafeInteger(input?.version)||input.version<0||typeof input.digest!=='string')throw blocked('INVALID_INPUT',422);
     const {status,...result}=await saveCalculationRevision(database,scope,snapshot,input.version,input.digest);
     return reply(res,status,result);
    }
   }
   if(!completeCalculation(model))throw blocked('CALCULATION_INCOMPLETE',422);
   if(url.searchParams.get('format')==='xlsx'){
    res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
     'Content-Disposition':'attachment; filename="mirlex-calculation-'+year+(version?'-v'+version:'')+'.xlsx"','Cache-Control':'no-store'});
    return res.end(calculationWorkbook(model));
   }
   return reply(res,200,model);
  }
  if((url.pathname==='/api/state'&&['GET','PUT'].includes(req.method))||(working&&['/api/operation','/api/journal-status'].includes(url.pathname)&&req.method==='PUT')){
   const {profile,record,records,calculation,reports,totals,releaseQuotes,releaseChoices,massReleaseChoices,operationScope,massByKind,confirmedPaymentIds,verifiedExports,exportCategories}=await context();
   const {rows:history}=await pool.query(`select report_id,version,created_at,
    case when split_part(report_id,':',1) in ('PP741_APP2','PP1990_APP2') then body#>>'{journalSources,0,reference}' end as shipment_reference
    from mirlex2_report_revision where organization_id=$1 and report_year=$2 order by created_at desc,version desc`,[organizationId,year]);
   const documentRegistry=working?await listDocumentRegistry(pool,organizationId,year):[];
   const archivedDocuments=new Set(documentRegistry.filter(item=>item.archived).map(item=>item.id));
   const documents=working?(await pool.query(`select document_id as id,file_name as name,mime_type as mime,version,sha256
    from mirlex2_act_original where organization_id=$1 and report_year=$2 order by (version=1) desc,created_at desc`,[organizationId,year])).rows.filter(item=>!archivedDocuments.has(item.id)):[];
   const approved=reviewed?await reviewed.available(releaseQuotes):{sources:{},choices:{}};
   const materialForms=working?Object.entries(materialDrafts()).filter(([,v])=>v.result.status==='STAGING_DECLARED_MATERIAL_BALANCE').map(([key])=>key):[];
   const exportForms=working?Object.entries(exportDrafts()).filter(([,v])=>v.result.status==='STAGING_UNCONFIRMED_EXPORT_DRAFTS').map(([key])=>key):[];
   const journalRop={};
   if(working)for(const item of scopedOperations){
    if(!item.ropStatus)continue;
    const review=workingRopClassification({...item,code:item.packagingMark?'':item.code},year);
    if(review)journalRop[item.id]={status:review.status,positions:review.positions.map(({group,norm})=>({group,norm}))};
   }
   const snapshot=working?calculationSnapshot({profile,record,calculation,totals},workingPeriod(state,year),year):null;
   const calculationHistory=history.filter(item=>item.report_id===calculationRegisterId);
   const calculationBaseRates=working?Object.fromEntries([...new Set((calculation.positions??[]).map(p=>p.group))].map(group=>[group,calculationRates.groups[group].base])):undefined;
   return reply(res,200,{calculationBaseRates,calculationHistory,calculationDigest:snapshot?.digest,journalRop,state:working?{...state,operations:workingPeriod(state,year)}:state,profile,record,records,calculation,totals,history:history.filter(item=>item.report_id!==calculationRegisterId),year,documents,documentRegistry,operationScope,massByKind,confirmedPaymentIds,verifiedExports,exportCategories,
    ...(working?{reportingSources:reportingSources({profile,calculation,operations:workingPeriod(state,year),releaseChoices:massReleaseChoices})}:{}),
    mirlexAuthenticated:Boolean(identity),training,packagingMaterials:working?packagingMaterials():[],nomenclature:working?await (nomenclatureCache??=listNomenclature(pool,organizationId,{includeArchived:true})):[],contracts:working?await contracts():[],contractRegistry:working?await contracts(true):[],releaseChoices:releaseChoices??[],massReleaseChoices:massReleaseChoices??[],reviewedSourceIssues:approved.blocked??{},reviewedChoices:Object.fromEntries(Object.entries(approved.choices).map(([form,choices])=>[form,choices.map(({id,date,reference})=>({id,date,reference}))])),forms:[...new Set([
    ...materialForms,...exportForms,...Object.keys(reports),...Object.keys(approved.sources),...Object.keys(approved.choices),...(releaseChoices?.length?['PP1990_APP2']:[]),...(massReleaseChoices?.length?['PP741_APP2']:[])
   ])]});
  }
  if(working&&url.pathname==='/api/act-word-preview'&&req.method==='POST'){
   if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
   const file=importFile(await body(req,importBodyLimit),['doc','docx']);
   if(!file)throw blocked('INVALID_WORD_CARD',422);
   try{return reply(res,200,await parseActWord(file));}
   catch(error){throw blocked(error.message==='WORD_IMPORT_BUSY'?'WORD_IMPORT_BUSY':'INVALID_WORD_CARD',error.message==='WORD_IMPORT_BUSY'?503:422);}
  }
  if(working&&url.pathname==='/api/act-intake'&&req.method==='PUT'){
   const edit=await body(req,256*1024);
   const archive=edit?.action==='archive';
   if(!state.visited||(!archive&&edit?.action!=='restore')||!Array.isArray(edit.items)||!edit.items.length||
      edit.items.length>100||edit.items.some(item=>!item||!/^[a-f0-9]{64}$/.test(item.id??'')||
       !Number.isSafeInteger(item.version)||item.version<1||item.version>=2147483647)||
      new Set(edit.items.map(item=>item.id)).size!==edit.items.length)throw blocked('INVALID_INPUT',422);
   const client=await pool.connect();
   try{
    await client.query('begin');
    const {rows:[locked]}=await client.query('select operations from mirlex2_demo_scenario where organization_id=$1 for update',[organizationId]);
    for(const {id,version} of [...edit.items].sort((a,b)=>a.id.localeCompare(b.id))){
     await client.query('select pg_advisory_xact_lock(hashtextextended($1,0))',[organizationId+':intake:'+id]);
     const {rows:[last]}=await client.query(`select version,snapshot from mirlex2_act_intake
      where organization_id=$1 and act_id=$2 and snapshot#>>'{act,reportingYear}'=$3 order by version desc limit 1`,
     [organizationId,id,String(year)]);
     if(!last||last.version!==version||Boolean(last.snapshot.archived)===archive)throw blocked('STATE_CONFLICT',409);
     if(archive&&(last.snapshot.creditedMass!=null||locked.operations.some(op=>!op.archived&&op.recyclingAct?.id===id)))
      throw blocked('ACT_HAS_LINKED_OPERATIONS',422);
     const snapshot={...last.snapshot,archived:archive};
     await client.query(`insert into mirlex2_act_intake(organization_id,act_id,version,digest,snapshot)
      values($1,$2,$3,$4,$5::jsonb)`,[organizationId,id,version+1,snapshotDigest({event:edit.action,version:version+1,snapshot}),JSON.stringify(snapshot)]);
    }
    await client.query('update mirlex2_demo_scenario set version=version+1 where organization_id=$1',[organizationId]);
    await client.query('commit');
    return reply(res,200,{count:edit.items.length});
   }catch(error){await client.query('rollback');throw error;}
   finally{client.release();}
  }
  if(working&&url.pathname==='/api/act-intake'&&req.method==='GET'){
   const actId=url.searchParams.get('id');
   if(actId!==null){
    const version=Number(url.searchParams.get('version'));
    const format=url.searchParams.get('format');
    if(!/^[a-f0-9]{64}$/.test(actId)||!Number.isSafeInteger(version)||version<1||version>2147483647||
       !['html','json'].includes(format))throw blocked('EXPORT_REQUEST_REQUIRED',422);
    const {rows:[saved]}=await pool.query(`select version,snapshot from mirlex2_act_intake
     where organization_id=$1 and snapshot#>>'{act,reportingYear}'=$2 and act_id=$3 and version=$4`,
    [organizationId,String(year),actId,version]);
    if(!saved)throw blocked('DOCUMENT_NOT_FOUND',404);
    return sendReport(res,exportAct762Intake(saved,format),{preview:url.searchParams.get('preview')==='1'});
   }
   if(url.searchParams.get('register')==='1'){
    const offset=Number(url.searchParams.get('offset')??0);
    if(!Number.isSafeInteger(offset)||offset<0||offset>2147483647)throw blocked('INVALID_INPUT',422);
    const query=(url.searchParams.get('q')??'').trim();
    const method=url.searchParams.get('method')??'';
    const group=url.searchParams.get('group')??'';
    const from=url.searchParams.get('from')??'',to=url.searchParams.get('to')??'';
    if(query.length>150||!['','own','contract'].includes(method)||
       group&&!/^(?:[1-9]|[1-4]\d|5[0-2])$/.test(group)||from&&!dateValue(from)||to&&!dateValue(to)||
       from&&to&&from>to)throw blocked('INVALID_INPUT',422);
    const {rows}=await pool.query(`select * from (
     select distinct on (act_id) act_id as id,version,snapshot,created_at from mirlex2_act_intake
      where organization_id=$1 and snapshot#>>'{act,reportingYear}'=$2 order by act_id,version desc
     ) latest where (coalesce(snapshot->>'archived','false')='true')=$4
      and ($5='' or strpos(lower(coalesce(snapshot#>>'{act,actNumber}','')),lower($5))>0
       or strpos(lower(coalesce(snapshot#>>'{act,executorIdentity}','')),lower($5))>0
       or strpos(coalesce(snapshot#>>'{act,executorInn}',''),$5)>0)
      and ($6='' or (snapshot#>>'{act,ownInfrastructure}'='true')=($6='own'))
      and ($7='' or exists(select 1 from jsonb_array_elements(snapshot#>'{act,sites}') site
       cross join jsonb_array_elements(site->'rows') row where row->>'ropGroup'=$7))
      and ($8='' or snapshot#>>'{act,actDate}'>=$8) and ($9='' or snapshot#>>'{act,actDate}'<=$9)
     order by created_at desc,id limit 101 offset $3`,
     [organizationId,String(year),offset,url.searchParams.get('archived')==='1',query,method,group,from,to]);
    return reply(res,200,{drafts:rows.slice(0,100),hasMore:rows.length>100});
   }
   if(url.searchParams.get('rollup')==='1'){
    const {rows:[totals]}=await pool.query(`with latest as (
     select distinct on (act_id) act_id,snapshot from mirlex2_act_intake
      where organization_id=$1 and snapshot#>>'{act,reportingYear}'=$2 order by act_id,version desc
     ), active as (
      select * from latest where coalesce(snapshot->>'archived','false')<>'true'
     ), by_group as (
     select (item->>'ropGroup')::int as "group",sum(replace(item->>'acceptedKg',',','.')::numeric)::text as kg
      from active cross join jsonb_array_elements(snapshot#>'{act,sites}') site
       cross join jsonb_array_elements(site->'rows') item group by 1
     )
     select (select count(*)::int from active) as count,
      (select count(*)::int from latest where snapshot->>'archived'='true') as "archivedCount",
      coalesce(sum(kg::numeric),0)::text as "technicalKg",coalesce(jsonb_agg(by_group),'[]'::jsonb) as groups
      from by_group`,[organizationId,String(year)]);
    return reply(res,200,totals);
   }
   if(url.searchParams.get('summary')==='1'){
    const {rows}=await pool.query(`select act_id as id,version,
     snapshot#>>'{act,actNumber}' as number,snapshot#>>'{act,actDate}' as date,
     snapshot#>>'{act,periodStart}' as start,snapshot#>>'{act,periodEnd}' as end,
     snapshot->'contract' as contract,case when snapshot#>>'{original,version}'='1'
      then snapshot#>>'{original,documentId}' end as original_id
     from (select distinct on (act_id) act_id,version,snapshot from mirlex2_act_intake
      where organization_id=$1 and snapshot#>>'{act,reportingYear}'=$2 order by act_id,version desc) latest
     where coalesce(snapshot->>'archived','false')<>'true' order by act_id`,[organizationId,String(year)]);
    return reply(res,200,{drafts:rows});
   }
   const offset=Number(url.searchParams.get('offset')??0);
   if(!Number.isSafeInteger(offset)||offset<0||offset>2147483647)throw blocked('INVALID_INPUT',422);
   const {rows}=await pool.query(`select act_id as id,version,snapshot from mirlex2_act_intake
    where organization_id=$1 and snapshot#>>'{act,reportingYear}'=$2
    order by created_at desc,act_id,version desc limit 101 offset $3`,[organizationId,String(year),offset]);
   return reply(res,200,{drafts:rows.slice(0,100),hasMore:rows.length>100});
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
    if(!data.act||typeof data.act!=='object'||Array.isArray(data.act))throw blocked('INVALID_INPUT');
    const sites=data.act.sites;
    if(data.tableText===undefined?
      (!Array.isArray(sites)||!sites.length||sites.length>1000||
       sites.some(site=>!site||!Array.isArray(site.rows)||!site.rows.length)||
       sites.reduce((count,site)=>count+site.rows.length,0)>1000):
      (typeof data.tableText!=='string'||sites!==undefined))throw blocked('INVALID_INPUT');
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
     const {rows:[latest]}=await client.query(`select snapshot->>'archived' as archived from mirlex2_act_intake
      where organization_id=$1 and act_id=$2 order by version desc limit 1`,[organizationId,actId]);
     if(latest?.archived==='true')throw blocked('ACT_ARCHIVED',409);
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
  if(working&&url.pathname==='/api/report-preview'&&['GET','POST'].includes(req.method)){
   if(!state.visited||!formId||!(REPORT_TYPES.includes(formId)||previewSchema(formId).length||isReviewedWorkingForm(formId)))throw blocked('FORM_OUTSIDE_SCENARIO',422);
   const scope={organizationId,year,subjectId:session.subjectId,permission:'rop:draft:read'};
   if(await authorize(scope)!==true)throw blocked('FORBIDDEN',403);
   const work=await context(),release=url.searchParams.get('release');
   if(release!==null&&!sessionId.test(release))throw blocked('INVALID_RELEASE_SCOPE',422);
   const mass=formId==='PP741_APP2',fee=formId==='PP1990_APP2';
   const choices=mass?work.massReleaseReports:work.releaseReports;
   const releaseId=(mass||fee)?release??(mass&&work.massReleaseChoices?.length===1?work.massReleaseChoices[0].id:fee&&work.releaseChoices?.length===1?work.releaseChoices[0].id:null):release;
   const selected=(mass||fee)&&releaseId?choices?.[releaseId]:null;
   const input=selected?.input??work.reports?.[formId];
   const sources=selected?.sourceIds??work.reportSources?.[formId];
   const request={organizationId,year,formId,reportId:releaseId?formId+':'+releaseId:formId,sourceIds:sources};
   const wrap=(draft,sourceIds)=>({status:'STAGING_PREPARED_REPORT',organizationId,year,formId,draft,sourceIds,officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true});
   let prepared=null,reason='Недостающие исходные сведения',html=null,reviewedReady=false;
   if(input&&sources?.length){
    const value=await prepareProtectedReport({session,request,authorize,loadReportContext:async scope=>({...scope,authenticated:true,serverEvidenceVerified:true,input})});
    if(value.status==='STAGING_PREPARED_REPORT')prepared=value;else reason=value.reason;
   }else if(/^PP1486_APP[123]$/.test(formId)){
    const {result,sourceIds}=exportDrafts()[formId];const form=result.forms?.find(f=>f.formId===formId);
    if(result.status==='STAGING_UNCONFIRMED_EXPORT_DRAFTS'&&form)prepared=wrap({formId,year,forms:[form],officialReportAllowed:false,canFileWithAuthority:false},sourceIds);
    else reason=result.reason??reason;
   }else if(/^PP1991_(ROP|SHARE)_APP1$/.test(formId)){
    const {result,sourceIds}=materialDrafts()[formId];
    if(result.status==='STAGING_DECLARED_MATERIAL_BALANCE')prepared=wrap(result,sourceIds);else reason=result.reason??reason;
   }else if(reviewed&&isReviewedWorkingForm(formId)){
    const available=await reviewed.available(work.releaseQuotes);
    const ids=release?available.choices[formId]?.find(c=>c.id===release)?.sourceIds:available.sources[formId];
    if(ids?.length){
     const result=await reviewed.prepare({...request,sourceIds:ids});
     if(result.status==='DOCUMENT_GENERATED'){html=result.document.content;reviewedReady=true;}
     else reason=result.reason??reason;
    }else reason=available.blocked?.[formId]??reason;
   }
   if(!prepared&&!html)prepared=partialReport({formId,organizationId,year,profile:reportingProfile,records:work.records,positions:work.calculation?.positions,operations:scopedOperations,reason,release:selected?.input});
   const partial=prepared?.draft?.partial===true;
   if(req.method==='POST'){
    if(!partial||!prepared.sourceIds.length)throw blocked('PARTIAL_REPORT_SOURCE_REQUIRED',422);
    const journalSources=await reportJournalSources({pool,organizationId,year,operations:scopedOperations,sourceIds:prepared.sourceIds});
    const saved=await savePartialReport({session,request,prepared,database,authorize,journalSources});
    return reply(res,saved.status==='STAGING_SAVED_REPORT'?201:422,saved);
   }
   if(prepared){
    if(supports1990Or750Form(formId)&&!['PP1990_APP4','PP1990_APP6','PP1990_APP8'].includes(formId))html=print1990Or750Form(prepared).content;
    html??=renderPreparedReportPreview(prepared);
   }
   const missing=reportingSources({profile:reportingProfile,calculation:work.calculation,operations:scopedOperations,releaseChoices:work.massReleaseChoices});
   return reply(res,200,{status:'REPORT_PREVIEW',formId,year,deadline:reportDeadline(formId,year),html,partial,reviewedReady,
    canSavePartial:Boolean(partial&&prepared?.sourceIds?.length),ready:Boolean(prepared&&!partial||reviewedReady),
    draft:prepared?.draft??null,metrics:reportPreviewMetrics(prepared?.draft),reason:prepared&&!partial||reviewedReady?null:reason,missing,sourceIds:prepared?.sourceIds??[],
    officialReportAllowed:false,canFileWithAuthority:false});
  }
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
  if(working&&url.pathname==='/api/report'&&/^PP1991_(ROP|SHARE)_PRODUCTION$/.test(formId??'')){
   const procedure=formId.includes('_ROP_')?'ROP':'SHARE';
   const request={organizationId,year,formId,reportId:formId};
   if(req.method==='POST'){
    if(!state.visited)throw blocked('PROFILE_REQUIRED',422);
    const input=await body(req,128*1024);
    if(!input||!Number.isSafeInteger(input.technicalVersion)||input.technicalVersion<1||
       typeof input.applicationDate!=='string'||!Array.isArray(input.attachments)||input.attachments.length>100)
     throw blocked('INVALID_INPUT',422);
    const technicalFormId='PP1991_'+procedure+'_TECHNICAL';
    const technicalScope={organizationId,year,reportId:technicalFormId,version:input.technicalVersion,
     subjectId:session.subjectId,permission:'rop:draft:read'};
    if(await authorize(technicalScope)!==true)throw blocked('FORBIDDEN',403);
    const technical=await database.readSavedRevision(technicalScope);
    if(technical?.prepared?.draft?.status!=='STAGING_DECLARED_TECHNICAL_DRAFT'||
       technical.prepared.draft.formId!==technicalFormId||
       technical.prepared.draft.organizationId!==organizationId||
       technical.prepared.draft.year!==year||
       technical.prepared.draft.applicationDate>input.applicationDate)
      throw blocked('TECHNICAL_DOSSIER_REQUIRED',422);
    const copies=[];
    for(const a of input.attachments){
     if(!a||!uuid.test(a.documentId??'')||!Number.isSafeInteger(a.version)||a.version<1||
        a.version>2147483647||typeof a.kind!=='string')throw blocked('INVALID_INPUT',422);
     const loaded=await readActOriginal({pool,session,authorize:documentAuth,
      request:{organizationId,year,documentId:a.documentId,version:a.version}});
     if(loaded.status!=='STAGING_ORIGINAL_READ')throw blocked('DOCUMENT_NOT_FOUND',404);
     copies.push({organizationId,documentId:a.documentId,version:a.version,kind:a.kind,
      name:loaded.original.fileName,sha256:loaded.original.sha256});
    }
    const balance=materialDrafts()['PP1991_'+procedure+'_APP1'];
    if(balance?.result?.status!=='STAGING_DECLARED_MATERIAL_BALANCE')return reply(res,422,balance?.result??{status:'BLOCKED',reason:'MATERIAL_BALANCE_REQUIRED'});
    const result=build1991DeclaredProduction({procedure,organizationId,year,organization:reportingProfile,
     applicationDate:input.applicationDate,balance:balance.result,
     technicalRevision:{formId:technicalFormId,version:input.technicalVersion,digest:technical.revision?.digest},attachments:copies});
    if(result.status!=='STAGING_DECLARED_PRODUCTION_DRAFT')return reply(res,422,result);
    const journalSources=await reportJournalSources({pool,organizationId,year,operations:scopedOperations,sourceIds:balance.sourceIds});
    const saved=await saveDeclaredProductionStatement({session,request:{...request,sourceIds:balance.sourceIds},
     result,authorize,database,journalSources});
    return reply(res,saved.status==='STAGING_SAVED_REPORT'?201:422,saved);
   }
   if(req.method==='GET'){
    const output=await exportSavedReport({session,request:{...request,version:Number(url.searchParams.get('version')),
     format:url.searchParams.get('format')},authorize,readSavedRevision:database.readSavedRevision});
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
  if(url.pathname==='/api/report'&&(Object.hasOwn(availableForms,formId)||working&&['PP741_APP2','PP1990_APP2','PP1990_APP3','PP868_APP4','PP868_APP5'].includes(formId))){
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
 }finally{releaseProfileWrite?.();}
});
const {values}=parseArgs({options:{port:{type:'string'},host:{type:'string'},strictPort:{type:'boolean'}}});
const host=values.host||process.env.MIRLEX_STAGING_BIND||'127.0.0.1';
if(!['127.0.0.1','0.0.0.0'].includes(host)||host==='0.0.0.0'&&!publicUrl)
 throw Error('LOCAL_STAGING_HOST_REQUIRED');
const port=Number(values.port||process.env.MIRLEX_STAGING_PORT||process.env.PORT||3000);
server.listen(port,host,()=>console.log('MIRLEX staging listening on '+host+':'+server.address().port));
