import test from 'node:test';
import assert from 'node:assert/strict';
import {build741Draft,PP741_TABLES} from './pp741-report.mjs';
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
 const x=build741Draft({...scope,appendix:2,releaseDate:r.releaseDate,rows:[r]});
 assert.equal(x.status,'STAGING_REPORT_DRAFT',x.reason);
 assert.equal(cell(x,1,'requiredKg'),'50000');
 const invalid={...r,releaseDate:'2026-08-31'};
 assert.equal(build741Draft({...scope,appendix:2,releaseDate:invalid.releaseDate,rows:[invalid]}).reason,'PRE_RELEASE_EXPERIMENT_SCOPE');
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
