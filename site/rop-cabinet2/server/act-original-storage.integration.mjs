import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {ACT762_TSV_HEADER} from '../core/act762-intake.mjs';
import {createReportDatabase} from './report-database.mjs';
import {previewStoredAct762,saveConfirmedAct762} from './act762-workflow.mjs';
import {compareSavedReportVersions,exportSavedReport} from './report-workflow.mjs';
import {storeActOriginal,readActOriginal} from './act-original-storage.mjs';
if(!process.env.MIRLEX_PG_PACKAGE)throw Error('MIRLEX_PG_PACKAGE required');
const {Pool}=createRequire(import.meta.url)(process.env.MIRLEX_PG_PACKAGE);
const ci=process.env.CI==='true'&&process.env.MIRLEX_CI_POSTGRES==='1';
const pool=new Pool({host:ci?'127.0.0.1':'/var/run/postgresql',database:'mirlex_cabinet2_test',user:'postgres',password:ci?process.env.PGPASSWORD:undefined,port:5432,max:4,connectionTimeoutMillis:5000,statement_timeout:10000});
const organizationId='test-'+randomUUID(),year=2026,session={authenticated:true,subjectId:'user1'};
const authorize=async(c,s)=>s.organizationId===organizationId&&s.subjectId===session.subjectId;
const request={organizationId,year,fileName:'act.pdf',mimeType:'application/pdf'};
const original=Buffer.from('%PDF-1.4\nsynthetic test bytes\n%%EOF');
try{
 assert.equal((await pool.query('select current_database() as name')).rows[0].name,'mirlex_cabinet2_test');
 const first=await storeActOriginal({pool,session,request,bytes:original,authorize});
 assert.equal(first.status,'STAGING_ORIGINAL_STORED',first.reason);
 assert.equal(first.original.extractionReviewed,false);
 const documentId=first.original.documentId;
 const second=await storeActOriginal({pool,session,request:{...request,documentId,expectedVersion:1},bytes:Buffer.from('%PDF-1.4\nchanged\n%%EOF'),authorize});
 assert.equal(second.original.version,'2');
 const old=await readActOriginal({pool,session,request:{organizationId,year,documentId,version:1},authorize});
 assert.deepEqual(old.bytes,original);
 assert.equal(old.original.sha256,first.original.sha256);
 assert.equal((await storeActOriginal({pool,session,request:{...request,documentId,expectedVersion:1},bytes:original,authorize})).reason,'DOCUMENT_VERSION_CONFLICT');
 assert.equal((await readActOriginal({pool,session,request:{organizationId:'foreign',year,documentId,version:1},authorize})).reason,'FORBIDDEN');
 assert.equal((await storeActOriginal({pool,session,request:{...request,fileName:'../act.pdf'},bytes:original,authorize})).reason,'FILE_TYPE_OR_NAME_REJECTED');
 assert.equal((await storeActOriginal({pool,session,request,bytes:Buffer.from('not pdf'),authorize})).reason,'FILE_TYPE_OR_NAME_REJECTED');
 assert.equal((await pool.query('select count(*)::int as n from mirlex2_act_original where organization_id=$1',[organizationId])).rows[0].n,2);
 const row={id:'r',inputKind:'waste',inputCode:'43412004514',hazardClass:4,ropGroup:1,
  inputName:'Отход',acceptedKg:'100.125001',productName:'Продукт',productOkpd2:'20.16.51.110',standardDocument:'ТУ',productKg:'90'};
 const site={registrySiteId:'s',siteAddress:'Тест',siteCadastralNumber:'1:2:3:4',siteOktmo:'12345678',rows:[row]};
 const act={actNumber:'1',place:'Тест',actDate:'2026-11-01',periodStart:'2026-10-01',periodEnd:'2026-10-31',
  executorIdentity:'Тест',executorInn:'1234567890',executorOgrn:'1234567890123',executorOkved:'38.32',executorOkato:'12345678',
  executorRegisteredAddress:'Тест',executorRepresentative:'Тест',executorAuthority:'Устав',executorContact:'Телефон',
  licenseDetailsOrNotRequired:'Лицензия',ownInfrastructure:true,registryNumber:'reg',sites:[site]};
 const registry={source:'official_extract',serverEvidenceVerified:true,evidenceId:'registry-1',retrievedDate:'2026-11-30',
  registryNumber:'reg',inn:act.executorInn,includedDate:'2026-01-01',status:'active',historicalCoverageVerified:true,
  coverageFrom:'2026-01-01',coverageThrough:'2026-11-30',sites:[{id:'s',identityVerified:true,operations:[
   {inputKind:row.inputKind,inputCode:row.inputCode,productCode:row.productOkpd2,scopeVerified:true,licenseCoverageVerified:true}
  ]}]};
 const period={periodStart:'2026-01-01',periodEnd:'2026-12-31',submissionDate:'2027-04-15',
  actDate:act.actDate,recyclingDate:'2026-10-20',external:false,actPresent:true};
 const authorizeReport=scope=>authorize(null,scope);
 const database=createReportDatabase({pool,authorize,verifySourceOwnership:async(connection,{scope,sourceIds})=>{
  for(const id of sourceIds){
   if(id==='ledger')continue;
   if(id!==documentId)return false;
   const result=await connection.query('select 1 from mirlex2_act_original where organization_id=$1 and report_year=$2 and document_id=$3',
    [scope.organizationId,scope.year,id]);
   if(!result.rowCount)return false;
  }
  return true;
 }});
 let recordedProductKg='90';
 const loadActEvidence=async scope=>({...scope,authenticated:true,serverEvidenceVerified:true,input:{
  period,registry,asOf:'2026-11-30',
  accounting:{rows:[{organizationId,year,verified:true,rowId:'r',registrySiteId:'s',group:1,
   inputKind:row.inputKind,inputCode:row.inputCode,productCode:row.productOkpd2,documentId:'ledger',
   operationId:'op-1',reservationSourceId:'reservation-1',converterVerified:true,converterEdition:'2026',
   acceptedKg:'100.125001',productKg:recordedProductKg,sourceAvailableKg:'100.125001'}]}}
 });
 const base={organizationId,year,act,sourceIds:['ledger']};
 const services={pool,session,authorize:authorizeReport,authorizeDocument:authorize,loadActEvidence,database};
 const confirm=async request=>{
  const preview=await previewStoredAct762({...services,request});
  assert.equal(preview.status,'STAGING_ACT_PREVIEW',preview.reason);
  return saveConfirmedAct762({...services,request:{...request,confirmationDigest:preview.confirmationDigest}});
 };
 const cells={...site,...row};
 const tableBytes=Buffer.from(ACT762_TSV_HEADER+'\n'+ACT762_TSV_HEADER.split('\t').map(key=>cells[key]??'').join('\t'));
 const uploadPreview=await previewStoredAct762({...services,request:{...request,act},bytes:original,tableBytes});
 assert.equal((await previewStoredAct762({...services,request:{...request,act},tableBytes:Buffer.from([255])})).reason,'ACT_IMPORT_ENCODING');
 assert.equal(uploadPreview.status,'STAGING_ACT_PREVIEW',uploadPreview.reason);
 assert.equal(uploadPreview.original.sha256,first.original.sha256);
 assert.equal(uploadPreview.creditedMass,null);
 assert.equal((await saveConfirmedAct762({...services,request:{...base,confirmationDigest:'stale'}})).reason,'ACT_CONFIRMATION_REQUIRED');
 const manual=await confirm(base);
 assert.equal(manual.status,'STAGING_SAVED_REPORT',manual.reason);
 assert.equal(manual.prepared.draft.requiresOriginal,true);
 assert.equal(manual.prepared.draft.creditedMass,null);
 const saved=await confirm({...base,original:first.original});
 assert.equal(saved.status,'STAGING_SAVED_REPORT',saved.reason);
 assert.equal(saved.revision.reportId,manual.revision.reportId);
 assert.equal(saved.revision.previousDigest,manual.revision.digest);
 assert.equal(saved.prepared.draft.original.sha256,first.original.sha256);
 assert.equal(saved.prepared.draft.accountingRows[0].documentId,'ledger');
 const changed=structuredClone(act);changed.sites[0].rows[0].productKg='91';
 const next={...base,act:changed,original:{documentId,version:2}};
 assert.equal((await confirm(next)).reason,'ACT_ACCOUNTING_MASS_CONFLICT');
 recordedProductKg='91';
 const corrected=await confirm(next);
 assert.equal(corrected.status,'STAGING_SAVED_REPORT',corrected.reason);
 assert.equal(corrected.revision.previousDigest,saved.revision.digest);
 const scope={organizationId,year,reportId:saved.revision.reportId};
 const readSavedRevision=database.readSavedRevision;
 const versions=await compareSavedReportVersions({session,request:{...scope,fromVersion:2,toVersion:3},authorize:authorizeReport,readSavedRevision});
 assert.equal(versions.status,'STAGING_REVISION_DIFF',versions.reason);
 for(const format of ['html','xlsx','xls','json']){
  const exported=await exportSavedReport({session,request:{...scope,version:2,format},authorize:authorizeReport,readSavedRevision});
  assert.equal(exported.status,'STAGING_EXPORT_PACKAGE',exported.reason);
  assert.equal(exported.canFileWithAuthority,false);
  const content=format==='xlsx'?Buffer.from(exported.content,'base64').toString('utf8'):exported.content;
  assert.match(content,format==='json'?/reservation-1/:/Источники сведений/);
 }
 assert.equal((await previewStoredAct762({...services,request:{...base,organizationId:'foreign'}})).reason,'FORBIDDEN');
 console.log('block3_act762_intake_correction_postgresql_ok');
 console.log('block3_act_original_storage_postgresql_ok');
}finally{try{
 await pool.query('delete from mirlex2_report_revision where organization_id=$1',[organizationId]);
 await pool.query('delete from mirlex2_report_head where organization_id=$1',[organizationId]);
 await pool.query('delete from mirlex2_act_original where organization_id=$1',[organizationId]);}finally{await pool.end();}}
