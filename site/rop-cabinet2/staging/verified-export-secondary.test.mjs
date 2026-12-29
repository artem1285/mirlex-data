import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {publishVerifiedExportSecondary} from '../server/verified-export-secondary.mjs';
import {loadWorkingEvidence} from '../server/pp1990-working-evidence.mjs';
import {workingJournalBinding} from '../server/pp1990-working-documents.mjs';
import {prepareProtectedReport} from '../core/protected-report-preparation.mjs';
import {random} from './stress-fixtures.mjs';
import {workContext} from './work-account.mjs';

test('PostgreSQL publishes, replaces, invalidates and revokes reviewed movements atomically',async()=>{
 const pool=new pg.Pool({connectionString:process.env.MIRLEX_STAGING_DATABASE_URL,
  options:'-c search_path=cabinet2_staging'});
 try{
  assert.deepEqual((await pool.query('select current_database() as db,current_schema() as schema')).rows[0],
   {db:'mirlex_cabinet2_test',schema:'cabinet2_staging'});
  for(const file of ['./work-schema.sql','../server/pp1990-750-accounting.sql'])
   await pool.query(await readFile(new URL(file,import.meta.url),'utf8'));
  const organizationId=randomUUID(),year=2026;
  const source={id:'p',type:'production',date:'2026-03-01',quantity:'1000',
   reference:'Выпуск',code:'13.92.11.110',name:'Одеяла (кроме электрических одеял)'};
  const exportOperation={...source,id:'e',type:'export',quantity:'200',sourceOperationId:'p',reference:'Вывоз'};
  const secondaryOperation={...source,id:'s',type:'secondary',quantity:'500',sourceOperationId:'p',reference:'Вторсырьё'};
  const operations=[source,exportOperation,secondaryOperation];
  const state={name:'Испытательное предприятие',operations,profileDetails:{activities:['production'],
   flags:['export','secondary'],inn:'0199999992',kpp:'987654321',ogrn:'1260199999993',address:'Тестовый офис',
   preparerName:'Эколог',legalForm:'ООО',registrationDocument:'Лист записи',okved:'13.92',
   okato:'12345678',oktmo:'12345678',phone:'+70000000000',preparerPosition:'Эколог'}};
  await pool.query(`insert into mirlex2_demo_scenario(organization_id,name,gross_kg,operations,profile_details)
   values ($1,$2,'0',$3::jsonb,$4)`,[organizationId,state.name,JSON.stringify(operations),state.profileDetails]);
  const scope={organizationId,year};
  const line={...scope,sourceId:'m2',lineId:'1',grams:'400000',evidenceVerified:true};
  const decision={...scope,procedure:'ROP_SECONDARY',decisionId:'decision',revisionId:'r1',state:'CONFIRMED',
   grams:'400000',evidenceVerified:true};
  const secondaryReview={operationId:'s',decision,lineSources:[line],
   newClaims:[{...line,procedure:'ROP_SECONDARY',decisionId:'decision',revisionId:'r1',claimId:'c1'}],
   mapping:{name:'Вторичное сырьё',code:'13.10',kg:'400',share:'0.5',documentId:'decision',
    input:{...scope,productKey:'p',section:1,origin:'production_rf',baseMassGrams:'800000',normPercent:30,
     materials:[{id:'m1',kind:'primary',usedGrams:'400000',verified:true},
      {id:'m2',kind:'secondary',origin:'RF',alreadyCredited:false,usedGrams:'400000',verified:true}],
     confirmation:{...scope,verified:true,kind:'ROP_1991',reference:'Решение',productKey:'p',
      confirmedBaseGrams:'800000',eligibleGrams:'400000',totalGrams:'800000',date:'2026-11-25'}}}};
  const makeReview=(kg,secondary=false)=>({...scope,status:'CONFIRMED',
   journalBindings:Object.fromEntries(operations.map(op=>[op.id,workingJournalBinding(op)])),
   versions:{dt:'v1',decision:'r1',m1:'v1',m2:'v1'},
   positions:[{rowId:'p',group:1,grossKg:'1000',exportReview:{operationId:'e',documentId:'dt',kg,
    reference:'ДТ 1',exporter:'Самостоятельно',lines:[{...scope,lotId:'p',documentType:'DT',
     documentNumber:'N1',documentLine:'1',grams:String(Number(kg)*1000),evidenceVerified:true}]},
    ...(secondary?{secondaryReview:structuredClone(secondaryReview)}:{})}]});
  const publish=(expectedRevision,review,authorize=()=>true,reviewId=randomUUID())=>publishVerifiedExportSecondary({
   pool,...scope,session:{authenticated:true},reviewId,expectedRevision,authorize,loadReview:()=>review});
  const read=(entries=operations)=>loadWorkingEvidence({pool,...scope,operations:entries});
  const calculation=async()=>workContext(organizationId,state,[],await read(),year);
  assert.equal((await calculation()).calculation.requiredKg,300);
  await assert.rejects(publish(null,makeReview('20'),()=>false),{reason:'FORBIDDEN'});
  await assert.rejects(publish(null,makeReview('201')),{reason:'REVIEWED_MOVEMENT_CAPACITY'});
  const mismatchedDecision=makeReview('40',true);
  mismatchedDecision.versions.decision='r2';
  await assert.rejects(publish(null,mismatchedDecision),{reason:'SECONDARY_DECISION_VERSION_MISMATCH'});
  assert.equal((await calculation()).calculation.requiredKg,300);
  const duplicateExportLine=makeReview('40');
  const exportLine=duplicateExportLine.positions[0].exportReview.lines[0];
  exportLine.grams='20000';
  duplicateExportLine.positions[0].exportReview.lines.push({...exportLine,documentNumber:' N1 ',documentLine:' 1 '});
  await assert.rejects(publish(null,duplicateExportLine),{reason:'DOCUMENT_LINE_REUSED'});
  assert.equal((await calculation()).calculation.requiredKg,300);
  const duplicateSecondaryClaim=makeReview('40',true);
  const secondary=duplicateSecondaryClaim.positions[0].secondaryReview;
  secondary.newClaims[0].grams='200000';
  secondary.newClaims.push({...secondary.newClaims[0]});
  await assert.rejects(publish(null,duplicateSecondaryClaim),{reason:'DUPLICATE_CLAIM'});
  assert.equal((await calculation()).calculation.requiredKg,300);
  const first=await publish(null,makeReview('40'));
  assert.equal((await calculation()).calculation.requiredKg,288);
  const contenders=await Promise.allSettled([publish(first.revision,makeReview('200',true)),
   publish(first.revision,makeReview('200',true))]);
  const [success]=contenders.filter(r=>r.status==='fulfilled');
  if(!success)throw contenders[0].reason;
  assert.equal(contenders.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(contenders.find(r=>r.status==='rejected').reason.reason,'REVIEW_REVISION_CONFLICT');
  const result=await calculation();
  assert.equal(result.calculation.requiredKg,120);
  assert.equal(result.record.exportKg,'200');
  assert.ok(result.reportSources.PP1990_APP1.includes('decision'));
  const formId='PP1990_APP1',session={authenticated:true,subjectId:'test'};
  const report=await prepareProtectedReport({session,authorize:()=>true,
   request:{...scope,formId,sourceIds:result.reportSources[formId]},
   loadReportContext:context=>({...context,authenticated:true,serverEvidenceVerified:true,input:result.reports[formId]})});
  assert.equal(report.status,'STAGING_PREPARED_REPORT',report.reason);
  assert.equal(report.draft.tables[1].rows.length,1);
  assert.equal((await read([source,{...exportOperation,reference:'Изменено'},secondaryOperation])).reason,
   'VERIFIED_JOURNAL_EVIDENCE_OUTDATED');
  const stale=makeReview('20');
  stale.journalBindings.e='older-version';
  await assert.rejects(publish(success.value.revision,stale),{reason:'REVIEWED_OPERATION_CHANGED'});
  const revokeId=randomUUID();
  await publish(success.value.revision,{...scope,status:'REVOKED'},()=>true,revokeId);
  assert.equal((await calculation()).calculation.requiredKg,300);
  const {rows:[history]}=await pool.query(`select count(*)::int as total,count(*) filter(where verified)::int as active
   from mirlex2_pp1990_750_snapshot where organization_id=$1`,[organizationId]);
  assert.deepEqual(history,{total:3,active:1});
  await assert.rejects(publish(undefined,{...scope,status:'REVOKED'}),{reason:'INVALID_REVIEW_SCOPE'});
  const {rows:[tombstone]}=await pool.query(
   "select input->>'revision' as revision from mirlex2_pp1990_750_snapshot where organization_id=$1 and verified",
   [organizationId]);
  await assert.rejects(publish(tombstone.revision,makeReview('20'),()=>true,revokeId),{reason:'REVIEW_ALREADY_PUBLISHED'});

  const nextYear=year+1;
  const next=[{...source,id:'p2',date:'2027-03-01'},
   {...exportOperation,id:'e2',sourceOperationId:'p2',date:'2027-03-01'}];
  await pool.query('update mirlex2_demo_scenario set operations=$2::jsonb where organization_id=$1',
   [organizationId,JSON.stringify([...operations,...next])]);
  const reused=makeReview('20');
  reused.year=nextYear;
  reused.journalBindings=Object.fromEntries(next.map(op=>[op.id,workingJournalBinding(op)]));
  Object.assign(reused.positions[0],{rowId:'p2'});
  Object.assign(reused.positions[0].exportReview,{operationId:'e2'});
  Object.assign(reused.positions[0].exportReview.lines[0],{lotId:'p2',year:nextYear});
  await assert.rejects(publishVerifiedExportSecondary({pool,organizationId,year:nextYear,
   session:{authenticated:true},reviewId:randomUUID(),expectedRevision:null,authorize:()=>true,
   loadReview:()=>reused}),{reason:'REVIEWED_DOCUMENT_PERIOD_REUSE'});
  // Every replacement starts from the original 1 000 kg lot, without carrying forward
  // the previous export deduction. Check the mass in kilograms using an independent balance.
  const seeded=random(14861991);
  let revision=tombstone.revision;
  for(let sample=0;sample<16;sample++){
   const exported=10*(1+seeded(20));
   const replacement=await publish(revision,makeReview(String(exported)));
   assert.equal((await calculation()).calculation.requiredKgExact,String((1000-exported)*3/10),
    'seed 14861991, sample '+sample);
   revision=replacement.revision;
  }
 }finally{await pool.end();}
});

test('Manual 29.12 item 3.6 precise journal source with verified export and secondary reservation',async()=>{
 const pool=new pg.Pool({connectionString:process.env.MIRLEX_STAGING_DATABASE_URL,options:'-c search_path=cabinet2_staging'});
 try{
  assert.equal((await pool.query('select current_database() as db')).rows[0].db,'mirlex_cabinet2_test');
  await pool.query('create schema if not exists cabinet2_staging');
  assert.equal((await pool.query('select current_schema() as schema')).rows[0].schema,'cabinet2_staging');
  for(const file of ['./work-schema.sql','../server/pp1990-750-accounting.sql'])await pool.query(await readFile(new URL(file,import.meta.url),'utf8'));
  const scope={organizationId:randomUUID(),year:2026};const {organizationId,year}=scope;
  const source={id:'p',type:'production',date:'2026-03-01',quantity:'1000.000000001',reference:'Выпуск',code:'13.92.11.110',name:'Одеяла (кроме электрических одеял)'};
  const exportOperation={...source,id:'e',type:'export',quantity:'200.000000001',sourceOperationId:'p',reference:'Вывоз'};
  const secondaryOperation={...source,id:'s',type:'secondary',quantity:'500.000000001',sourceOperationId:'p',reference:'Вторсырьё'};
  const operations=[source,exportOperation,secondaryOperation];
  const state={name:'Испытательное предприятие',operations,profileDetails:{activities:['production'],flags:['export','secondary'],inn:'0199999992',kpp:'987654321',ogrn:'1260199999993',address:'Тестовый офис',preparerName:'Эколог',legalForm:'ООО',registrationDocument:'Лист записи',okved:'13.92',okato:'12345678',oktmo:'12345678',phone:'+70000000000',preparerPosition:'Эколог'}};
  await pool.query('insert into mirlex2_demo_scenario(organization_id,name,gross_kg,operations,profile_details) values ($1,$2,\'0\',$3::jsonb,$4)',[organizationId,state.name,JSON.stringify(operations),state.profileDetails]);
  const line={...scope,sourceId:'m2',lineId:'1',grams:'400000',evidenceVerified:true};
  const decision={...scope,procedure:'ROP_SECONDARY',decisionId:'decision',revisionId:'r1',state:'CONFIRMED',grams:'400000',evidenceVerified:true};
  const review={...scope,status:'CONFIRMED',journalBindings:Object.fromEntries(operations.map(op=>[op.id,workingJournalBinding(op)])),
   versions:{dt:'v1',decision:'r1',m1:'v1',m2:'v1'},positions:[{rowId:'p',group:1,grossKg:source.quantity,
    exportReview:{operationId:'e',documentId:'dt',kg:'200',reference:'ДТ 1',exporter:'Самостоятельно',lines:[{...scope,lotId:'p',documentType:'DT',documentNumber:'N1',documentLine:'1',grams:'200000',evidenceVerified:true}]},
    secondaryReview:{operationId:'s',decision,lineSources:[line],newClaims:[{...line,procedure:'ROP_SECONDARY',decisionId:'decision',revisionId:'r1',claimId:'c1'}],mapping:{name:'Вторичное сырьё',code:'13.10',kg:'400',share:'0.5',documentId:'decision',
     input:{...scope,productKey:'p',section:1,origin:'production_rf',baseMassGrams:'800000',normPercent:30,materials:[{id:'m1',kind:'primary',usedGrams:'400000',verified:true},{id:'m2',kind:'secondary',origin:'RF',alreadyCredited:false,usedGrams:'400000',verified:true}],confirmation:{...scope,verified:true,kind:'ROP_1991',reference:'Решение',productKey:'p',confirmedBaseGrams:'800000',eligibleGrams:'400000',totalGrams:'800000',date:'2026-11-25'}}}}}]};
  const publish=(expectedRevision,review)=>publishVerifiedExportSecondary({pool,...scope,session:{authenticated:true},reviewId:randomUUID(),expectedRevision,authorize:()=>true,loadReview:()=>review});
  const read=(entries=operations)=>loadWorkingEvidence({pool,...scope,operations:entries});
  const before=workContext(organizationId,state,[],await read(),year);
  assert.equal(before.record.grossKg,'1000.000000001');assert.equal(before.record.exportKg,'0');
  const extra=structuredClone(review);extra.positions[0].exportReview.kg='201';extra.positions[0].exportReview.lines[0].grams='201000';
  await assert.rejects(publish(null,extra),{reason:'REVIEWED_MOVEMENT_CAPACITY'});
  const saved=await publish(null,review);
  assert.ok(saved.revision);
  const result=workContext(organizationId,state,[],await read(),year);
  assert.equal(result.record.grossKg,'1000.000000001');
  assert.equal(result.record.exportKg,'200');
  assert.equal(result.calculation.requiredKgExact,'120');
  assert.equal(result.calculation.positions[0].grossKg,'1000.000000001');
  assert.equal(result.calculation.positions[0].normBaseKg,'800');
  const formId='PP1990_APP1';
  const report=await prepareProtectedReport({session:{authenticated:true,subjectId:'test'},authorize:()=>true,request:{...scope,formId,sourceIds:result.reportSources[formId]},loadReportContext:context=>({...context,authenticated:true,serverEvidenceVerified:true,input:result.reports[formId]})});
  assert.equal(report.status,'STAGING_PREPARED_REPORT',report.reason);
  assert.equal(report.draft.tables[1].rows.length,1);
  assert.equal((await read([source,{...exportOperation,quantity:'200.000000002'},secondaryOperation])).reason,'VERIFIED_JOURNAL_EVIDENCE_OUTDATED');
  const foreign=await loadWorkingEvidence({pool,organizationId:randomUUID(),year,operations});
  assert.equal(foreign.evidence,undefined);
 }finally{await pool.end();}
});
