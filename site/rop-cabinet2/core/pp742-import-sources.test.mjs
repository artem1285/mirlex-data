import test from 'node:test';
import assert from 'node:assert/strict';
import {build742DraftFromImportSources} from './pp742-import-sources.mjs';
const org={id:'org',type:'legal',name:'Тест',legalForm:'ООО',inn:'1234567890',kpp:'123456789',ogrn:'1234567890123',address:'Адрес',registrationDocument:'Запись',okved:'22.22',okato:'12345678',oktmo:'12345678',phone:'0000000000',preparerName:'Тест',preparerPosition:'Эколог',roles:['importer']};
const row={id:'r1',massRowId:'r1',organizationId:'org',year:2028,table:1,group:1,origin:'import_non_eaeu',sourceVerified:true,recyclingEvidenceVerified:true,importSourceDocumentIds:['doc1'],importMassFields:{name:'Товар',tnved:'1234567890',tnName:'Позиция',grossKg:'4',exportKg:'0',priorExportKg:'0',componentsKg:'0',selfComponentsKg:'0',transferredComponentsKg:'0',normPercent:50},currentKg:'0',priorKg:'0',selfRecycledKg:'0',contractRecycledKg:'0'};
const args={organizationId:'org',year:2028,appendix:2,organization:org,attachments:[],serverEvidenceVerified:true,rows:[row]};
const line=(documentId,lineId,massKg,rowId='r1')=>({organizationId:'org',year:2028,documentId,lineId,massKg,rowId,eventDate:'2028-01-01',experimentStatus:'not_applicable',ownershipVerified:true,sourceVerified:true});
test('prospective PP742 uses exact verified source-line mass and document identities',()=>{
 const lines=[line('doc1','1','1.125'),line('doc1','2','2.875')];
 const result=build742DraftFromImportSources(args,lines);
 assert.equal(result.status,'STAGING_REPORT_DRAFT',result.reason);
 assert.equal(result.canFileWithAuthority,false);
 assert.equal(result.tables[0].rows[0].cells.find(c=>c.key==='feeMassKg').value,'2');
 assert.equal(build742DraftFromImportSources({...args,rows:[{...row,importMassFields:{...row.importMassFields,grossKg:'5'}}]},lines).reason,'IMPORT_SOURCE_RECONCILIATION_CONFLICT');
 assert.equal(build742DraftFromImportSources({...args,rows:[{...row,importSourceDocumentIds:['other']}]},lines).reason,'IMPORT_SOURCE_RECONCILIATION_CONFLICT');
 assert.equal(build742DraftFromImportSources(args,[line('doc1','1','1'),line('doc1','1','3')]).reason,'DUPLICATE_SOURCE_LINE');
 assert.equal(build742DraftFromImportSources(args,[{...line('doc1','1','4'),ownershipVerified:false}]).reason,'UNVERIFIED_SOURCE_LINE');
 const transfer={...row,importMassFields:{...row.importMassFields,componentsKg:'1',transferredComponentsKg:'1',
  endProductNames:'Товар',endProductCodes:'01.11'}};
 assert.equal(build742DraftFromImportSources({...args,rows:[transfer]},lines).reason,'COMPONENT_TRANSFER_DOCUMENTS_REQUIRED');
 transfer.importMassFields.componentRecipients='Получатель';
 transfer.importMassFields.componentDocs='Договор передачи';
 assert.equal(build742DraftFromImportSources({...args,rows:[transfer]},lines).status,'STAGING_REPORT_DRAFT');
});
test('prospective PP742 blocks source omission, cross-row reuse and premature routes',()=>{
 assert.equal(build742DraftFromImportSources(args,[]).reason,'INVALID_SOURCE_CONTEXT');
 assert.equal(build742DraftFromImportSources({...args,year:2027},[line('doc1','1','4')]).reason,'PROSPECTIVE_IMPORT_ROUTE_REQUIRED');
 const second={...row,id:'r2',massRowId:'r2',importSourceDocumentIds:['doc1']};
 const lines=[line('doc1','1','4'),line('doc1','2','4','r2')];
 assert.equal(build742DraftFromImportSources({...args,rows:[row,second]},lines).reason,'IMPORT_DOCUMENT_SHARED_ACROSS_ROWS');
});

test('equivalent decimal formatting reconciles without changing the source mass',()=>{
 const lines=[line('doc1','1','1.125'),line('doc1','2','2.875')];
 for(const grossKg of ['4.0','4.000','04.000']){
  const result=build742DraftFromImportSources({...args,rows:[{...row,importMassFields:{...row.importMassFields,grossKg}}]},lines);
  assert.equal(result.status,'STAGING_REPORT_DRAFT',result.reason);
  assert.equal(result.tables[0].rows[0].cells.find(c=>c.key==='feeMassKg').value,'2');
 }
 for(const grossKg of ['4.001','4.0001','4e0','-4']){
  assert.equal(build742DraftFromImportSources({...args,rows:[{...row,importMassFields:{...row.importMassFields,grossKg}}]},lines).reason,'IMPORT_SOURCE_RECONCILIATION_CONFLICT');
 }
});


test('duplicate report row IDs cannot hide a missing aggregate row',()=>{
 const second={...row,id:'r2',massRowId:'r2',importSourceDocumentIds:['doc2']};
 const lines=[line('doc1','1','4'),line('doc2','1','4','r2')];
 const duplicate={...row,importSourceDocumentIds:['doc1']};
 assert.equal(build742DraftFromImportSources({...args,rows:[row,duplicate]},lines).reason,'IMPORT_REPORT_ROW_DUPLICATE');
 assert.equal(build742DraftFromImportSources({...args,rows:[row,second]},lines).status,'STAGING_REPORT_DRAFT');
});

test('protected PP742 appendix 2 reconciles source lines from the authorized accounting scope',async()=>{
 const {prepareProtectedReport}=await import('./protected-report-preparation.mjs');
 const session={authenticated:true,subjectId:'subject'};
 const request={organizationId:'org',year:2028,formId:'PP742_APP2',sourceIds:['doc1']};
 const lines=[line('doc1','1','1.125'),line('doc1','2','2.875')];
 const run=(importSourceLines,year=2028,attachments=[])=>prepareProtectedReport({session,request:{...request,year},
  authorize:async()=>true,loadReportContext:async scope=>({...scope,authenticated:true,
   serverEvidenceVerified:true,input:{...args,importSourceLines,attachments}})});
 const result=await run(lines);
 assert.equal(result.status,'STAGING_PREPARED_REPORT',result.reason);
 assert.equal(result.canFileWithAuthority,false);
 assert.equal(await run(undefined).then(x=>x.reason),'IMPORT_SOURCE_LINES_REQUIRED');
 assert.equal(await run([{...lines[0],documentId:'foreign'}]).then(x=>x.reason),'IMPORT_SOURCE_SCOPE');
 assert.equal(await run([lines[0]]).then(x=>x.reason),'IMPORT_SOURCE_RECONCILIATION_CONFLICT');
 const attachment={documentId:'doc1',name:'Тестовый документ',verified:true};
 assert.equal((await run(lines,2028,[attachment])).status,'STAGING_PREPARED_REPORT');
 assert.equal((await run(lines,2028,[{...attachment,documentId:'foreign'}])).reason,'IMPORT_ATTACHMENT_SCOPE');
 assert.equal(await run(lines,2027).then(x=>x.reason),'APPENDIX2_SUSPENDED_UNTIL_2028');
 assert.equal((await run([{...lines[0],eventDate:'2027-12-31',experimentStatus:'applicable'}])).reason,'PP750_SPECIAL_ROUTE_REQUIRES_VERIFICATION');
 assert.equal((await run([{...lines[0],eventDate:'2029-01-01'}])).reason,'IMPORT_REPORTING_YEAR_CONFLICT');
});

test('PP742 accounting binds act, contract, recycler and prior balance through export',async()=>{
 const {prepareProtectedReport}=await import('./protected-report-preparation.mjs');
 const {exportPreparedReport}=await import('./prepared-report-export.mjs');
 const {buildDraftRevision}=await import('./draft-revisions.mjs');
 const session={authenticated:true,subjectId:'subject'};
 const request={organizationId:'org',year:2028,formId:'PP742_APP2',sourceIds:['doc1','act','contract','prior']};
 const scope={organizationId:'org',year:2028};
 const draftRow={...row,currentKg:undefined,priorKg:undefined,selfRecycledKg:undefined,contractRecycledKg:undefined};
 const operation={...scope,id:'operation',rowId:'r1',group:1,obligationId:'r1',mode:'contract',
  registryNumber:'Реестр 17',actDate:'2029-01-10',recyclingDate:'2028-12-01',actDocumentId:'act',contractDocumentId:'contract',
  selfRecycledKg:'0',contractRecycledKg:'1.25',outputName:'Продукция',outputOkpd:'01.11',outputKg:'1',
  verified:true,registryVerified:true,allocationVerified:true,allocationIds:['reservation']};
 const documents=[{documentId:'act',name:'Акт 1',kind:'recycling_act'},
  {documentId:'contract',name:'Договор 1',kind:'recycling_contract'}].map(d=>({...d,...scope,verified:true}));
 const prior={...scope,rowId:'r1',group:1,sourceYear:2027,sourceFormId:'PP742_APP1',sourceReportId:'prior',sourceRowId:'old',
  creditedKg:'0.25',certifiedExcessKg:'0.5',verified:true,reservationVerified:true,identityVerified:true};
 const accounting={operations:[operation],documents,priorBalances:[prior]};
 const run=recyclingAccounting=>prepareProtectedReport({session,request,authorize:async()=>true,
  loadReportContext:async authorized=>({...authorized,authenticated:true,serverEvidenceVerified:true,
   input:{...args,rows:[draftRow],submissionDate:'2029-04-15',importSourceLines:[line('doc1','1','4')],recyclingAccounting}})});
 const result=await run(accounting);
 assert.equal(result.status,'STAGING_PREPARED_REPORT',result.reason);
 assert.equal(result.draft.footnotes[47].includes('копии актов'),true);
 assert.equal(Object.keys(result.draft.footnotes).length,47);
 const cell=key=>result.draft.tables[0].rows[0].cells.find(c=>c.key===key).value;
 assert.equal(cell('priorKg'),'0.25');
 assert.equal(cell('currentKg'),'1.25');
 assert.equal(cell('creditedKg'),'1.5');
 assert.equal(cell('feeMassKg'),'0.5');
 assert.equal(cell('registryNumber'),'Реестр 17');
 assert.equal(cell('actRefs'),'Акт 1');
 assert.equal(cell('contractRefs'),'Договор 1');
 assert.deepEqual(result.draft.attachments.map(d=>d.documentId),['act','contract']);
 const revision={...buildDraftRevision({...request,reportId:'pp742',body:result}),persisted:true};
 for(const format of ['html','xlsx','xls']){
  const file=exportPreparedReport({prepared:result,revision,format});
  assert.equal(file.status,'STAGING_EXPORT_PACKAGE',file.reason);
  const content=format==='xlsx'?Buffer.from(file.content,'base64').toString('utf8'):file.content;
  assert.match(content,/номер реестровой записи в реестре утилизаторов/);
  assert.match(content,/Договор 1/);
  assert.match(content,/копии актов утилизации/);
 }
 assert.equal((await run({...accounting,documents:documents.slice(0,1)})).reason,'PP742_SUPPORTING_DOCUMENT_REQUIRED');
 assert.equal((await run({...accounting,operations:[{...operation,registryVerified:false}]})).reason,'PP742_OPERATION_SCOPE');
 assert.equal((await run({...accounting,operations:[{...operation,recyclerExcludedOn:'2029-01-01'}]})).reason,'PP742_ACT_DATE_OR_PERIOD');
 assert.equal((await run({...accounting,operations:[{...operation,recyclingDate:'2029-01-01'}]})).reason,'PP742_ACT_DATE_OR_PERIOD');
 assert.equal((await run({...accounting,operations:[operation,{...operation,id:'another'}]})).reason,'RECYCLER_ALLOCATION_REUSED');
 assert.equal((await run({...accounting,priorBalances:[{...prior,sourceYear:2026}]})).reason,'PP742_PRIOR_BALANCE_SCOPE');
 assert.equal((await run({...accounting,priorBalances:[{...prior,creditedKg:'0.75'}]})).reason,'PP742_PRIOR_BALANCE_EXCEEDED');
});
