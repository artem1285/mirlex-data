import test from 'node:test';
import assert from 'node:assert/strict';
import {build750Draft,PP750_TABLES} from './pp750-report.mjs';
import {print1990Or750Form} from './pp1990-750-forms.mjs';
import {build1486Drafts,PP1486_TABLES} from './pp1486-report.mjs';
import {build1991ProductionDraft,build1991TechnicalDraft} from './pp1991-report.mjs';
import {buildAct762Review,ACT762_COLUMNS} from './act762-report.mjs';
const organization={id:'org',type:'legal',name:'Тестовая организация',legalForm:'ООО',inn:'1234567890',kpp:'123456789',ogrn:'1234567890123',address:'Тестовый адрес',registrationDocument:'Тестовая запись',okved:'22.22',okato:'12345678',oktmo:'12345678',phone:'0000000000',preparerName:'Тест',preparerPosition:'Эколог',roles:['producer','importer']};
const scope={organizationId:'org',year:2026,organization,attachments:[],serverEvidenceVerified:true};
const cell=(d,k)=>d.tables[0].rows[0].cells.find(x=>x.key===k).value;
test('PP750 numbered tables and prepayment-adjusted obligation feed recycling report',()=>{
 assert.deepEqual(PP750_TABLES.map(t=>t.columns.length),[25,20,19,21]);
 assert.ok(PP750_TABLES.every(t=>t.columns.every(c=>/[А-Яа-яЁё]/.test(c.label))));
 const row={...scope,id:'r',sourceRowId:'annual1',table:1,group:1,sourceVerified:true,experimentAnnualRouteVerified:true,origin:'import_non_eaeu',name:'Товар',tnved:'1234567890',tnName:'Позиция',periodSplitVerified:true,normVerified:true,grossKg:'100',outsideExperimentKg:'50',experimentKg:'50',exportKg:'10',priorExportKg:'20',priorExportFeePaidVerified:true,exporters:'Самостоятельно',exportDocs:'ДТ',exportEvidenceVerified:true,componentsKg:'0',selfComponentsKg:'0',transferredComponentsKg:'0',normPercent:50,prepaidKg:'5',paymentDocs:'Платеж',paymentEvidenceVerified:true};
 const m=build750Draft({...scope,appendix:2,rows:[row]});
 assert.equal(m.status,'STAGING_REPORT_DRAFT',m.reason);assert.equal(cell(m,'obligationKg'),'90');assert.equal(cell(m,'remainingObligationKg'),'40');
 assert.equal(build750Draft({...scope,appendix:2,rows:[{...row,experimentKg:'49'}]}).reason,'MASS_BALANCE_CONFLICT');
 assert.equal(build750Draft({...scope,appendix:2,rows:[{...row,priorExportFeePaidVerified:false}]}).reason,'PRIOR_EXPORT_FEE_EVIDENCE_REQUIRED');
 const r={...scope,id:'u',sourceRowId:'r',table:1,group:1,sourceVerified:true,recyclingEvidenceVerified:true,currentKg:'30',priorKg:'5',priorReportVerified:true,selfRecycledKg:'0',contractRecycledKg:'30',registryNumber:'reg',actRefs:'act',contractRefs:'contract',outputName:'Продукция',outputOkpd:'22.22.19',outputKg:'30'};
 const d=build750Draft({...scope,appendix:3,massReport:m,rows:[r]});assert.equal(d.status,'STAGING_REPORT_DRAFT',d.reason);assert.equal(cell(d,'creditedKg'),'35');assert.equal(cell(d,'feeMassKg'),'5');assert.equal(d.canFileWithAuthority,false);
 const base={organizationId:'org',year:2026,obligationId:'r',group:1,verified:true,registryVerified:true,allocationVerified:true,mode:'contract',selfRecycledKg:'0',contractRecycledKg:'15',outputName:'Продукция',outputOkpd:'22.22.19',outputKg:'15'};
 const lines=[{...base,id:'a',allocationIds:['a'],registryNumber:'reg1',actRefs:'act1',contractRefs:'contract1'},{...base,id:'b',allocationIds:['b'],registryNumber:'reg2',actRefs:'act2',contractRefs:'contract2'}];
 const multi=build750Draft({...scope,appendix:3,massReport:m,rows:[{...r,recyclerLines:lines}]});
 assert.equal(multi.status,'STAGING_REPORT_DRAFT',multi.reason);
 assert.equal(cell(multi,'currentKg'),'30');assert.equal(cell(multi,'contractRecycledKg'),'15');assert.equal(multi.tables[0].rows[0].continuationRows[0].values.actRefs,'act2');
 assert.equal(build750Draft({...scope,appendix:3,massReport:m,rows:[{...r,recyclerLines:[lines[0],{...lines[1],contractRecycledKg:'14'}]}]}).reason,'RECYCLER_LINES_MASS_MISMATCH');
});
test('PP1486 builds all three source-document attachments, without claiming FCS confirmation',()=>{
 assert.deepEqual(PP1486_TABLES.map(t=>t.columns.length),[7,7,6]);
 const lots=[{id:'lot',organizationId:'org',year:2026,productKey:'p',availableGrams:'30000',verified:true}];
 const types=['DT','CN23','STAT'];
 const docs=types.map((type,i)=>({id:'doc'+i,organizationId:'org',type,verified:true,fieldMappingVerified:true,sourceLineKey:'line'+i,transferDocumentRefs:[],tnved:'1234567890',tnvedName:'Товар',declarationNumber:'n'+i,cn23RegistrationNumber:'n'+i,postalTrackingNumber:'AA123456789RU',statFormRegistrationNumber:'n'+i,description:'Описание',grossKg:'10',netKg:'9',additionalUnitApplicable:false}));
 const exports=types.map((type,i)=>({id:'e'+i,sourceAllocationKey:'a'+i,organizationId:'org',actualExportDate:'2026-10-01',grams:'9000',documentVerified:true,actualExportEvidenceVerified:true,ropScopeVerified:true,thirdParty:false,destination:type==='STAT'?'EAEU':'NON_EAEU',documentType:type,documentNumber:'n'+i,lotId:'lot',productKey:'p',documentRowId:'doc'+i,documentMassMappingVerified:true}));
 const x=build1486Drafts({...scope,lots,exports,documents:docs});assert.equal(x.status,'STAGING_EXPORT_DRAFTS',x.reason);assert.equal(x.forms.length,3);assert.equal(x.canFileWithAuthority,false);
 assert.equal(build1486Drafts({...scope,lots,exports,documents:docs.map((d,i)=>i===1?{...d,postalTrackingNumber:'wrong'}:d)}).reason,'DOCUMENT_REQUIRED_FIELDS');
});
test('PP1991 separates reduction coefficient and mandatory share production applications',()=>{
 const row={...scope,id:'r',sourceLineId:'s',productKey:'p',sourceVerified:true,domesticProductionVerified:true,domesticSecondaryVerified:true,productScopeVerified:true,stockBalanceVerified:true,productName:'Продукция',productOkpd2:'22.22.19',secondaryName:'Сырье',secondaryOkpd2:'38.32.33',totalRawMassKg:'100',ropBaseMassKg:'100',totalUsedSecondaryKg:'30',eligibleUsedSecondaryKg:'20',usedEligibleSecondaryKg:'30',openingStockKg:'50',closingStockKg:'20'};
 for(const procedure of ['ROP','SHARE']){
  const input={...scope,procedure,applicationDate:'2027-02-01',technicalConfirmation:{verified:true,organizationId:'org',procedure,registryNumber:'reg',reference:'ref'},rows:[{...row,procedure}]};
  const d=build1991ProductionDraft(input);assert.equal(d.status,'STAGING_APPLICATION_DRAFT',d.reason);
  assert.equal(d.tables[0].columns.length,procedure==='ROP'?16:14);
  assert.deepEqual(cell(d,procedure==='ROP'?'secondaryShareRatio':'secondaryShare'),procedure==='ROP'?{numerator:'1',denominator:'5'}:{numerator:'3',denominator:'10'});
  assert.equal(build1991ProductionDraft({...input,technicalConfirmation:{...input.technicalConfirmation,procedure:'wrong'}}).reason,'TECHNICAL_CONFIRMATION_REQUIRED');
 }
});
test('technical application requires equipment and applicable documents',()=>{
 const site={id:'s',organizationId:'org',verified:true,address:'Тест',oktmo:'12345678',equipment:[{id:'e',name:'Линия',operation:'Изготовление',capacity:'100',capacityUnit:'кг/ч',commissioningDate:'2026-01-01'}],materials:[{name:'Сырье',okpd2:'38.32.33'}],products:[{name:'Продукт',okpd2:'22.22.19'}],licenseRequired:false};
 const input={...scope,procedure:'SHARE',applicationDate:'2026-11-30',sites:[site],assessmentMode:'onsite'};
 assert.equal(build1991TechnicalDraft(input).reason,'TECHNICAL_ATTACHMENTS_REQUIRED');
 const attachments=['equipmentTechnicalDocuments','processDocumentation','secondaryMaterialCharacteristics','operatingModesHoursAndStaff','productSpecifications','staffList','premisesRightsOrEgrnReferences'].map((kind,i)=>({kind,name:kind,documentId:'d'+i,verified:true,organizationId:'org'}));
 assert.equal(build1991TechnicalDraft({...input,attachments}).status,'STAGING_APPLICATION_DRAFT');
 assert.equal(build1991TechnicalDraft({...input,attachments,assessmentMode:'remote'}).reason,'TECHNICAL_APPLICATION_CONTEXT');
});
test('act 762 intake checks original reference and registry, not automatic mass credit',()=>{
 assert.equal(ACT762_COLUMNS.length,12);
 const row={id:'r',inputKind:'waste',inputCode:'43412004514',hazardClass:4,inputName:'Отход',productName:'Продукт',standardDocument:'ТУ',ropGroup:1,acceptedKg:'100',productKg:'90',productOkpd2:'20.16.51.110'};
 const act={organizationId:'org',reportingYear:2026,actNumber:'1',place:'Тест',actDate:'2026-11-01',periodStart:'2026-10-01',periodEnd:'2026-10-31',executorIdentity:'Тест',executorInn:'1234567890',executorOgrn:'1234567890123',executorOkved:'38.32',executorOkato:'12345678',executorRegisteredAddress:'Тест',executorRepresentative:'Тест',executorAuthority:'Устав',executorContact:'Телефон',licenseDetailsOrNotRequired:'Лицензия',ownInfrastructure:true,registryNumber:'reg',sites:[{registrySiteId:'s',siteAddress:'Тест',siteCadastralNumber:'1:2:3:4',siteOktmo:'12345678',rows:[row]}]};
 const registry={source:'official_extract',serverEvidenceVerified:true,evidenceId:'e',retrievedDate:'2026-11-30',registryNumber:'reg',inn:act.executorInn,includedDate:'2026-01-01',status:'active',historicalCoverageVerified:true,coverageFrom:'2026-01-01',coverageThrough:'2026-11-30',sites:[{id:'s',identityVerified:true,operations:[{inputKind:row.inputKind,inputCode:row.inputCode,productCode:row.productOkpd2,scopeVerified:true,licenseCoverageVerified:true}]}]};
 const original={organizationId:'org',documentId:'doc',version:'1',fileName:'act.pdf',mimeType:'application/pdf',sha256:'a'.repeat(64),storageVerified:true,extractionReviewed:true};
 const period={periodStart:'2026-01-01',periodEnd:'2026-12-31',submissionDate:'2027-04-15',actDate:act.actDate,recyclingDate:'2026-10-20',external:false,actPresent:true};
 const input={...scope,act,original,period,registry,asOf:'2026-11-30'};
 const x=buildAct762Review(input);assert.equal(x.status,'STAGING_ACT_REVIEW_PASS',x.reason);assert.equal(x.creditedMass,null);assert.equal(x.canFileWithAuthority,false);
 assert.equal(buildAct762Review({...input,original:{...original,storageVerified:false}}).reason,'ORIGINAL_DOCUMENT_REQUIRED');
 assert.equal(buildAct762Review({...input,period:{...period,actDate:'2026-11-02'}}).reason,'ACT_PERIOD_SCOPE_CONFLICT');
});

test('PP1991 declared balances reconcile both procedures without creating approved credit',async()=>{
 const {build1991DeclaredBalance}=await import('./pp1991-report.mjs');
 for(const procedure of ['ROP','SHARE']){
  const row={id:'a',sourceLineId:'a',productKey:'p',organizationId:'org',year:2026,procedure,productName:'Продукция',productOkpd2:'22.22.19',secondaryName:'Сырье',secondaryOkpd2:'38.32.33',totalRawMassKg:'100',ropBaseMassKg:'100',totalUsedSecondaryKg:'30',eligibleUsedSecondaryKg:'20',usedEligibleSecondaryKg:'30',openingStockKg:'10',receivedKg:'30',otherInKg:'0',otherOutKg:'0',closingStockKg:'10'};
  const input={...scope,procedure,rows:[row]};
  const result=build1991DeclaredBalance(input);
  assert.equal(result.status,'STAGING_DECLARED_MATERIAL_BALANCE',result.reason);
  assert.deepEqual(cell(result,procedure==='ROP'?'secondaryShareRatio':'secondaryShare'),procedure==='ROP'?{numerator:'1',denominator:'5'}:{numerator:'3',denominator:'10'});
  assert.equal(result.publicationAllowed,false);
  assert.equal(result.canFileWithAuthority,false);
  assert.equal(result.requiresTechnicalConfirmation,true);
  for(const [changes,reason] of [[{closingStockKg:'11'},'STOCK_BALANCE_CONFLICT'],[{organizationId:'other'},'PRODUCT_OR_MATERIAL_SCOPE_REQUIRED'],[{year:2027},'PRODUCT_OR_MATERIAL_SCOPE_REQUIRED'],[{procedure:'other'},'PRODUCT_OR_MATERIAL_SCOPE_REQUIRED'],[{receivedKg:'-1'},'INVALID_MATERIAL_MASS']]){
   assert.equal(build1991DeclaredBalance({...input,rows:[{...row,...changes}]}).reason,reason);
  }
  assert.equal(build1991DeclaredBalance({...input,rows:[row,{...row,id:'b'}]}).reason,'PRODUCT_OR_MATERIAL_SCOPE_REQUIRED');
  const multi=build1991DeclaredBalance({...input,rows:[row,{...row,id:'b',sourceLineId:'b'}]});
  assert.equal(multi.status,'STAGING_DECLARED_MATERIAL_BALANCE',multi.reason);
  assert.deepEqual(cell(multi,procedure==='ROP'?'secondaryShareRatio':'secondaryShare'),procedure==='ROP'?{numerator:'2',denominator:'5'}:{numerator:'3',denominator:'5'});
 }
});

test('Manual 29.12 item 2.2 experiment mass form uses statutory organization and distinct signer fields',()=>{
 const r={...scope,id:'r',sourceRowId:'annual1',table:1,group:10,sourceVerified:true,experimentAnnualRouteVerified:true,origin:'import_non_eaeu',name:'Мониторы',tnved:'8528000000',tnName:'Позиция',periodSplitVerified:true,normVerified:true,grossKg:'100',outsideExperimentKg:'50',experimentKg:'50',exportKg:'0',priorExportKg:'0',componentsKg:'0',selfComponentsKg:'0',transferredComponentsKg:'0',normPercent:35,prepaidKg:'5',paymentDocs:'Платеж',paymentEvidenceVerified:true};
 const rows=[r,{...r,id:'r2',sourceRowId:'annual2',group:1,name:'Одеяла'},{...r,id:'r3',sourceRowId:'annual3'}];
 const draft=build750Draft({...scope,appendix:2,rows});
 assert.equal(draft.status,'STAGING_REPORT_DRAFT',draft.reason);
 assert.deepEqual(draft.tables[0].rows.map(row=>[row.id,row.cells[0].value]),[['r2','1'],['r','2'],['r3','3']]);
 assert.equal(cell(draft,'remainingObligationKg'),'30');
 const output=print1990Or750Form({status:'STAGING_PREPARED_REPORT',organizationId:'org',year:2026,formId:draft.formId,draft});
 assert.equal(output.status,'DOCUMENT_READY',output.reason);
 assert.match(output.content,/Раздел I\. Общие сведения &lt;1&gt;/);
 assert.match(output.content,/Организационно-правовая форма юридического лица/);
 assert.match(output.content,/Должность лица, заполняющего отчетность Эколог/);
 assert.match(output.content,/Должностное лицо, ответственное за представление отчетности \(Ф\.И\.О\.\) <\/p>/);
 assert.match(output.content,/Группа № 10.*Оборудование и инструменты/);
 assert.match(output.content,/Наименование прилагаемого документа/);
 assert.match(output.content,/Дата <\/p>/);
 assert.equal(draft.canFileWithAuthority,false);
});

test('Manual 29.12 item 2.7 exact material balance and statutory PP1991 production mass',async()=>{
 const {build1991DeclaredBalance,build1991DeclaredProduction}=await import('./pp1991-report.mjs');
 for(const procedure of ['ROP','SHARE']){
  const row={...scope,id:'a',sourceLineId:'a',productKey:'p',procedure,productName:'Продукция',productOkpd2:'22.22.19',secondaryName:'Сырье',secondaryOkpd2:'38.32.33',totalRawMassKg:'100.125',ropBaseMassKg:'19.500',totalUsedSecondaryKg:'30.125',eligibleUsedSecondaryKg:'20.125',usedEligibleSecondaryKg:'30.125',openingStockKg:'10',receivedKg:'30.125',otherInKg:'0',otherOutKg:'0',closingStockKg:'10'};
  const balance=build1991DeclaredBalance({...scope,procedure,rows:[row]});
  assert.equal(balance.status,'STAGING_DECLARED_MATERIAL_BALANCE',balance.reason);
  const production=build1991DeclaredProduction({...scope,procedure,balance,applicationDate:procedure==='ROP'?'2027-03-15':'2026-12-29',technicalRevision:{formId:'PP1991_'+procedure+'_TECHNICAL',version:1,digest:'a'.repeat(64)}});
  assert.equal(production.status,'STAGING_DECLARED_PRODUCTION_DRAFT',production.reason);
  assert.equal(production.canFileWithAuthority,false);
  assert.equal(cell(production,'totalRawMassKg'),'100.125');
  if(procedure==='ROP'){
   assert.equal(cell(balance,'ropBaseMassKg'),'19.500');
   assert.equal(cell(production,'ropBaseMassKg'),'20');
   assert.equal(cell(production,'eligibleUsedSecondaryKg'),'20.125');
   assert.deepEqual(cell(production,'secondaryShareRatio'),cell(balance,'secondaryShareRatio'));
   const second=build1991DeclaredBalance({...scope,procedure,rows:[{...row,ropBaseMassKg:'19.499'}]});
   const below=build1991DeclaredProduction({...scope,procedure,balance:second,applicationDate:'2027-03-16',technicalRevision:{formId:'PP1991_ROP_TECHNICAL',version:1,digest:'a'.repeat(64)}});
   assert.equal(cell(below,'ropBaseMassKg'),'19'); // overdue draft is still viewable
   assert.equal(below.canFileWithAuthority,false);
   const verified=build1991ProductionDraft({...scope,procedure,applicationDate:'2027-03-15',technicalConfirmation:{verified:true,organizationId:'org',procedure,registryNumber:'reg',reference:'ref'},rows:[{...row,sourceVerified:true,domesticProductionVerified:true,domesticSecondaryVerified:true,productScopeVerified:true,stockBalanceVerified:true}]});
   assert.equal(cell(verified,'ropBaseMassKg'),'20');
  }else assert.equal(cell(production,'usedEligibleSecondaryKg'),'30.125');
 }
});
test('Manual 29.12 item 3.7 exact subgram PP1991 balance and statutory application',async()=>{
 const {build1991DeclaredBalance,build1991DeclaredProduction}=await import('./pp1991-report.mjs');
 const row={...scope,id:'a',sourceLineId:'a',productKey:'p',procedure:'ROP',productName:'Продукция',productOkpd2:'22.22.19',secondaryName:'Сырье',secondaryOkpd2:'38.32.33',totalRawMassKg:'100.123456789',ropBaseMassKg:'19.500000001',totalUsedSecondaryKg:'30.123456789',eligibleUsedSecondaryKg:'20.123456789',openingStockKg:'10',receivedKg:'30.123456789',otherInKg:'0',otherOutKg:'0',closingStockKg:'10'};
 const b=build1991DeclaredBalance({...scope,procedure:'ROP',rows:[row]});
 assert.equal(b.status,'STAGING_DECLARED_MATERIAL_BALANCE',b.reason);
 assert.equal(b.productBalances[0].totalRawGrams,'100123.456789');
 assert.equal(cell(b,'ropBaseMassKg'),'19.500000001');
 const app=build1991DeclaredProduction({...scope,procedure:'ROP',balance:b,applicationDate:'2027-03-15',technicalRevision:{formId:'PP1991_ROP_TECHNICAL',version:1,digest:'a'.repeat(64)}});
 assert.equal(cell(app,'ropBaseMassKg'),'20');assert.equal(cell(app,'totalRawMassKg'),'100.123456789');assert.deepEqual(cell(app,'secondaryShareRatio'),cell(b,'secondaryShareRatio'));
});
