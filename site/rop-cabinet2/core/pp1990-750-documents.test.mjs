import test from 'node:test';
import assert from 'node:assert/strict';
import {build750IntentNotice,build750SuretyAgreement} from './pp750-security-documents.mjs';
import {print1990Or750Form} from './pp1990-750-forms.mjs';
import {block2Fixture} from '../server/block2-integration-fixture.mjs';
import {calculateBlock2Bundle} from './block2-bundle.mjs';
import {build1990App3Draft,PP1990_APP1_TABLES,PP1990_APP2_TABLES,PP1990_APP3_TABLES} from './pp1990-report.mjs';
import {PP750_TABLES} from './pp750-report.mjs';
import {historic2024Rate} from './pp2406-legacy-rates.mjs';

const organizationId='importer';
const organization={id:organizationId,type:'legal',name:'Импорт <Тест>',legalForm:'ООО',
 inn:'1234567890',kpp:'123456789',ogrn:'1234567890123',address:'Адрес',registrationDocument:'Запись',
 okved:'22.22',okato:'12345678',oktmo:'12345678',phone:'123',preparerName:'Эколог',
 preparerPosition:'Специалист',roles:['importer']};
const shipment={id:'shipment',organizationId,verified:true,origin:'import_non_eaeu',
 releaseDate:'2026-09-10',kind:'goods',productListed:true,classificationVerified:true,declarationReference:'ДТ 123'};
const fee={organizationId,shipmentId:shipment.id,verified:true,calculationReference:'Расчет 123',kopecks:'150500'};
const context={organizationId,organization,shipment,fee,serverEvidenceVerified:true};

test('pre-release notice requires an eligible original in the calculated amount with a valid term',()=>{
 const security={organizationId,shipmentId:shipment.id,originalVerified:true,documentId:'guarantee',
  kind:'bank_guarantee',number:'№ 11',issuedOn:'2026-09-08',expiresOn:'2027-10-15',kopecks:'150500',
  bankEligibilityVerified:true};
 const input={...context,noticeDate:'2026-09-09',security};
 const notice=build750IntentNotice(input);
 assert.equal(notice.status,'DOCUMENT_READY');
 assert.deepEqual(notice.attachmentIds,['guarantee']);
 assert.match(notice.content,/Импорт &lt;Тест&gt;/);
 assert.match(notice.content,/1505 руб. 00 коп./);
 assert.equal(build750IntentNotice({...input,noticeDate:shipment.releaseDate}).reason,'NOTICE_BEFORE_RELEASE_REQUIRED');
 for(const patch of [{expiresOn:'2027-10-14'},{kopecks:'150499'},{kind:'surety'},{originalVerified:false}]){
  assert.equal(build750IntentNotice({...input,security:{...security,...patch}}).reason,'QUALIFYING_SECURITY_REQUIRED');
 }
 assert.equal(build750IntentNotice({...input,security:{...security,kind:'surety',recyclerRegistryVerified:true}}).status,'DOCUMENT_READY');
});

test('surety agreement fills the Order 299 template, preserves clauses and identifies the secured obligation',()=>{
 const party={verified:true,name:'Тест',inn:'0987654321',ogrn:'1234567890123',kpp:'123456789',
  address:'Адрес',representative:'Директор А. А. Тест',authority:'Доверенность № 1',signer:'Тест А. А.',
  account:'1'.repeat(20),bank:'Тестовый банк',correspondentAccount:'2'.repeat(20),bik:'123456789'};
 const input={...context,place:'Москва',contractDate:'2026-09-08',expiresOn:'2027-10-15',
  creditor:{...party,authorityType:'rpn',name:'Росприроднадзор'},
  debtor:{...party,...organization,organizationId},
  surety:{...party,registryVerified:true,registryNumber:'Р-123'}};
 const agreement=build750SuretyAgreement(input);
 assert.equal(agreement.status,'DOCUMENT_READY',agreement.reason);
 for(const pattern of [/ДОГОВОР ПОРУЧИТЕЛЬСТВА/,/2\.1\.2\./,/2\.3\.2\./,/3\.3\./,/4\.3\./,
  /V\. Адреса и реквизиты Сторон/,/Импорт &lt;Тест&gt;/,/Р-123/,/ДТ 123/]){
  assert.match(agreement.content,pattern);
 }
 assert.doesNotMatch(agreement.content,/\{\{\w+\}\}/);
 assert.equal(build750SuretyAgreement({...input,surety:{...input.surety,registryVerified:false}}).reason,'VERIFIED_SURETY_PARTIES_REQUIRED');
});

test('statutory print tables render every numbered column and continuation band',()=>{
 const schemas={PP1990_APP1:PP1990_APP1_TABLES,PP1990_APP2:PP1990_APP2_TABLES,
  PP1990_APP3:PP1990_APP3_TABLES,PP750_APP2:PP750_TABLES.filter(x=>x.appendix===2),
  PP750_APP3:PP750_TABLES.filter(x=>x.appendix===3)};
 for(const [formId,tables] of Object.entries(schemas)){
  const draft={formId,organizationId,year:2026,organization,attachments:[],
   tables:tables.map(t=>({...t,rows:[{id:'row',group:1,cells:t.columns.map(c=>({...c,value:'графа-'+c.number}))}]}))};
  const document=print1990Or750Form({status:'STAGING_PREPARED_REPORT',organizationId,year:2026,formId,draft});
  assert.equal(document.status,'DOCUMENT_READY',formId);
  for(const table of tables)for(const column of table.columns)assert.match(document.content,new RegExp('>графа-'+column.number+'<'));
  assert.match(document.content,/Наименование/);
 }
});

test('historical rates distinguish legacy classifications within a current group and apply 2024 coefficients',()=>{
 const input={classificationVerified:true,table:1,group:1};
 assert.equal(historic2024Rate({...input,okpd:'13.92.11.110'}).rateRubPerTonne,16304);
 assert.equal(historic2024Rate({...input,okpd:'14.13.24.120'}).rateRubPerTonne,11791);
 assert.equal(historic2024Rate(input).reason,'HISTORICAL_RATE_MAPPING_REQUIRED');
 assert.equal(historic2024Rate({classificationVerified:true,table:2,group:33}).rateRubPerTonne,4805);
 assert.equal(historic2024Rate({classificationVerified:true,table:2,group:34}).rateRubPerTonne,5766);
});

test('2024 import calculation quotes the independently verified archived rate in the printed report',()=>{
 const year=2024;
 const {trusted}=block2Fixture(organizationId);
 const datedShipment={...shipment,releaseDate:'2024-09-10'};
 const row={...trusted.rows[0],year,route:'PP750',formId:'APP3_T1',shipment:datedShipment,
  shipmentScopeVerified:true,annualAggregationVerified:true,massEvidenceVerified:true,
  originEvidence:{...trusted.rows[0].originEvidence,year,origin:datedShipment.origin,
   eventDate:datedShipment.releaseDate,shipment:datedShipment},
  experimentAmounts:{requiredKg:'1000',prepaidKg:'0',creditedKg:'0'}};
 const historicalClassification={classificationVerified:true,okpd:'14.13.24.120'};
 const rate=historic2024Rate({...historicalClassification,group:1,table:1});
 const calculation=calculateBlock2Bundle({...trusted,year,rows:[row],priorExports:[],
  decisions:[],allocationControl:undefined,serverEvidenceVerified:true},
 {years:[year],groups:{1:{base:{2024:rate.baseRubPerTonne},table_coefficient:{2024:rate.coefficient}}}});
 assert.equal(calculation.status,'STAGING_BLOCK2_BUNDLE',calculation.reason);
 const source={organizationId,year,calculationRowId:'r1',sourceRowId:'r1',table:1,group:1,
  sourceMappingVerified:true,annualImportAggregationVerified:true,sourceVerified:true,
  sourceMode:'omit_per_note4',note4ApplicabilityVerified:true,recyclingReportVerified:true,
  name:'Комбинезон',tnName:'Позиция',tnved:'6103490001',obligationKg:'2000',normPercent:50,
  requiredKg:'1000',prepaidKg:'0',creditedKg:'0',historicalClassification};
 const draft=build1990App3Draft({organizationId,organization,year,submissionDate:'2026-12-01',
  calculation,rows:[source],attachments:[],serverEvidenceVerified:true});
 assert.equal(draft.status,'STAGING_REPORT_DRAFT',draft.reason);
 assert.equal(draft.tables[0].summary.payableRub,'11791');
 const printed=print1990Or750Form({status:'STAGING_PREPARED_REPORT',formId:draft.formId,year,organizationId,draft});
 assert.match(printed.content,/>11791</);
 assert.match(printed.content,/Сноски к форме/);
});

test('historical adapter aggregates two rates in the same legal group and applies the offset once',async()=>{
 const {calculateHistoricalImport2024}=await import('./pp1990-historical-calculation.mjs');
 const year=2024,{trusted}=block2Fixture(organizationId);
 const datedShipment={...shipment,releaseDate:'2024-09-10'};
 const rows=['a','b'].map(id=>({...trusted.rows[0],id,year,route:'PP750',formId:'APP3_T1',
  shipment:datedShipment,shipmentScopeVerified:true,annualAggregationVerified:true,massEvidenceVerified:true,
  originEvidence:{...trusted.rows[0].originEvidence,year,origin:datedShipment.origin,
   eventDate:datedShipment.releaseDate,shipment:datedShipment},
  experimentAmounts:{requiredKg:'1000',prepaidKg:'0',creditedKg:'0'}}));
 const classifications=['13.92.11.110','14.13.24.120'].map((okpd,i)=>({
  organizationId,year,calculationRowId:rows[i].id,sourceRowId:'mass-'+i,table:1,group:1,
  sourceMappingVerified:true,annualImportAggregationVerified:true,sourceVerified:true,
  sourceMode:'omit_per_note4',note4ApplicabilityVerified:true,recyclingReportVerified:true,
  name:'Позиция '+i,tnName:'Позиция',tnved:'6103490001',obligationKg:'2000',normPercent:50,
  requiredKg:'1000',prepaidKg:'0',creditedKg:'0',historicalClassification:{classificationVerified:true,okpd}
 }));
 const decision={...trusted.decisions[0],applicableYear:year,targetForm:'APP3_T1'};
 const input={...trusted,year,rows,priorExports:[],decisions:[decision],allocationControl:undefined,
  serverEvidenceVerified:true};
 const calculation=calculateHistoricalImport2024({calculationInput:input,rows:classifications});
 assert.equal(calculation.status,'STAGING_BLOCK2_BUNDLE',calculation.reason);
 assert.deepEqual(Object.values(calculation.historicalRates).map(r=>[r.group,r.rateRubPerTonne]),
  [[1,16304],[1,11791]]);
 const draft=build1990App3Draft({organizationId,organization,year,submissionDate:'2026-12-01',
  calculation,rows:classifications,attachments:[],serverEvidenceVerified:true});
 assert.equal(draft.status,'STAGING_REPORT_DRAFT',draft.reason);
 assert.deepEqual(draft.tables[0].rows.map(r=>r.group),[1,1]);
 assert.equal(draft.tables[0].summary.grossRub,'28095');
 assert.equal(draft.tables[0].summary.offsetRub,'100');
 assert.equal(draft.tables[0].summary.payableRub,'27995');
 assert.equal(calculateHistoricalImport2024({calculationInput:input,
  rows:[{...classifications[0],group:2},classifications[1]]}).reason,'HISTORICAL_POSITION_MAPPING');
});
