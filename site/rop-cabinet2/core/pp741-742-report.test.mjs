import test from 'node:test';
import assert from 'node:assert/strict';
import {build741Draft,PP741_TABLES} from './pp741-report.mjs';
import {buildDraftRevision} from './draft-revisions.mjs';
import {prepareProtectedReport} from './protected-report-preparation.mjs';
import {exportPreparedReport} from './prepared-report-export.mjs';
import {build742Draft,PP742_TABLES} from './pp742-report.mjs';
import {calculateBlock2Bundle} from './block2-bundle.mjs';
import {block2Fixture} from '../server/block2-integration-fixture.mjs';
const organization={id:'org',type:'legal',name:'Тестовая организация',legalForm:'ООО',inn:'1234567890',kpp:'123456789',ogrn:'1234567890123',address:'Тестовый адрес',registrationDocument:'Тестовая запись',okved:'22.22',okato:'12345678',oktmo:'12345678',phone:'0000000000',preparerName:'Тест',preparerPosition:'Эколог',roles:['producer','importer']};
const scope={organizationId:'org',year:2026,appendix:1,organization,attachments:[],serverEvidenceVerified:true};
const row={id:'r1',organizationId:'org',year:2026,table:1,origin:'production_rf',name:'Тестовый товар',okpd:'22.22.19',group:1,grossKg:'100000',normPercent:50,sourceVerified:true,classificationVerified:true,annual741RouteVerified:true,exportKg:'0',priorExportKg:'0',componentsKg:'0',defectiveKg:'0',secondaryProductKg:'0',selfComponentsKg:'0',transferredComponentsKg:'0',inputKg:'0',ownInputKg:'0',receivedInputKg:'0',sourceRefs:['invoice-1']};
const cell=(draft,t,k)=>draft.tables.find(x=>x.table===t).rows[0].cells.find(x=>x.key===k).value;
test('PP741 and PP742 exact numbered table widths from RPN editions',()=>{
 assert.deepEqual(PP741_TABLES.map(t=>t.columns.length),[34,15,8,10]);
 assert.deepEqual(PP742_TABLES.map(t=>t.columns.length),[20,28,21,33,28]);
 for(const t of [...PP741_TABLES,...PP742_TABLES])assert.equal(new Set(t.columns.map(c=>c.key)).size,t.columns.length);
});
test('PP741 annual report uses exact mass balance and no previous export deduction in column 31',()=>{
 const r={...row,exportKg:'1000',priorExportKg:'2000',priorExportFeePaidVerified:true,exportDocs:'DT',exporters:'Лицо',exportEvidenceVerified:true};
 const x=build741Draft({...scope,rows:[r]});
 assert.equal(x.status,'STAGING_REPORT_DRAFT',x.reason);
 assert.equal(cell(x,1,'obligationKg'),'99000');
 assert.equal(cell(x,1,'requiredKg'),'49500');
 assert.equal(build741Draft({...scope,rows:[{...r,priorExportFeePaidVerified:false}]}).reason,'PRIOR_EXPORT_FEE_EVIDENCE_REQUIRED');
 assert.equal(x.canFileWithAuthority,false);
 assert.equal(build741Draft({...scope,rows:[{...r,requiredKg:'1'}]}).reason,'REQUIRED_MASS_CONFLICT');
 assert.equal(build741Draft({...scope,rows:[{...row,origin:'import_non_eaeu',tnName:'Товар',tnved:'1234567890',experimentAnnualRoute:true}]}).reason,'ANNUAL_ROUTE_UNVERIFIED');
});
test('PP741 appendix 2 only verified experiment pre-release or prospective post-transition import',()=>{
 const r={...row,origin:'import_non_eaeu',tnName:'Товар',tnved:'1234567890',releaseDate:'2026-09-01',preRelease741RouteVerified:true,shipment:{kind:'goods',productListed:true,classificationVerified:true}};
 const x=build741Draft({...scope,appendix:2,releaseDate:r.releaseDate,importDate:'2026-08-31',rows:[r]});
 assert.equal(x.importDate,'2026-08-31');
 assert.equal(build741Draft({...scope,appendix:2,releaseDate:r.releaseDate,importDate:'2026-02-31',rows:[r]}).reason,'IMPORT_DATE_INVALID');
 assert.equal(x.status,'STAGING_REPORT_DRAFT',x.reason);
 assert.equal(cell(x,1,'requiredKg'),'50000');
 const invalid={...r,releaseDate:'2026-08-31'};
 assert.equal(build741Draft({...scope,appendix:2,releaseDate:invalid.releaseDate,rows:[invalid]}).reason,'PRE_RELEASE_EXPERIMENT_SCOPE');
});
test('PP741 annual draft transfers verified accounting mass and rounds after summing',()=>{
 const massEntryMapping={mappingVerified:true,reportForm:'741:1',reportTable:'1',reportRowKey:'p',fields:{grossKg:'grossMass'}};
 const mappedRow={...row,massEntryMapping,grossKg:undefined};
 const source={organizationId:'org',year:2026,reportForm:'741:1',reportTable:'1',reportRowKey:'p',massField:'grossMass',verified:true};
 const massEntries=[
  {...source,id:'a',sourceLineKey:'invoice-1:1',mass:'0.3',unit:'kg'},
  {...source,id:'b',sourceLineKey:'invoice-1:2',mass:'0.0003',unit:'t'}
 ];
 const input={...scope,rows:[mappedRow],massEntries};
 const draft=build741Draft(input);
 assert.equal(draft.status,'STAGING_REPORT_DRAFT',draft.reason);
 assert.equal(cell(draft,1,'grossKg'),'1');
 assert.equal(cell(draft,1,'requiredKg'),'0.5');
 assert.equal(build741Draft({...input,rows:[{...mappedRow,grossKg:'0'}]}).reason,'ROUNDED_MASS_INPUT_CONFLICT');
 assert.equal(build741Draft({...input,rows:[mappedRow,{...mappedRow,id:'r2'}]}).reason,'MASS_SOURCE_MISSING_OR_REUSED');
 assert.equal(build741Draft({...input,massEntries:[massEntries[0],{...massEntries[1],organizationId:'other'}]}).reason,'MASS_SOURCE_SCOPE');
 assert.equal(build741Draft({...input,massEntries:[...massEntries,massEntries[0]]}).reason,'DUPLICATE_SOURCE');
 assert.equal(build741Draft({...input,rows:[row]}).reason,'UNMAPPED_MASS_SOURCE');
 const tiny={...mappedRow,exportKg:undefined,massEntryMapping:{...massEntryMapping,fields:{grossKg:'grossMass',exportKg:'exportMass'}}};
 assert.equal(build741Draft({...input,rows:[tiny],massEntries:[
  massEntries[0],{...massEntries[1],massField:'exportMass',mass:'0.4',unit:'kg'}
 ]}).reason,'NEGATIVE_OBLIGATION');
});
test('PP741 protected draft groups accounting rows and exports source headings for both appendices',async()=>{
 const packaging={...row,id:'p1',table:2,origin:'import_non_eaeu',name:'Упаковка ввезённого товара',materialLetter:'PAP',materialCode:'20'};
 const annualRows=[
  {...row,group:31,name:'Упаковка, произведённая в России'},
  {...row,id:'r2',group:1},
  {...row,id:'r3',group:31},
  {...packaging,origin:'import_eaeu'}
 ];
 const releaseDate='2026-09-01';
 const shipment={kind:'goods',productListed:true,classificationVerified:true};
 const shipmentRows=[
  {...row,origin:'import_non_eaeu',tnName:'Товар',tnved:'1234567890',shipment},
  {...packaging,shipment:{...shipment,kind:'packaging_of_goods',packagingRopListed:true}}
 ].map(r=>({...r,releaseDate,preRelease741RouteVerified:true}));
 for(const [appendix,rows] of [[1,annualRows],[2,shipmentRows]]){
  const formId='PP741_APP'+appendix;
  const session={authenticated:true,subjectId:'subject'};
  const request={organizationId:'org',year:2026,formId,sourceIds:['invoice-1']};
  const prepared=await prepareProtectedReport({session,request,authorize:async()=>true,
   loadReportContext:async()=>({...session,...request,serverEvidenceVerified:true,
    input:{organization,attachments:[{documentId:'invoice-1',name:'Подтверждающий документ',verified:true}],
     signatory:{name:'Тестовый подписант',date:'2026-11-30'},releaseDate,importDate:'2026-08-31',rows}})});
  assert.equal(prepared.draft?.signatory.name,'Тестовый подписант');
  assert.notEqual(prepared.draft.signatory.name,prepared.draft.organization.preparerName);
  assert.equal(prepared.status,'STAGING_PREPARED_REPORT',prepared.reason);
  const notes=prepared.draft.footnotes;
  assert.equal(Object.keys(notes).length,appendix===1?37:12);
  for(const table of prepared.draft.tables)for(const col of table.columns){
   const reference=col.statutoryHeading.match(/<(\d+)>$/);
   if(reference)assert.ok(notes[reference[1]],col.statutoryHeading);
  }
  const [products,packages]=prepared.draft.tables;
  assert.deepEqual(products.rows.map(r=>[r.id,r.cells[0].value]),
   appendix===1?[['r2','1'],['r1','2'],['r3','3']]:[['r1','1']]);
  assert.equal(packages.rows[0].id,'p1');
  const revision={...buildDraftRevision({...request,reportId:'mass-'+appendix,body:prepared}),persisted:true};
  for(const format of ['html','xls','xlsx']){
   const output=exportPreparedReport({prepared,revision,format});
   assert.equal(output.status,'STAGING_EXPORT_PACKAGE',output.reason);
   assert.equal(output.canFileWithAuthority,false);
   const content=format==='xlsx'?Buffer.from(output.content,'base64').toString('utf8'):output.content;
   assert.match(content,appendix===1?/Наименование товара &lt;2&gt;/:/Наименование товара, упаковки &lt;2&gt;/);
   assert.match(content,appendix===1?/Наименование упаковки &lt;28&gt;/:/Наименование упаковки &lt;8&gt;/);
   assert.match(content,/Раздел I\. Общие сведения &lt;1&gt;/);
   assert.match(content,/Раздел II\. Информация/);
   assert.match(content,/Идентификационный номер налогоплательщика/);
   assert.match(content,appendix===1?/Отчетный год/:/Дата ввоза товара, упаковки/);
   if(appendix===2)assert.match(content,/2026-08-31/);
   if(format==='html'&&appendix===1)assert.match(content,/<th scope="colgroup" colspan="4">Информация о товаре, вывезенном/);
   assert.match(content,/Подтверждающий документ/);
   assert.match(content,/Тестовый подписант/);
   assert.match(content,appendix===1?/копии документов, подтверждающих вывоз/:/уведомление о намерении самостоятельной утилизации/);
   if(appendix===1){
    const firstBand=content.split('Графы 15–30')[0];
    assert.equal(firstBand.split('Группа № 31').length,2);
   }
  }
 }
});
test('PP742 current-year rows auto-fill from actual PP741 draft and Block2 calculation',()=>{
 const massReport=build741Draft({...scope,rows:[row]});
 const f=block2Fixture();
 const input={...f.trusted,priorExports:[],decisions:[],serverEvidenceVerified:true,allocationControl:{...f.trusted.allocationControl,serverReservationVerified:true}};
 const calculation=calculateBlock2Bundle(input,f.trusted.rateData);
 assert.equal(calculation.status,'STAGING_BLOCK2_BUNDLE',calculation.reason);
 const recycle={id:'recycle1',organizationId:'org',year:2026,group:1,table:1,massRowId:'r1',calculationRowId:'r1',sourceVerified:true,recyclingEvidenceVerified:true,currentKg:'4000',priorKg:'2000',priorReportVerified:true,selfRecycledKg:'0',contractRecycledKg:'4000',registryNumber:'registry',actRefs:'act1',contractRefs:'contract1',outputName:'Продукция',outputOkpd:'22.22.19',outputKg:'4000'};
 const x=build742Draft({...scope,massReport,calculation,rows:[recycle]});
 assert.equal(x.status,'STAGING_REPORT_DRAFT',x.reason);
 assert.equal(cell(x,1,'requiredKg'),'50000');
 assert.equal(cell(x,1,'creditedKg'),'6000');
 assert.equal(Object.keys(x.footnotes).length,48);
 for(const table of x.tables)for(const column of table.columns){
  const note=column.statutoryHeading.match(/<(\d+)>$/);
  if(note)assert.ok(x.footnotes[note[1]]);
 }
 assert.equal(cell(x,1,'feeMassKg'),'44000');
 assert.equal(x.canFileWithAuthority,false);
 assert.equal(build742Draft({...scope,massReport,calculation,rows:[{...recycle,priorKg:'0'}]}).reason,'CALCULATION_MASS_CONFLICT');
 assert.equal(build742Draft({...scope,appendix:2,rows:[recycle]}).reason,'APPENDIX2_SUSPENDED_UNTIL_2028');
});

import {build1990App1Draft,PP1990_APP1_TABLES} from './pp1990-report.mjs';
import {build1990Application} from './pp1990-applications.mjs';
test('annual ecofee draft matches source report and exact calculation',()=>{
 const massReport=build741Draft({...scope,rows:[row]});
 const f=block2Fixture();
 const input={...f.trusted,priorExports:[],decisions:[],serverEvidenceVerified:true,rows:[{...f.trusted.rows[0],currentKg:'0',priorKg:'0'}],allocationControl:undefined};
 const calculation=calculateBlock2Bundle(input,f.trusted.rateData);
 assert.equal(calculation.status,'STAGING_BLOCK2_BUNDLE',calculation.reason);
 const x=build1990App1Draft({...scope,massReport,calculation,rows:[{massRowId:'r1',calculationRowId:'r1',table:1}]});
 assert.equal(x.status,'STAGING_REPORT_DRAFT',x.reason);
 assert.deepEqual(PP1990_APP1_TABLES.map(t=>t.columns.length),[11,16,12]);
 assert.equal(cell(x,1,'feeRub'),'500000');
 assert.equal(x.tables[0].summary.payableRub,'500000');
 assert.equal(x.canFileWithAuthority,false);
});
test('reconciliation, offset, refund applications are distinct and never authority decisions',()=>{
 const base={organizationId:'org',organization,applicationDate:'2026-11-30',signer:{name:'Тест',authorityVerified:true},serverEvidenceVerified:true,attachments:[{organizationId:'org',name:'Платеж',documentId:'p1',verified:true,kind:'payment'},{organizationId:'org',name:'Полномочия',documentId:'a1',verified:true,kind:'signer_authority'}]};
 assert.equal(build1990Application({...base,appendix:4}).status,'STAGING_APPLICATION_DRAFT');
 const x={...base,appendix:6,lastPaymentDate:'2025-04-15',reconciliation:{organizationId:'org',officialVerified:true,number:'1',date:'2026-11-01',availableKopecks:'10050'},requestedKopecks:'10050',payments:[{organizationId:'org',verified:true,number:'1',date:'2025-04-15'}],reason:'Переплата',calculationReference:'calc1'};
 assert.deepEqual(build1990Application(x).fields.amount,{rubles:'100',kopecks:'50'});
 assert.equal(build1990Application({...x,requestedKopecks:'10000'}).reason,'OFFSET_RECONCILIATION_MISMATCH');
 assert.equal(build1990Application({...x,appendix:8}).reason,'BANK_DETAILS_REQUIRED');
 assert.equal(build1990Application({...x,appendix:8,requestedKopecks:'10000',bank:{organizationId:'org',verified:true,name:'Тестовый банк',account:'0'.repeat(20),correspondentAccount:'1'.repeat(20)}}).status,'STAGING_APPLICATION_DRAFT');
 assert.equal(build1990Application({...x,appendix:7}).status,'BLOCKED');
 assert.equal(build1990Application({...x,applicationDate:'2029-01-01'}).reason,'THREE_YEAR_PERIOD_REVIEW');
});

import {build1990App2Draft,PP1990_APP2_TABLES} from './pp1990-report.mjs';
test('PP1990 app2 uses pre-release mass report and rate, no annual offsets',()=>{
 const r={...row,origin:'import_non_eaeu',tnName:'Товар',tnved:'1234567890',releaseDate:'2026-09-01',preRelease741RouteVerified:true,shipment:{kind:'goods',productListed:true,classificationVerified:true}};
 const massReport=build741Draft({...scope,appendix:2,releaseDate:r.releaseDate,rows:[r]});
 const rateData=block2Fixture().trusted.rateData;
 const input={...scope,massReport,rateData,rows:[{massRowId:'r1',table:1,group:1,preReleasePaymentRouteVerified:true}]};
 const x=build1990App2Draft(input);
 assert.equal(x.status,'STAGING_REPORT_DRAFT',x.reason);
 assert.deepEqual(PP1990_APP2_TABLES.map(t=>t.columns.length),[12,14]);
 assert.equal(cell(x,1,'feeRub'),'500000');
 assert.equal(x.tables[0].summary.payableRub,'500000');
 assert.equal(x.tables[0].summary.offsetRub,undefined);
 assert.equal(build1990App2Draft({...input,rows:[{...input.rows[0],preReleasePaymentRouteVerified:false}]}).reason,'PRE_RELEASE_PAYMENT_ROUTE_REQUIRED');
});

import {build1990App3Draft,PP1990_APP3_TABLES} from './pp1990-report.mjs';
test('annual import fee draft reconciles exact calculation and two numbered table schemas',()=>{
 const f=block2Fixture(),shipment={origin:'import_non_eaeu',releaseDate:'2026-09-01',kind:'goods',productListed:true,classificationVerified:true};
 const cr={...f.trusted.rows[0],route:'PP750',formId:'APP3_T1',shipmentScopeVerified:true,annualAggregationVerified:true,massEvidenceVerified:true,shipment,
 originEvidence:{verified:true,organizationId:'org',productKey:'product',year:2026,eventDate:'2026-09-01',origin:'import_non_eaeu',shipment},
 experimentAmounts:{requiredKg:10000,prepaidKg:0,creditedKg:0,guaranteeFeeKopecks:0,keyRateBasisPoints:0,securityScope:'none'}};
 const input={...f.trusted,rows:[cr],priorExports:[],decisions:[],allocationControl:undefined,serverEvidenceVerified:true};
 const calculation=calculateBlock2Bundle(input,f.trusted.rateData);
 assert.equal(calculation.status,'STAGING_BLOCK2_BUNDLE',calculation.reason);
 const source={organizationId:'org',year:2026,calculationRowId:'r1',sourceRowId:'annual1',sourceMappingVerified:true,annualImportAggregationVerified:true,sourceVerified:true,
 name:'Тестовый товар',tnName:'Тестовая позиция',tnved:'1234567890',group:1,table:1,sourceMode:'mass_fields',
 grossKg:'20000',exportKg:'0',componentsKg:'0',selfComponentsKg:'0',transferredComponentsKg:'0',obligationKg:'20000',normPercent:50,
 requiredKg:'10000',prepaidKg:'0',creditedKg:'0',guaranteeFeeKopecks:0,keyRateBasisPoints:0,securityScope:'none'};
 const args={...scope,calculation,rateData:f.trusted.rateData,rows:[source]};
 const x=build1990App3Draft(args);
 assert.equal(x.status,'STAGING_REPORT_DRAFT',x.reason);
 assert.deepEqual(PP1990_APP3_TABLES.map(t=>t.columns.length),[32,27]);
 assert.equal(cell(x,1,'feeRub'),'100000');
 assert.equal(x.tables[0].summary.payableRub,'100000');
 assert.equal(x.canFileWithAuthority,false);
 assert.equal(build1990App3Draft({...args,rows:[{...source,requiredKg:'1'}]}).reason,'NORMATIVE_MASS_CONFLICT');
 assert.equal(build1990App3Draft({...args,rows:[{...source,sourceMode:'omit_per_note4'}]}).reason,'NOTE4_SOURCE_REQUIRED');
});

import {expandReportRows} from './report-detail-rows.mjs';
test('PP742 separate recycler lines: total obligation once, each act and contract separately',()=>{
 const massReport=build741Draft({...scope,rows:[row]});
 const f=block2Fixture(),input={...f.trusted,priorExports:[],decisions:[],serverEvidenceVerified:true,allocationControl:{...f.trusted.allocationControl,serverReservationVerified:true}};
 const calculation=calculateBlock2Bundle(input,f.trusted.rateData);
 const base={organizationId:'org',year:2026,obligationId:'r1',group:1,verified:true,registryVerified:true,allocationVerified:true,mode:'contract',selfRecycledKg:'0',contractRecycledKg:'2000',outputName:'Продукция',outputOkpd:'22.22.19',outputKg:'2000'};
 const lines=[{...base,id:'a',allocationIds:['alloc1'],registryNumber:'reg1',actRefs:'act1',contractRefs:'contract1'},{...base,id:'b',allocationIds:['alloc2'],registryNumber:'reg2',actRefs:'act2',contractRefs:'contract2'}];
 const recycle={id:'rec',organizationId:'org',year:2026,group:1,table:1,massRowId:'r1',calculationRowId:'r1',sourceVerified:true,recyclingEvidenceVerified:true,currentKg:'4000',priorKg:'2000',priorReportVerified:true,selfRecycledKg:'0',contractRecycledKg:'4000',recyclerLines:lines};
 const args={...scope,massReport,calculation,rows:[recycle]};
 const x=build742Draft(args);assert.equal(x.status,'STAGING_REPORT_DRAFT',x.reason);
 const physical=expandReportRows(x.tables[0]),get=(r,k)=>r.cells.find(c=>c.key===k).value;
 assert.equal(physical.length,2);assert.equal(get(physical[0],'requiredKg'),'50000');assert.equal(get(physical[1],'requiredKg'),null);
 assert.equal(get(physical[0],'currentKg'),'4000');assert.equal(get(physical[0],'contractRecycledKg'),'2000');assert.equal(get(physical[1],'contractRecycledKg'),'2000');assert.equal(get(physical[1],'actRefs'),'act2');
 assert.equal(build742Draft({...args,rows:[{...recycle,recyclerLines:[lines[0],{...lines[1],allocationIds:['alloc1']}]}]}).reason,'RECYCLER_ALLOCATION_REUSED');
 assert.equal(build742Draft({...args,rows:[{...recycle,recyclerLines:[lines[0],{...lines[1],contractRecycledKg:'1999'}]}]}).reason,'RECYCLER_LINES_MASS_MISMATCH');
});
test('PP1990 app3 grouped guarantee expense once, deductions in both actual fee rows',()=>{
 const f=block2Fixture(),shipment={origin:'import_non_eaeu',releaseDate:'2026-09-01',kind:'goods',productListed:true,classificationVerified:true};
 const make=id=>({...f.trusted.rows[0],id,route:'PP750',formId:'APP3_T1',shipmentScopeVerified:true,annualAggregationVerified:true,massEvidenceVerified:true,shipment,
 originEvidence:{verified:true,organizationId:'org',productKey:'product',year:2026,eventDate:'2026-09-01',origin:'import_non_eaeu',shipment},
 experimentAmounts:{requiredKg:10000,prepaidKg:0,creditedKg:4000,guaranteeFeeKopecks:0,keyRateBasisPoints:1500,securityScope:'none'}});
 const rows=['a','b'].map(make),evidence=rows.map(r=>({id:'act-'+r.id,maximumKg:'4000',officialVerified:true,registryVerified:true,classificationVerified:true,legalPeriodVerified:true,documentVerified:true}));
 const allocationControl={evidence,serverReservationVerified:true,allocations:rows.map(r=>({id:'alloc-'+r.id,evidenceId:'act-'+r.id,kg:'4000',reportingYear:2026,obligationId:r.id,periodEligibilityVerified:true,groupEligibilityVerified:true,carryoverEligibilityVerified:true,externalPriorUseChecked:true}))};
 const claim={id:'gc',organizationId:'org',year:2026,verified:true,rows:rows.map(r=>({id:r.id,organizationId:'org',year:2026,table:'T1',requiredKg:10000,prepaidKg:0,creditedKg:4000,grossKopecks:6000000})),
 guarantees:[{id:'g',organizationId:'org',claimYear:2026,verified:true,previouslyClaimed:false,rowIds:['a','b'],feeKopecks:1000000,rateBasisPoints:1500,financialLedgerVerified:true,documentVerified:true}],application:{legalMappingVerified:true,persistentReservationVerified:true}};
 const calculation=calculateBlock2Bundle({...f.trusted,rows,priorExports:[],decisions:[],allocationControl,guaranteeClaims:[claim],serverEvidenceVerified:true},f.trusted.rateData);
 assert.equal(calculation.status,'STAGING_BLOCK2_BUNDLE',calculation.reason);
 const sourceRows=rows.map(r=>({organizationId:'org',year:2026,calculationRowId:r.id,sourceRowId:'src-'+r.id,sourceMappingVerified:true,annualImportAggregationVerified:true,sourceVerified:true,name:'Товар',tnName:'Позиция',tnved:'1234567890',group:1,table:1,sourceMode:'mass_fields',grossKg:'20000',exportKg:'0',componentsKg:'0',selfComponentsKg:'0',transferredComponentsKg:'0',obligationKg:'20000',normPercent:50,requiredKg:'10000',prepaidKg:'0',creditedKg:'4000',recyclingReportVerified:true,guaranteeFeeKopecks:0,keyRateBasisPoints:1500,securityScope:'none'}));
 const documents=[{id:'g',organizationId:'org',year:2026,verified:true,reference:'Гарантия 1 от 01.09.2026',feeKopecks:1000000,rateBasisPoints:1500}];
 const args={...scope,calculation,rateData:f.trusted.rateData,rows:sourceRows,guaranteeReportDocuments:documents};
 const x=build1990App3Draft(args);assert.equal(x.status,'STAGING_REPORT_DRAFT',x.reason);
 const [a,b]=x.tables[0].rows,get=(r,k)=>r.cells.find(c=>c.key===k).value;
 assert.equal(get(a,'guaranteeFeeRub'),'10000');assert.equal(get(b,'guaranteeFeeRub'),null);
 assert.equal(get(a,'deductionRub'),'2000');assert.equal(get(b,'deductionRub'),'2000');assert.equal(x.tables[0].summary.payableRub,'116000');
 assert.equal(build1990App3Draft({...args,guaranteeReportDocuments:[]}).reason,'GUARANTEE_REPORT_DOCUMENT');
});

test('historical paid export recognized by offset decision appears once in PP1990 app1 totals',()=>{
 const f=block2Fixture();
 const p=f.trusted.priorExports[0];
 const claim={...p,application:{...p.application,persistentReservationVerified:true,offsetDecisionId:'export-decision'}};
 const decision={id:'export-decision',organizationId:'org',applicableYear:2026,status:'approved',verified:true,reference:'Решение РПН 1',targetForm:'APP1_T1',availableKopecks:10000000,exportClaimId:p.id,exportReconciliationVerified:true};
 const input={...f.trusted,priorExports:[claim],decisions:[decision],serverEvidenceVerified:true,rows:[{...f.trusted.rows[0],currentKg:'0',priorKg:'0'}],allocationControl:undefined};
 const calculation=calculateBlock2Bundle(input,f.trusted.rateData);
 assert.equal(calculation.status,'STAGING_BLOCK2_BUNDLE',calculation.reason);
 assert.equal(calculation.results.settlement.totalPayableKopecks,'40000000');
 assert.equal(calculation.results.priorExports[0].offsetDecisionId,decision.id);
 const massReport=build741Draft({...scope,rows:[{...row,priorExportKg:'20000',priorExportFeePaidVerified:true,exportDocs:'ДТ',exporters:'Самостоятельно',exportEvidenceVerified:true}]});
 const d=build1990App1Draft({...scope,massReport,calculation,rows:[{massRowId:'r1',calculationRowId:'r1',table:1}]});
 assert.equal(d.status,'STAGING_REPORT_DRAFT',d.reason);
 assert.equal(d.tables[0].summary.grossRub,'500000');assert.equal(d.tables[0].summary.offsetRub,'100000');assert.equal(d.tables[0].summary.payableRub,'400000');
 assert.equal(calculateBlock2Bundle({...input,priorExports:[{...claim,application:{...claim.application,offsetDecisionId:undefined}}]},f.trusted.rateData).reason,'PRIOR_EXPORT_OFFSET_MAPPING_REQUIRED');
});


test('PP742 prospective imported rows require paid prior-export evidence and disjoint deductions',()=>{
 const fields={name:'Товар',tnName:'Позиция',tnved:'1234567890',grossKg:'100',exportKg:'10',priorExportKg:'5',componentsKg:'20',selfComponentsKg:'20',transferredComponentsKg:'0',normPercent:50,exportDocs:'DT',exporters:'Экспортёр',endProductNames:'Изделие',endProductCodes:'22.22'};
 const base={...scope,year:2028,appendix:2,rows:[{id:'future1',organizationId:'org',year:2028,group:1,table:1,origin:'import_non_eaeu',massRowId:'mass1',sourceVerified:true,recyclingEvidenceVerified:true,annualImportAggregationVerified:true,sourceDocumentOwnershipVerified:true,importSourceDocumentIds:['doc-2028-1'],importMassFields:fields,currentKg:'0',priorKg:'0',selfRecycledKg:'0',contractRecycledKg:'0'}]};
 const run=patch=>build742Draft({...base,rows:[{...base.rows[0],...patch}]});
 assert.equal(run({}).reason,'PRIOR_EXPORT_FEE_EVIDENCE_REQUIRED');
 assert.equal(run({priorExportFeePaidVerified:true}).reason,'EXPORT_EVIDENCE_REQUIRED');
 assert.equal(run({priorExportFeePaidVerified:true,exportEvidenceVerified:true}).reason,'DEDUCTION_OVERLAP_UNVERIFIED');
 const valid=run({priorExportFeePaidVerified:true,exportEvidenceVerified:true,disjointMassVerified:true});
 assert.equal(valid.status,'STAGING_REPORT_DRAFT',valid.reason);
 assert.equal(cell(valid,1,'feeMassKg'),'35');
 assert.equal(valid.canFileWithAuthority,false);
});


test('PP742 prospective annual import rejects missing, duplicate and cross-row reused source documents',()=>{
 const fields={name:'Товар',tnName:'Позиция',tnved:'1234567890',grossKg:'100',exportKg:'0',priorExportKg:'0',componentsKg:'0',selfComponentsKg:'0',transferredComponentsKg:'0',normPercent:50};
 const r={id:'import-a',organizationId:'org',year:2028,group:1,table:1,origin:'import_non_eaeu',massRowId:'mass-a',sourceVerified:true,recyclingEvidenceVerified:true,annualImportAggregationVerified:true,importMassFields:fields,currentKg:'0',priorKg:'0',selfRecycledKg:'0',contractRecycledKg:'0'};
 const args={...scope,year:2028,appendix:2};
 const run=rows=>build742Draft({...args,rows});
 assert.equal(run([r]).reason,'IMPORT_SOURCE_DOCUMENTS_REQUIRED');
 assert.equal(run([{...r,sourceDocumentOwnershipVerified:true,importSourceDocumentIds:['doc-a','doc-a']}]).reason,'IMPORT_SOURCE_DOCUMENTS_REQUIRED');
 const good={...r,sourceDocumentOwnershipVerified:true,importSourceDocumentIds:['doc-a']};
 assert.equal(run([good]).status,'STAGING_REPORT_DRAFT');
 assert.equal(run([good,{...good,id:'import-b',massRowId:'mass-b'}]).reason,'IMPORT_SOURCE_DOCUMENT_REUSED');
 assert.equal(run([good,{...good,id:'import-b',massRowId:'mass-b',importSourceDocumentIds:['doc-b']}]).status,'STAGING_REPORT_DRAFT');
});

test('PP741 accounting snapshots select evidence and export rounded values for both forms', async()=>{
 const releaseDate='2026-09-01';
 for(const appendix of [1,2]){
  const annual=appendix===1,formId='PP741_APP'+appendix,reportForm='741:'+appendix;
  const sourceIds=['primary','support','notice','unused'];
  const session={authenticated:true,subjectId:'subject'};
  const request={organizationId:'org',year:2026,formId,sourceIds};
  const source={organizationId:'org',year:2026,releaseId:'release-1'};
  const massEntryMapping={mappingVerified:true,reportForm,reportTable:'1',reportRowKey:'p',
   fields:{grossKg:'gross',...(annual?{secondaryProductKg:'secondary'}:{})}};
  const accountingRow={...row,...source,grossKg:undefined,sourceRefs:sourceIds,massEntryMapping,
   ...(annual?{secondaryProductKg:undefined,secondaryShare:'0.3',secondaryEvidenceVerified:true}:
    {origin:'import_non_eaeu',preRelease741RouteVerified:true,releaseDate,settlementMethod:'self_recycling',
     tnved:'1234567890',tnName:'Тестовый товар',shipment:{kind:'goods',productListed:true,classificationVerified:true}})};
  const massEntries=[['gross','1.3'],...(annual?[['secondary','0.7']]:[])].map(([massField,mass],i)=>({
   ...source,releaseDate,documentId:'primary',reportForm,reportTable:'1',reportRowKey:'p',
   id:'mass-'+i,sourceLineKey:'primary:'+i,massField,mass,unit:'kg',verified:true
  }));
  const documents=[
   {documentId:'support',name:'Подтверждение операции',kind:annual?'secondary_production':'bank_guarantee'},
   ...(annual?[]:[{documentId:'notice',name:'Уведомление об утилизации',kind:'recycling_notice'}]),
   {documentId:'unused',name:'Лишний документ',kind:'additional'}
  ].map(item=>({...item,...source,rowId:'r1',verified:true}));
  const accounting={releaseId:source.releaseId,rows:[accountingRow],massEntries,documents};
  const prepare= input=>prepareProtectedReport({session,request,authorize:async()=>true,
   loadReportContext:async scope=>({...scope,authenticated:true,serverEvidenceVerified:true,input})});
  const input={organization,releaseDate,accounting};
  const prepared=await prepare(input);
  assert.equal(prepared.status,'STAGING_PREPARED_REPORT',prepared.reason);
  assert.equal(cell(prepared.draft,1,'requiredKg'),'0.5');
  assert.equal(prepared.draft.tables[0].rows[0].groupTitle,'Группа № 1 "Одежда и изделия текстильные"');
  assert.deepEqual(prepared.draft.attachments.map(x=>x.documentId).sort(),annual?['support']:['notice','support']);
  const revision={...buildDraftRevision({...request,reportId:'accounting-'+appendix,body:prepared}),persisted:true};
  const html=exportPreparedReport({prepared,revision,format:'html'});
  assert.equal(html.status,'STAGING_EXPORT_PACKAGE',html.reason);
  assert.match(html.content,/Одежда и изделия текстильные/);
  assert.match(html.content,/Подтверждение операции/);
  assert.doesNotMatch(html.content,/Лишний документ|>0\.5<\/td>/);
  assert.match(html.content,/<td>50<\/td><td>1<\/td>/);
  for(const format of ['xls','xlsx','json']){
   const file=exportPreparedReport({prepared,revision,format});
   assert.equal(file.status,'STAGING_EXPORT_PACKAGE',file.reason);
   if(format==='json'){
    assert.equal(cell(JSON.parse(file.content).payload.prepared.draft,1,'requiredKg'),'0.5');
   }else{
    const xml=format==='xlsx'?Buffer.from(file.content,'base64').toString('utf8'):file.content;
    assert.match(xml,/Одежда и изделия текстильные/);
    assert.match(xml,/Подтверждение операции/);
    assert.doesNotMatch(xml,/>0\.5</);
   }
  }
  assert.equal((await prepare({...input,accounting:{...accounting,documents:[]}})).reason,'PP741_SUPPORTING_DOCUMENT_REQUIRED');
  assert.equal((await prepare({...input,accounting:{...accounting,massEntries:[{...massEntries[0],documentId:'foreign'}]}})).reason,'PP741_ACCOUNTING_SCOPE');
  if(!annual)assert.equal((await prepare({...input,accounting:{...accounting,massEntries:[{...massEntries[0],releaseId:'other-release'}]}})).reason,'PP741_RELEASE_SCOPE');
 }
});

test('PP741 accounting rejects partial mappings and reconciles fractional deductions before rounding', async()=>{
 const massEntryMapping={mappingVerified:true,reportForm:'741:1',reportTable:'1',reportRowKey:'p',fields:{grossKg:'gross'}};
 const mapped={...row,grossKg:undefined,sourceRefs:['invoice-1'],massEntryMapping};
 const source={organizationId:'org',year:2026,reportForm:'741:1',reportTable:'1',reportRowKey:'p',documentId:'invoice-1',unit:'kg',verified:true};
 const entry=(massField,mass)=>({...source,id:massField,sourceLineKey:massField,massField,mass});
 const session={authenticated:true,subjectId:'subject'};
 const request={organizationId:'org',year:2026,formId:'PP741_APP1',sourceIds:['invoice-1']};
 const run=(r,massEntries)=>prepareProtectedReport({session,request,authorize:async()=>true,
  loadReportContext:async scope=>({...scope,authenticated:true,serverEvidenceVerified:true,
   input:{organization,accounting:{rows:[r],massEntries,documents:[]}}})});
 const base=[entry('gross','1.2')];
 for(const value of ['0.1','0,1','1']){
  assert.equal((await run({...mapped,componentsKg:value},base)).reason,'PP741_MASS_SOURCE_MAPPING_INCOMPLETE');
 }
 assert.equal((await run({...mapped,massEntryMapping:undefined,exportKg:'0.3'},base)).reason,'PP741_ACCOUNTING_SCOPE');
 assert.equal(build741Draft({...scope,rows:[{...mapped,exportKg:'0.3'}],massEntries:base}).reason,'MASS_SOURCE_MAPPING_INCOMPLETE');
 const deductions={...mapped,exportKg:'0,2',componentsKg:'0.2',selfComponentsKg:'0.2',
   exporters:'самостоятельно',disjointMassVerified:true,
   exportDocs:'Таможенная декларация',exportEvidenceVerified:true,
   componentEvidenceVerified:true,endProductNames:'Товар',endProductCodes:'22.22.19',
   massEntryMapping:{...massEntryMapping,fields:{grossKg:'gross',exportKg:'export',componentsKg:'parts',selfComponentsKg:'own'}}};
 const lines=[entry('gross','0.3'),entry('export','0.2'),entry('parts','0.2'),entry('own','0.2')];
 assert.equal(build741Draft({...scope,rows:[deductions],massEntries:lines}).reason,'NEGATIVE_OBLIGATION');
 assert.equal(build741Draft({...scope,rows:[{...deductions,disjointMassVerified:false}],massEntries:[...base,...lines.slice(1)]}).reason,'DEDUCTION_OVERLAP_UNVERIFIED');
 const missingDoc=await run({...deductions,exporters:'Третье лицо'},[...base,...lines.slice(1)]);
 assert.equal(missingDoc.reason,'PP741_SUPPORTING_DOCUMENT_REQUIRED');
 assert.equal(build741Draft({...scope,rows:[deductions],massEntries:[...base,...lines.slice(1)]}).status,'STAGING_REPORT_DRAFT');
});

test('all PP741 group captions for 2026 match PP2414 and the form list',async()=>{
 const {default:catalog}=await import('../../../rop-2414.json',{with:{type:'json'}});
 const {default:formList}=await import('../data/pp2394-original.staging.json',{with:{type:'json'}});
 const rows=Object.keys(catalog.groups).map(group=>({...row,id:group,group:Number(group)}));
 const draft=build741Draft({...scope,rows});
 assert.equal(draft.status,'STAGING_REPORT_DRAFT',draft.reason);
 assert.equal(rows.length,52);
 for(const item of draft.tables[0].rows){
  assert.equal(item.groupTitle,'Группа № '+item.group+' "'+catalog.groups[item.group].name+'"');
  assert.equal(item.groupTitle,formList.groups[item.group]);
 }
});

test('Manual 29.12 item 2.2 mass form legal group headings and corrected footnote',()=>{
 const x=build741Draft({...scope,year:2027,rows:[{...row,year:2027,group:10,name:'Мониторы'}]});
 assert.equal(x.status,'STAGING_REPORT_DRAFT',x.reason);
 assert.match(x.tables[0].rows[0].groupTitle,/Группа № 10.*Оборудование и инструменты/);
 assert.match(x.footnotes['29'],/по буквенному обозначению, и цифровому коду/);
 assert.equal(cell(x,1,'requiredKg'),'50000');
 assert.equal(x.canFileWithAuthority,false);
});

test('Manual 29.12 item 2.4 statutory annual fee mass rounding preserves analytical mass',()=>{
 const massReport=build741Draft({...scope,rows:[{...row,grossKg:'1'}]});
 const f=block2Fixture();
 const input={...f.trusted,priorExports:[],decisions:[],serverEvidenceVerified:true,allocationControl:undefined,
  rows:[{...f.trusted.rows[0],massInput:{...f.trusted.rows[0].massInput,grossKg:'1'},currentKg:'0',priorKg:'0'}]};
 const calculation=calculateBlock2Bundle(input,f.trusted.rateData);
 assert.equal(calculation.status,'STAGING_BLOCK2_BUNDLE',calculation.reason);
 const exact=structuredClone(calculation);
 assert.equal(calculation.results.settlement.totalPayableKopecks,'1000');
 assert.deepEqual(calculation.results.settlement.details[0].feeMassKgExact,{numerator:'1',denominator:'2'});
 assert.deepEqual(calculation.results.settlement.details[0].feeBasisKgExact,{numerator:'1',denominator:'1'});
 const draft=build1990App1Draft({...scope,massReport,calculation,rows:[{massRowId:'r1',calculationRowId:'r1',table:1}]});
 assert.equal(draft.status,'STAGING_REPORT_DRAFT',draft.reason);
 assert.equal(cell(draft,1,'feeMassKg'),'1');assert.equal(cell(draft,1,'feeRub'),'10');
 assert.equal(draft.tables[0].summary.payableRub,'10');
 assert.deepEqual(calculation,exact);
 assert.equal(cell(massReport,1,'requiredKg'),'0.5');
 assert.equal(draft.canFileWithAuthority,false);
});

test('Manual 29.12 item 2.8a profile signer fills draft but never certifies signature',async()=>{
 const {buildDraftRevision}=await import('./draft-revisions.mjs');
 const {exportPreparedReport}=await import('./prepared-report-export.mjs');
 const draft=build741Draft({...scope,organization:{...organization,signerName:'Иванов Иван Иванович',signerAuthority:'Доверенность № 7'},rows:[row]});
 assert.equal(draft.status,'STAGING_REPORT_DRAFT',draft.reason);
 assert.equal(draft.organization.signerName,'Иванов Иван Иванович');
 assert.equal(draft.organization.signerAuthority,'Доверенность № 7');
 assert.equal(draft.signatory,undefined);
 assert.equal(draft.canFileWithAuthority,false);
 const sourceIds=['invoice-1'],prepared={status:'STAGING_PREPARED_REPORT',organizationId:'org',year:2026,formId:draft.formId,sourceIds,draft,officialReportAllowed:false,canFileWithAuthority:false};
 const revision={...buildDraftRevision({organizationId:'org',year:2026,reportId:draft.formId,sourceIds,body:prepared}),persisted:true};
 const report=exportPreparedReport({prepared,revision,format:'html'});
 assert.equal(report.status,'STAGING_EXPORT_PACKAGE',report.reason);
 assert.match(report.content,/Иванов Иван Иванович/);
 assert.equal(report.canFileWithAuthority,false);
});
