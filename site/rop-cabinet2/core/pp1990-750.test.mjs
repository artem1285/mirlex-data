import test from 'node:test';
import assert from 'node:assert/strict';
import {block2Fixture} from '../server/block2-integration-fixture.mjs';
import {calculateBlock2Bundle} from './block2-bundle.mjs';
import {build750Draft} from './pp750-report.mjs';
import {prepareProtectedReport} from './protected-report-preparation.mjs';
import {buildDraftRevision} from './draft-revisions.mjs';
import {exportPreparedReport} from './prepared-report-export.mjs';

const organizationId='org',year=2026;
const organization={id:organizationId,type:'legal',name:'Тестовая организация',
 legalForm:'ООО',inn:'1234567890',kpp:'123456789',ogrn:'1234567890123',address:'Адрес',
 registrationDocument:'Запись',okved:'22.22',okato:'12345678',oktmo:'12345678',
 phone:'0000000000',preparerName:'Тест',preparerPosition:'Эколог',roles:['importer']};
const scope={organizationId,year,organization,attachments:[],serverEvidenceVerified:true};

async function prepare(formId,input){
 const request={organizationId,year,formId,sourceIds:['source']};
 return prepareProtectedReport({
  session:{authenticated:true,subjectId:'tester'},request,authorize:()=>true,
  loadReportContext:({subjectId})=>({...request,subjectId,authenticated:true,
   serverEvidenceVerified:true,input})
 });
}
function exportDraft(prepared,format){
 const revision=buildDraftRevision({organizationId,year,reportId:'report',
  body:prepared,sourceIds:prepared.sourceIds});
 return exportPreparedReport({prepared,revision:{...revision,persisted:true},format});
}
function importInput(kind){
 const {trusted}=block2Fixture();
 const shipment={origin:'import_non_eaeu',releaseDate:'2026-09-01',kind:'goods',
  productListed:true,classificationVerified:true};
 const securityDocument=kind?{id:'instrument',organizationId,year,rowId:'r1',verified:true,
  financialLedgerVerified:true,kind,reference:'Документ № 7 от 01.09.2026',feeKopecks:90000,
  rateBasisPoints:1500}:undefined;
 const calculationRow={...trusted.rows[0],route:'PP750',formId:'APP3_T1',
  shipmentScopeVerified:true,annualAggregationVerified:true,massEvidenceVerified:true,shipment,
  originEvidence:{...shipment,verified:true,organizationId,productKey:'product',year,eventDate:shipment.releaseDate,shipment},
  experimentAmounts:{requiredKg:'10000',prepaidKg:'1000',creditedKg:kind?'3000':'0',
   ...(kind?{guaranteeFeeKopecks:90000,keyRateBasisPoints:1500,securityScope:'single_position'}:{})},
  ...(kind?{securityEvidence:{...securityDocument,documentId:'instrument',serverFinancialLedgerVerified:true,
    scopeVerified:true},evidence:[{documentId:'instrument',kind}]}:{})};
 const allocationControl=kind?{serverReservationVerified:true,
  evidence:[{id:'act',maximumKg:'3000',officialVerified:true,registryVerified:true,
   classificationVerified:true,legalPeriodVerified:true,documentVerified:true}],
  allocations:[{id:'allocation',evidenceId:'act',kg:'3000',reportingYear:year,obligationId:'r1',
   periodEligibilityVerified:true,groupEligibilityVerified:true,carryoverEligibilityVerified:true,
   externalPriorUseChecked:true}]}:undefined;
 const calculation=calculateBlock2Bundle({...trusted,rows:[calculationRow],priorExports:[],
  decisions:[],allocationControl,serverEvidenceVerified:true},trusted.rateData);
 assert.equal(calculation.status,'STAGING_BLOCK2_BUNDLE',calculation.reason);
 const source={...scope,id:'mass-1',sourceRowId:'lot-1',table:1,group:1,sourceVerified:true,
  experimentAnnualRouteVerified:true,origin:shipment.origin,name:'Подтверждённый товар',
  tnved:'1234567890',tnName:'Позиция',normVerified:true,shipments:[
   {...shipment,id:'outside',organizationId,annualRowId:'mass-1',verified:true,releaseDate:'2026-08-31',kg:'15000'},
   {...shipment,id:'inside',organizationId,annualRowId:'mass-1',verified:true,kg:'5000'}],exportKg:'0',priorExportKg:'0',
  componentsKg:'0',selfComponentsKg:'0',transferredComponentsKg:'0',normPercent:50,
  prepaidKg:'1000',paymentDocs:'Платёж № 1',paymentEvidenceVerified:true};
 const massReport=build750Draft({...scope,appendix:2,rows:[source]});
 assert.equal(massReport.status,'STAGING_REPORT_DRAFT',massReport.reason);
 assert.equal(massReport.tables[0].rows[0].cells.find(c=>c.key==='experimentKg').value,'5000');
 const recyclingReport=kind?build750Draft({...scope,appendix:3,massReport,rows:[{...scope,id:'recycling-1',
  sourceRowId:'mass-1',table:1,group:1,sourceVerified:true,recyclingEvidenceVerified:true,currentKg:'3000',
  priorKg:'0',selfRecycledKg:'0',contractRecycledKg:'3000',registryNumber:'reg',actRefs:'act',
  contractRefs:'contract',outputName:'Продукция',outputOkpd:'22.22.19',outputKg:'3000'}]}):undefined;
 if(kind)assert.equal(recyclingReport.status,'STAGING_REPORT_DRAFT',recyclingReport.reason);
 return {...scope,submissionDate:'2027-04-15',calculation,rateData:trusted.rateData,massReport,recyclingReport,
  rows:[{calculationRowId:calculationRow.id,sourceRowId:'mass-1',table:1,group:1,...(kind?{securityDocument}:{})}]};
}
test('PP750 annual mass fills PP1990 app. 3 on the protected workflow and exports HTML and XLSX',async()=>{
 const input=importInput(),prepared=await prepare('PP1990_APP3',input);
 assert.equal(prepared.status,'STAGING_PREPARED_REPORT',prepared.reason);
 const [table]=prepared.draft.tables;
 const [row]=table.rows;
 const cells=Object.fromEntries(row.cells.map(c=>[c.key,c.value]));
 assert.equal(cells.name,'Подтверждённый товар');
 assert.equal(cells.grossKg,null);
 assert.equal(cells.obligationKg,'20000');
 assert.equal(cells.prepaidKg,'1000');
 assert.equal(cells.paymentDocs,'Платёж № 1');
 assert.equal(cells.creditedKg,'0');
 assert.equal(table.summary.payableRub,'90000');
 assert.deepEqual(row.sourceRefs,['mass-1','r1']);
 assert.equal(prepared.draft.applicableEdition.edition,'2026-05-30');
 const html=exportDraft(prepared,'html'),xlsx=exportDraft(prepared,'xlsx');
 assert.match(html.content,/Подтверждённый товар/);
 assert.equal(xlsx.status,'STAGING_EXPORT_PACKAGE');
 assert.equal(Buffer.from(xlsx.content,'base64').subarray(0,2).toString(),'PK');
});
test('PP1990 rejects an unlinked, foreign or mismatched experiment report',async()=>{
 const input=importInput();
 assert.equal((await prepare('PP1990_APP3',{...input,massReport:{...input.massReport,organizationId:'foreign'}})).reason,'EXPERIMENT_REPORT_SCOPE');
 assert.equal((await prepare('PP1990_APP3',{...input,rows:[{...input.rows[0],sourceRowId:'unlinked'}]})).reason,'EXPERIMENT_REPORT_ROW_CONFLICT');
 const massReport=structuredClone(input.massReport);
 const cells=massReport.tables[0].rows[0].cells;
 cells.find(c=>c.key==='prepaidKg').value='999';
 assert.equal((await prepare('PP1990_APP3',{...input,massReport})).reason,'EXPERIMENT_CALCULATION_CONFLICT');
 const calculation=structuredClone(input.calculation);
 const [detail]=calculation.results.settlement.details;
 calculation.results.settlement.details.push({...detail,id:'missing-zero-row'});
 assert.equal((await prepare('PP1990_APP3',{...input,calculation})).reason,'MISSING_CALCULATION_ROWS');
});
test('PP1990 offset derives amounts and application period from verified records and exports a draft',async()=>{
 const input={...scope,applicationDate:'2026-12-01',signer:{name:'Подписант',authorityVerified:true},
  attachments:[{organizationId,name:'Полномочия',documentId:'authority',verified:true,kind:'signer_authority'}],
  reconciliation:{organizationId,officialVerified:true,number:'Акт 1',date:'2026-11-15',availableKopecks:'10105'},
  payments:[{organizationId,verified:true,number:'1',date:'2024-01-15'}],
  reason:'Переплата',calculationReference:'Расчёт 1'};
 const offset=await prepare('PP1990_APP6',input);
 assert.equal(offset.status,'STAGING_PREPARED_REPORT',offset.reason);
 assert.deepEqual(offset.draft.fields.amount,{rubles:'101',kopecks:'05'});
 assert.match(exportDraft(offset,'html').content,/Акт 1/);
 const expired=await prepare('PP1990_APP6',{...input,payments:[{...input.payments[0],date:'2023-11-30'}],lastPaymentDate:'2024-01-15'});
 assert.equal(expired.reason,'THREE_YEAR_PERIOD_REVIEW');
 const bank={organizationId,verified:true,name:'Тестовый банк',account:'0'.repeat(20),
  correspondentAccount:'1'.repeat(20),settlementAccount:'2'.repeat(20)};
 const refund=await prepare('PP1990_APP8',{...input,requestedKopecks:'105',bank});
 assert.equal(refund.status,'STAGING_PREPARED_REPORT',refund.reason);
 assert.match(exportDraft(refund,'html').content,/22222222222222222222/);
});

test('PP1990 fills documented guarantee and surety deductions with PP750 recycling credit',async()=>{
 for(const kind of ['bank_guarantee','surety']){
  const input=importInput(kind);
  const prepared=await prepare('PP1990_APP3',input);
  assert.equal(prepared.status,'STAGING_PREPARED_REPORT',prepared.reason);
  const row=prepared.draft.tables[0].rows[0];
  const cells=Object.fromEntries(row.cells.map(c=>[c.key,c.value]));
  assert.equal(cells.creditedKg,'3000');
  assert.equal(cells.guaranteeDocs,'Документ № 7 от 01.09.2026');
  assert.equal(cells.guaranteeFeeRub,'900');
  assert.equal(cells.keyRatePercent,'15');
  assert.ok(Number(cells.deductionRub)>0);
  assert.deepEqual(row.sourceRefs,['mass-1','recycling-1','r1','instrument']);
  const [source]=input.rows;
  const invalid=await prepare('PP1990_APP3',{...input,rows:[{...source,
   securityDocument:{...source.securityDocument,rowId:'other'}}]});
  assert.equal(invalid.reason,'GUARANTEE_REPORT_DOCUMENT');
 }
});
