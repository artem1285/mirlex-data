import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {create1990Or750Accounting} from './pp1990-750-accounting.mjs';
import {createReportDatabase} from './report-database.mjs';
import {block2Fixture} from './block2-integration-fixture.mjs';

if(process.env.CI!=='true'||process.env.MIRLEX_CI_POSTGRES!=='1'||!process.env.MIRLEX_PG_PACKAGE)
 throw Error('ISOLATED_POSTGRES_TEST_REQUIRED');
const {Pool}=createRequire(import.meta.url)(process.env.MIRLEX_PG_PACKAGE);
const pool=new Pool({host:'127.0.0.1',port:5432,database:'mirlex_cabinet2_test',user:'postgres',
 password:process.env.PGPASSWORD,connectionTimeoutMillis:5000,max:2});
const organizationId='pp750-'+randomUUID(), foreign=organizationId+'-foreign';
const organization={id:organizationId,type:'legal',name:'Импортер учётной системы',
 legalForm:'ООО',inn:'1234567890',kpp:'123456789',ogrn:'1234567890123',address:'Адрес',
 registrationDocument:'Запись',okved:'22.22',okato:'12345678',oktmo:'12345678',
 phone:'123',preparerName:'Эколог',preparerPosition:'Специалист',roles:['importer']};
const year=2026,session={authenticated:true,subjectId:'accountant'};
const request={organizationId,year,formId:'PP1990_APP3',sourceIds:['shipment','guarantee'],reportId:'annual'};
const shipment={id:'shipment',organizationId,verified:true,origin:'import_non_eaeu',releaseDate:'2026-09-09',
 kind:'goods',productListed:true,classificationVerified:true,declarationReference:'ДТ 123'};
const notice={organization,noticeDate:'2026-09-08',shipment,
 fee:{organizationId,shipmentId:'shipment',verified:true,calculationReference:'Расчет 123',kopecks:'1000000'},
 security:{organizationId,shipmentId:'shipment',originalVerified:true,documentId:'guarantee',
  kind:'bank_guarantee',number:'№ 11',issuedOn:'2026-09-08',expiresOn:'2027-10-15',kopecks:'1000000',
  bankEligibilityVerified:true}};
const {trusted}=block2Fixture(organizationId);
const reportRow={id:'mass',organizationId,year,sourceRowId:'shipment',table:1,group:1,sourceVerified:true,
 experimentAnnualRouteVerified:true,origin:shipment.origin,name:'Подтверждённая поставка',
 tnved:'6103490001',tnName:'Позиция',normVerified:true,shipments:[{...shipment,annualRowId:'mass',kg:'2000'}],
 exportKg:'0',priorExportKg:'0',componentsKg:'0',selfComponentsKg:'0',transferredComponentsKg:'0',
 normPercent:50,prepaidKg:'0'};
const calculationRow={...trusted.rows[0],route:'PP750',formId:'APP3_T1',shipment,
 shipmentScopeVerified:true,annualAggregationVerified:true,massEvidenceVerified:true,
 originEvidence:{...trusted.rows[0].originEvidence,origin:shipment.origin,eventDate:shipment.releaseDate,shipment},
 experimentAmounts:{requiredKg:'1000',prepaidKg:'0',creditedKg:'0'}};
const securityDocument={...notice.security,id:'guarantee',year,rowId:calculationRow.id,
 verified:true,financialLedgerVerified:true,reference:'Банковская гарантия № 11',feeKopecks:0,rateBasisPoints:1500};
const input={organization,submissionDate:'2027-04-15',attachments:[],rateData:trusted.rateData,
 calculationInput:{organizationId,year,rows:[calculationRow],priorExports:[],decisions:[]},
 experimentReports:{mass:{rows:[reportRow],attachments:[]}},
 rows:[{calculationRowId:calculationRow.id,sourceRowId:'mass',table:1,group:1,securityDocument}]};
const authorize=async(c,s)=>s.subjectId===session.subjectId&&s.organizationId===organizationId;
const verifySourceOwnership=async(c,{scope,sourceIds})=>{
 const result=await c.query('select count(distinct source_id)::int as n from mirlex2_pp1990_750_source where organization_id=$1 and report_year=$2 and source_id=any($3) and verified',
  [scope.organizationId,scope.year,sourceIds]);
 return result.rows[0].n===sourceIds.length;
};
const database=createReportDatabase({pool,authorize,verifySourceOwnership});
const app=create1990Or750Accounting({pool,database,authorize:async(c,s)=>{
 assert.equal((await c.query('show transaction_read_only')).rows[0].transaction_read_only,'on');
 return authorize(c,s);
}});
const addSource=(org,id,version,verified=true)=>pool.query(
 'insert into mirlex2_pp1990_750_source values ($1,$2,$3,$4,$5)',[org,year,id,version,verified]);
const publish=(org,form,sources,data)=>pool.query(
 'insert into mirlex2_pp1990_750_snapshot values ($1,$2,$3,$4,$5,true)',[org,year,form,sources,data]);

try{
 assert.equal((await pool.query('select current_database() as name')).rows[0].name,'mirlex_cabinet2_test');
 await addSource(organizationId,'shipment','v1');
 await addSource(foreign,'guarantee','v1');
 await publish(organizationId,request.formId,{shipment:'v1',guarantee:'v1'},input);
 assert.equal((await app.save({session,request})).reason,'ACCOUNTING_DATA_UNAVAILABLE');
 await addSource(organizationId,'guarantee','v1');
 await publish(organizationId,'PP750_INTENT_NOTICE',{shipment:'v1',guarantee:'v1'},notice);
 const notified=await app.save({session,request:{...request,formId:'PP750_INTENT_NOTICE',reportId:'notice'}});
 assert.equal(notified.status,'DOCUMENT_SAVED',notified.reason);
 const noticeDownload=await app.download({session,request:{...request,formId:'PP750_INTENT_NOTICE',reportId:'notice',version:1}});
 assert.match(noticeDownload.content,/ДТ 123/);
 assert.deepEqual(noticeDownload.attachmentIds,['guarantee']);

 const first=await app.save({session,request:{...request,input:{organization:{name:'Подмена'}},version:99}});
 assert.equal(first.status,'DOCUMENT_SAVED',first.reason);
 assert.equal(first.revision.version,1);
 const original=await app.download({session,request:{...request,version:1}});
 assert.match(original.content,/Подтверждённая поставка/);
 assert.match(original.content,/Банковская гарантия № 11/);
 assert.match(original.content,/>10000</);
 assert.doesNotMatch(original.content,/Подмена/);

 await addSource(organizationId,'shipment','v2');
 const corrected=structuredClone(input);
 corrected.experimentReports.mass.rows[0].name='Исправленная поставка';
 corrected.experimentReports.mass.rows[0].shipments[0].kg='1600';
 corrected.calculationInput.rows[0].experimentAmounts.requiredKg='800';
 corrected.calculationInput.decisions=[{...trusted.decisions[0],targetForm:'APP3_T1'}];
 await publish(organizationId,request.formId,{shipment:'v2',guarantee:'v1'},corrected);
 assert.equal((await app.save({session,request})).reason,'ACCOUNTING_DATA_UNAVAILABLE');
 await pool.query('update mirlex2_pp1990_750_snapshot set verified=false where organization_id=$1 and form_id=$2 and sources=$3',
  [organizationId,request.formId,{shipment:'v1',guarantee:'v1'}]);
 const second=await app.save({session,request});
 assert.equal(second.status,'DOCUMENT_SAVED',second.reason);
 assert.equal(second.revision.version,2);
 assert.equal(second.revision.previousDigest,first.revision.digest);
 const correction=await app.download({session,request:{...request,version:2}});
 assert.match(correction.content,/Исправленная поставка/);
 assert.ok(correction.content.includes("Итоговая сумма экологического сбора, подлежащая уплате, рублей 7900</p>"));
 assert.equal((await app.download({session,request:{...request,version:1}})).content,original.content);

 for(const patch of [{sourceIds:['shipment']},{organizationId:foreign}])
  assert.equal((await app.save({session,request:{...request,...patch}})).reason,'ACCOUNTING_DATA_UNAVAILABLE');
 for(const patch of [{organizationId:foreign},{formId:'PP750_APP2'},{version:3}])
  assert.equal((await app.download({session,request:{...request,version:2,...patch}})).reason,'DOCUMENT_UNAVAILABLE');
 assert.equal((await app.download({session:{...session,subjectId:'foreign'},request:{...request,version:1}})).reason,'DOCUMENT_UNAVAILABLE');
 const foreignSession={authenticated:true,subjectId:'foreign-accountant'};
 const tenantAuthorize=async(c,s)=>s.subjectId===foreignSession.subjectId&&s.organizationId===foreign;
 const tenantDatabase=createReportDatabase({pool,authorize:tenantAuthorize,verifySourceOwnership});
 const tenant=create1990Or750Accounting({pool,authorize:tenantAuthorize,database:tenantDatabase});
 const foreignOrganization={...organization,id:foreign,name:'Другой импортёр'};
 const foreignInput={organization:foreignOrganization,applicationDate:'2026-12-01',
  signer:{name:'Подписант',authorityVerified:true},
  attachments:[{organizationId:foreign,name:'Платеж',documentId:'guarantee',verified:true,kind:'payment'}]};
 await publish(foreign,'PP1990_APP4',{guarantee:'v1'},foreignInput);
 const foreignRequest={...request,organizationId:foreign,formId:'PP1990_APP4',sourceIds:['guarantee']};
 assert.equal((await tenant.save({session:foreignSession,request:foreignRequest})).status,'DOCUMENT_SAVED');
 const ownCopy=await tenant.download({session:foreignSession,request:{...foreignRequest,version:1}});
 assert.match(ownCopy.content,/Другой импортёр/);
 assert.equal((await app.download({session,request:{...foreignRequest,version:1}})).reason,'DOCUMENT_UNAVAILABLE');
 assert.equal((await tenant.download({session:foreignSession,request:{...request,version:1}})).reason,'DOCUMENT_UNAVAILABLE');
 for(const [i,version] of ['v1','v2'].entries()){
  const result=await pool.query('select body from mirlex2_report_revision where organization_id=$1 and report_id=$2 and version=$3',
   [organizationId,request.reportId,i+1]);
  assert.equal(result.rows[0].body.sourceVersions.shipment,version);
  assert.match(result.rows[0].body.accountingDigest,/^[a-f0-9]{64}$/);
 }
 await pool.query("update mirlex2_pp1990_750_source set verified=false where organization_id=$1 and source_id='shipment' and source_version='v1'",[organizationId]);
 assert.equal((await app.download({session,request:{...request,version:1}})).reason,'DOCUMENT_UNAVAILABLE');
 assert.equal((await app.download({session,request:{...request,version:2}})).status,'DOCUMENT_READY');
 await pool.query("update mirlex2_report_revision set body=jsonb_set(body,'{document,content}',to_jsonb($2::text)) where organization_id=$1 and report_id='annual' and version=2",
  [organizationId,'Подменённый документ']);
 assert.equal((await app.download({session,request:{...request,version:2}})).reason,'DOCUMENT_UNAVAILABLE');
 console.log('pp1990_750_shipment_accounting_security_report_revision_download_postgresql_ok');
}finally{
 for(const table of ['mirlex2_report_revision','mirlex2_report_head','mirlex2_pp1990_750_snapshot','mirlex2_pp1990_750_source'])
  await pool.query('delete from '+table+' where organization_id=any($1)',[[organizationId,foreign]]);
 await pool.end();
}
