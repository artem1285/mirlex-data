import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {create1990Or750Accounting} from './pp1990-750-accounting.mjs';

if(process.env.CI!=='true'||process.env.MIRLEX_CI_POSTGRES!=='1'||!process.env.MIRLEX_PG_PACKAGE)
 throw Error('ISOLATED_POSTGRES_TEST_REQUIRED');
const {Pool}=createRequire(import.meta.url)(process.env.MIRLEX_PG_PACKAGE);
const pool=new Pool({host:'127.0.0.1',port:5432,database:'mirlex_cabinet2_test',user:'postgres',
 password:process.env.PGPASSWORD,connectionTimeoutMillis:5000,max:1});
const organizationId='pp750-importer';
const organization={id:organizationId,type:'legal',name:'Импортер учётной системы',
 legalForm:'ООО',inn:'1234567890',kpp:'123456789',ogrn:'1234567890123',address:'Адрес',
 registrationDocument:'Запись',okved:'22.22',okato:'12345678',oktmo:'12345678',
 phone:'123',preparerName:'Эколог',preparerPosition:'Специалист',roles:['importer']};
const year=2026;
const session={authenticated:true,subjectId:'accountant'};
const request={organizationId,year,formId:'PP1990_APP4',sourceIds:['source-b','source-a']};
const input={organization,applicationDate:'2026-12-01',signer:{name:'Подписант',authorityVerified:true},
 attachments:[{organizationId,name:'Платеж № 1',documentId:'source-a',verified:true,kind:'payment'}]};
const notice={organization,noticeDate:'2026-09-08',
 shipment:{id:'shipment',organizationId,verified:true,origin:'import_non_eaeu',releaseDate:'2026-09-09',
  kind:'goods',productListed:true,classificationVerified:true,declarationReference:'ДТ 123'},
 fee:{organizationId,shipmentId:'shipment',verified:true,calculationReference:'Расчет 123',kopecks:'10000'},
 security:{organizationId,shipmentId:'shipment',originalVerified:true,documentId:'guarantee',
  kind:'bank_guarantee',number:'№ 11',issuedOn:'2026-09-08',expiresOn:'2027-10-15',kopecks:'10000',
  bankEligibilityVerified:true}};
try{
 assert.equal((await pool.query('select current_database() as name')).rows[0].name,'mirlex_cabinet2_test');
 await pool.query('create temporary table mirlex2_pp1990_750_accounting (organization_id text, report_year integer, form_id text, source_ids text[], verified boolean, input jsonb)');
 const add=(formId,sourceIds,data,verified)=>pool.query(
  'insert into mirlex2_pp1990_750_accounting values ($1,$2,$3,$4,$5,$6)',
  [organizationId,year,formId,sourceIds,verified,data]);
 await add(request.formId,['source-a','source-b'],input,true);
 await add('PP750_INTENT_NOTICE',['shipment'],notice,true);
 await add(request.formId,['unverified'],input,false);
 const accounting=create1990Or750Accounting({pool,authorize:async(c,s)=>{
  assert.equal((await c.query('show transaction_read_only')).rows[0].transaction_read_only,'on');
  return s.subjectId===session.subjectId&&s.organizationId===organizationId;
 }});
 const document=await accounting.prepare({session,request:{...request,input:{organization:{name:'Подмена'}}}});
 assert.equal(document.status,'DOCUMENT_READY',document.reason);
 assert.match(document.content,/Импортер учётной системы/);
 assert.doesNotMatch(document.content,/Подмена/);
 assert.match(document.content,/Платеж № 1/);
 const notified=await accounting.prepare({session,request:{...request,formId:'PP750_INTENT_NOTICE',sourceIds:['shipment']}});
 assert.equal(notified.status,'DOCUMENT_READY',notified.reason);
 assert.deepEqual(notified.attachmentIds,['guarantee']);
 for(const patch of [{sourceIds:['source-a']},{organizationId:'foreign'},{sourceIds:['unverified']}])
  assert.equal((await accounting.prepare({session,request:{...request,...patch}})).reason,'ACCOUNTING_DATA_UNAVAILABLE');
 await add(request.formId,['source-a','source-b'],input,true);
 assert.equal((await accounting.prepare({session,request})).reason,'ACCOUNTING_DATA_UNAVAILABLE');
 console.log('pp1990_750_accounting_documents_postgresql_ok');
}finally{await pool.end();}
