import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {createReportDatabase} from './report-database.mjs';
import {savePreparedReport,exportSavedReport,compareSavedReportVersions} from './report-workflow.mjs';
if(!process.env.MIRLEX_PG_PACKAGE)throw Error('MIRLEX_PG_PACKAGE required');
const {Pool}=createRequire(import.meta.url)(process.env.MIRLEX_PG_PACKAGE);
const ci=process.env.CI==='true'&&process.env.MIRLEX_CI_POSTGRES==='1';
const pool=new Pool({host:ci?'127.0.0.1':'/var/run/postgresql',database:'mirlex_cabinet2_test',user:'postgres',password:ci?process.env.PGPASSWORD:undefined,port:5432,max:4,connectionTimeoutMillis:5000,statement_timeout:10000});
const organizationId='test-'+randomUUID(),year=2026,session={authenticated:true,subjectId:'user1'};
const request={organizationId,year,reportId:'report1',formId:'PP741_APP1',sourceIds:['source1']};
const organization={id:organizationId,type:'legal',name:'Тест <организация>',legalForm:'ООО',inn:'1234567890',kpp:'123456789',ogrn:'1234567890123',address:'Тест',registrationDocument:'Тест',okved:'22.22',okato:'12345678',oktmo:'12345678',phone:'0000000000',preparerName:'Тест',preparerPosition:'Эколог',roles:['producer']};
const row=()=>({id:'r1',organizationId,year,table:1,origin:'production_rf',name:'=1+1',okpd:'22.22.19',group:1,normPercent:50,sourceVerified:true,classificationVerified:true,annual741RouteVerified:true,exportKg:'0',priorExportKg:'0',componentsKg:'0',defectiveKg:'0',secondaryProductKg:'0',selfComponentsKg:'0',transferredComponentsKg:'0',inputKg:'0',ownInputKg:'0',receivedInputKg:'0',sourceRefs:['source1']});
const authorize=async s=>s.subjectId===session.subjectId&&s.organizationId===organizationId;
const database=createReportDatabase({pool,authorize:async(c,s)=>authorize(s),verifySourceOwnership:async(c,q)=>q.sourceIds.every(x=>x==='source1')});
const accountingClient=await pool.connect();
const loadReportContext=async s=>{
 const {rows:entries}=await accountingClient.query(
  'select document_id,mass_kg from accounting_741_fixture where organization_id=$1 and year=$2 and document_id=any($3)',
  [s.organizationId,s.year,s.sourceIds]);
 const record=row();
 const accounting={rows:[{...record,sourceRefs:s.sourceIds,
  massEntryMapping:{mappingVerified:true,reportForm:'741:1',reportTable:'1',reportRowKey:'r1',fields:{grossKg:'gross'}}}],
  massEntries:entries.map(x=>({id:x.document_id,documentId:x.document_id,sourceLineKey:x.document_id,
   organizationId:s.organizationId,year:s.year,reportForm:'741:1',reportTable:'1',reportRowKey:'r1',
   massField:'gross',mass:x.mass_kg,unit:'kg',verified:true})),documents:[]};
 return {...s,authenticated:true,serverEvidenceVerified:true,input:{organization,accounting}};
};
const save=(patch={})=>savePreparedReport({session,request,authorize,loadReportContext,database,...patch});
const download=(version,format='html',patch={})=>exportSavedReport({session,request:{...request,version,format},authorize,readSavedRevision:database.readSavedRevision,...patch});
try{
 assert.equal((await pool.query('select current_database() as name')).rows[0].name,'mirlex_cabinet2_test');
 await accountingClient.query('create temp table accounting_741_fixture (organization_id text, year int, document_id text, mass_kg text)');
 await accountingClient.query("insert into accounting_741_fixture values ($1,$2,'source1','100.25'),($1,$2,'foreign','500')",[organizationId,year]);
 const first=await save();assert.equal(first.status,'STAGING_SAVED_REPORT',first.reason);assert.equal(first.revision.version,1);
 await accountingClient.query("update accounting_741_fixture set mass_kg='199.75' where document_id='source1'");
 const second=await save();assert.equal(second.status,'STAGING_SAVED_REPORT',second.reason);assert.equal(second.revision.version,2);assert.equal(second.revision.previousDigest,first.revision.digest);
 const old=await download(1,'json');assert.equal(old.status,'STAGING_EXPORT_PACKAGE',old.reason);
 const data=JSON.parse(old.content).payload.prepared;assert.equal(data.draft.tables[0].rows[0].cells.find(c=>c.key==='grossKg').value,'100');
 const html=await download(2);assert.equal(html.status,'STAGING_EXPORT_PACKAGE',html.reason);assert.ok(html.content.includes('&lt;организация&gt;'));assert.ok(html.content.includes('НЕ ДЛЯ ПОДАЧИ'));assert.ok(html.content.includes('Графы 1–14'));assert.ok(html.content.includes('Графы 15–30'));assert.ok(html.content.includes('Графы 31–34'));
 const excel=await download(2,'xls');assert.equal(excel.status,'STAGING_EXPORT_PACKAGE',excel.reason);assert.ok(excel.content.includes('ss:Type="String">=1+1'));
 const xlsx=await download(2,'xlsx');assert.equal(xlsx.status,'STAGING_EXPORT_PACKAGE',xlsx.reason);assert.equal(xlsx.encoding,'base64');assert.equal(Buffer.from(xlsx.content,'base64').readUInt32LE(0),0x04034b50);
 assert.equal((await download(2,'html',{session:{authenticated:true,subjectId:'other'}})).reason,'FORBIDDEN');
 assert.equal((await save({request:{...request,sourceIds:['foreign']}})).reason,'SOURCE_OWNERSHIP_UNVERIFIED');
 assert.equal((await pool.query('select count(*)::int as n from mirlex2_report_revision where organization_id=$1',[organizationId])).rows[0].n,2);
 const pp742Request={organizationId,year:2028,reportId:'pp742-import',formId:'PP742_APP2',sourceIds:['source1']};
 const load742=async scope=>{
  const result=await accountingClient.query(
   'select mass_kg from accounting_741_fixture where organization_id=$1 and year=$2 and document_id=$3',
   [scope.organizationId,scope.year,'source1']);
  const grossKg=result.rows[0].mass_kg;
  const importRow={id:'i1',massRowId:'i1',organizationId,year:2028,table:1,group:1,origin:'import_non_eaeu',
   sourceVerified:true,recyclingEvidenceVerified:true,importSourceDocumentIds:['source1'],
   importMassFields:{name:'Импорт',tnved:'1234567890',tnName:'Тестовый товар',grossKg,exportKg:'0',priorExportKg:'0',
    componentsKg:'0',selfComponentsKg:'0',transferredComponentsKg:'0',normPercent:50}};
  const importSourceLines=[{organizationId,year:2028,documentId:'source1',rowId:'i1',lineId:'1',
   massKg:grossKg,eventDate:'2028-01-01',experimentStatus:'not_applicable',ownershipVerified:true,sourceVerified:true}];
  return {...scope,authenticated:true,serverEvidenceVerified:true,input:{
   organization:{...organization,roles:['importer']},rows:[importRow],attachments:[],importSourceLines,
   recyclingAccounting:{operations:[],documents:[],priorBalances:[]}}};
 };
 await accountingClient.query("insert into accounting_741_fixture values ($1,2028,'source1','4.25')",[organizationId]);
 const saved742=await save({request:pp742Request,loadReportContext:load742});
 assert.equal(saved742.status,'STAGING_SAVED_REPORT',saved742.reason);
 await accountingClient.query("update accounting_741_fixture set mass_kg='4.75' where year=2028");
 const corrected742=await save({request:pp742Request,loadReportContext:load742});
 assert.equal(corrected742.status,'STAGING_SAVED_REPORT',corrected742.reason);
 assert.equal(corrected742.revision.previousDigest,saved742.revision.digest);
 const compared=await compareSavedReportVersions({session,request:{...pp742Request,fromVersion:1,toVersion:2},
  authorize,readSavedRevision:database.readSavedRevision});
 assert.equal(compared.status,'STAGING_REVISION_DIFF',compared.reason);
 assert.equal((await download(2,'xlsx',{request:{...pp742Request,version:2,format:'xlsx'}})).status,'STAGING_EXPORT_PACKAGE');
 console.log('block3_pp742_import_correction_postgresql_ok');
 console.log('block3_report_history_postgresql_ok');
}finally{
 try{await pool.query('delete from mirlex2_report_revision where organization_id=$1',[organizationId]);await pool.query('delete from mirlex2_report_head where organization_id=$1',[organizationId]);}finally{accountingClient.release();await pool.end();}
}
