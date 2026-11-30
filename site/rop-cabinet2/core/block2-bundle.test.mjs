import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateBlock2Bundle} from './block2-bundle.mjs';

const rateData={years:[2026],revision:'integration-test',groups:{
 '1':{base:{'2026':10000},table_coefficient:{'2026':1}}
}};
const annualMass={organizationId:'o',productKey:'p',table:'T1',year:2026,
 scopeVerified:true,massEvidenceVerified:true,normVerified:true,grossKg:'100000',
 exportKg:'0',componentsKg:'0',normPercent:50,secondaryMode:'none'};
const baseRow={id:'a',organizationId:'o',productKey:'p',year:2026,
 priorYear:2025,group:1,groupScopeVerified:true,route:'PP742_APP1',
 formId:'APP1_T1',formRouteVerified:true,currentKg:'0',priorKg:'0',
 identityVerified:true,currentMassVerified:true,evidenceVerified:true,
 allocationVerified:true,massInput:annualMass,
 originEvidence:{verified:true,organizationId:'o',productKey:'p',year:2026,
  eventDate:'2026-10-01',origin:'production_rf'}};
const base={organizationId:'o',year:2026,serverEvidenceVerified:true,
 rows:[baseRow],decisions:[]};
const run=(patch={},data=rateData,catalog=null)=>
 calculateBlock2Bundle({...base,...patch},data,catalog);

test('2.1 / 2.2 / 2.17 annual domestic route gives exact provisional kopecks',()=>{
 const x=run();
 assert.equal(x.status,'STAGING_BLOCK2_BUNDLE');
 assert.equal(x.results.settlement.totalPayableKopecks,'50000000');
 assert.equal(x.publicationAllowed,false);
 assert.equal(x.officialReportAllowed,false);
 assert.equal(x.canFileWithAuthority,false);
 assert.equal(x.requiresPersistentClaimReservation,true);
});

test('2.3 EAEU and 2.4 non-EAEU verified transition route',()=>{
 const e=baseRow.originEvidence;
 assert.equal(run({rows:[{...baseRow,originEvidence:{...e,origin:'import_eaeu'}}]}).status,'STAGING_BLOCK2_BUNDLE');
 const foreign={...e,origin:'import_non_eaeu',transitionVerified:true,
  shipment:{origin:'import_non_eaeu',releaseDate:e.eventDate,kind:'goods',
   productListed:false,classificationVerified:true}};
 assert.equal(run({rows:[{...baseRow,originEvidence:foreign}]}).status,'STAGING_BLOCK2_BUNDLE');
 assert.equal(run({rows:[{...baseRow,originEvidence:{...foreign,transitionVerified:false}}]}).reason,'ANNUAL_ROUTE_CONFLICT');
});

test('2.5 experiment 750 and per-release 1990 computation remain separately routed',()=>{
 const shipment={origin:'import_non_eaeu',releaseDate:'2026-09-01',
  kind:'goods',productListed:true,classificationVerified:true};
 const e={verified:true,organizationId:'o',productKey:'p',year:2026,
  eventDate:'2026-09-01',origin:'import_non_eaeu',shipment};
 const r={...baseRow,id:'e',route:'PP750',formId:'APP3_T1',
  shipmentScopeVerified:true,annualAggregationVerified:true,massEvidenceVerified:true,
  shipment,experimentAmounts:{requiredKg:10000,prepaidKg:2000,creditedKg:0,
   guaranteeFeeKopecks:0,keyRateBasisPoints:1500,securityScope:'none'},
  originEvidence:e};
 const x=run({rows:[r]});
 assert.equal(x.status,'STAGING_BLOCK2_BUNDLE');
 assert.equal(x.results.settlement.totalPayableKopecks,'8000000');
 assert.equal(run({rows:[{...r,route:'PP742_APP1'}]}).status,'BLOCKED');
});

test('2.6 / 2.10 / 2.11 credits require matching actual source allocation mass',()=>{
 const row={...baseRow,currentKg:'4000'};
 const evidence={id:'act-1',maximumKg:'4000',officialVerified:true,
  registryVerified:true,classificationVerified:true,
  legalPeriodVerified:true,documentVerified:true};
 const allocation={id:'allocation-1',evidenceId:'act-1',kg:'4000',
  reportingYear:2026,obligationId:'a',periodEligibilityVerified:true,
  groupEligibilityVerified:true,carryoverEligibilityVerified:true,
  externalPriorUseChecked:true};
 const allocationControl={evidence:[evidence],allocations:[allocation],
  serverReservationVerified:true};
 assert.equal(run({rows:[row]}).reason,'RECYCLING_ALLOCATION_CONTROL_REQUIRED');
 const ok=run({rows:[row],allocationControl});
 assert.equal(ok.status,'STAGING_BLOCK2_BUNDLE');
 assert.equal(ok.results.settlement.totalPayableKopecks,'46000000');
 assert.equal(run({rows:[row],allocationControl:{...allocationControl,allocations:[{...allocation,kg:'3000'}]}}).reason,'RECYCLING_CLAIM_MASS_MISMATCH');
 assert.equal(run({rows:[row],allocationControl:{...allocationControl,serverReservationVerified:false}}).status,'BLOCKED');
});

test('2.7 previous-year export candidate is calculated but not silently deducted',()=>{
 const lot={id:'lot1',organizationId:'o',productKey:'p',year:2025,
  verified:true,originalMassGrams:'100000000',previouslyExportedGrams:'0',
  homogeneousSettlementVerified:true,settlement:'fee_paid',
  originalPaidKopecks:'50000000',paymentReference:'pay',paymentVerified:true};
 const allocation={id:'e1',sourceKey:'dt:1',lotId:'lot1',organizationId:'o',
  productKey:'p',exportYear:2026,evidenceVerified:true,previouslyClaimed:false,
  grams:'20000000'};
 const priorExports=[{id:'p1',organizationId:'o',year:2026,calculationYear:2026,
  lot,allocations:[allocation]}];
 const out=run({priorExports});
 assert.equal(out.status,'STAGING_BLOCK2_BUNDLE');
 assert.equal(out.results.priorExports[0].candidateKopecks.numerator,'1000000000000000');
 assert.equal(out.results.priorExports[0].candidateKopecks.denominator,'100000000');
 assert.equal(out.results.priorExports[0].appliedToPayable,false);
 assert.equal(out.results.settlement.totalPayableKopecks,'50000000');
 assert.equal(run({priorExports:[priorExports[0],{...priorExports[0],id:'p2'}]}).reason,'EXPORT_EVIDENCE_REUSED');
});

test('2.8 / 2.9 secondary, normative share and separate evidence paths',()=>{
 const catalog={rows:[{id:13,codes:['23.13.11'],footnotes:[],minPercent:15}]};
 const shareChecks=[{id:'s',organizationId:'o',year:2026,
  okpd2:'23.13.11',positionId:13,scopeVerified:true,
  dateApplicabilityVerified:true,shareBasisVerified:true,
  totalGrams:'1000',eligibleGrams:'150'}];
 const x=run({shareChecks},rateData,catalog);
 assert.equal(x.status,'STAGING_BLOCK2_BUNDLE');
 assert.equal(x.results.shareChecks[0].meetsThreshold,true);
 assert.equal(x.results.shareChecks[0].appliedAsRopCoefficient,false);
 assert.equal(run({shareChecks},rateData).reason,'SHARE_SCOPE_OR_CATALOG');
 assert.equal(run({rows:[{...baseRow,massInput:{...annualMass,secondaryMode:'confirmed'}}]}).status,'BLOCKED');
});

test('2.10 uploaded act must pass shape, period and registry; no unverified act credits',()=>{
 const bad=run({actChecks:[{id:'act1',organizationId:'o',year:2026,act:{}}]});
 assert.equal(bad.reason,'ACT_SHAPE_REVIEW');
 assert.equal(bad.at,'actChecks');
});

test('2.12 carryover and 2.14 approved offset affect only their verified scopes',()=>{
 const decisions=[{id:'d',organizationId:'o',status:'approved',verified:true,
  reference:'rpn',applicableYear:2026,availableKopecks:10000,
  targetForm:'APP1_T1'}];
 assert.equal(run({decisions}).results.settlement.totalPayableKopecks,'49990000');
 assert.equal(run({decisions:[{...decisions[0],verified:false}]}).status,'BLOCKED');
});

test('2.13 guarantee scoped to experiment remains a separate candidate, not an extra discount',()=>{
 const shipment={origin:'import_non_eaeu',releaseDate:'2026-09-01',
  kind:'goods',productListed:true,classificationVerified:true};
 const r={...baseRow,id:'e',route:'PP750',formId:'APP3_T1',
  shipmentScopeVerified:true,annualAggregationVerified:true,massEvidenceVerified:true,
  shipment,experimentAmounts:{requiredKg:10000,prepaidKg:2000,creditedKg:0,
   guaranteeFeeKopecks:0,keyRateBasisPoints:1500,securityScope:'none'},
  originEvidence:{verified:true,organizationId:'o',productKey:'p',year:2026,
   eventDate:'2026-09-01',origin:'import_non_eaeu',shipment}};
 const guaranteeClaims=[{id:'gc1',organizationId:'o',year:2026,verified:true,
  rows:[{id:'e',organizationId:'o',year:2026,table:'T1',
   requiredKg:10000,prepaidKg:2000,creditedKg:0,grossKopecks:8000000}],
  guarantees:[{id:'g1',organizationId:'o',claimYear:2026,verified:true,
   previouslyClaimed:false,rowIds:['e'],feeKopecks:1000000,rateBasisPoints:1500}]}];
 const x=run({rows:[r],guaranteeClaims});
 assert.equal(x.status,'STAGING_BLOCK2_BUNDLE');
 assert.equal(x.results.guaranteeClaims[0].appliedToPayable,false);
 assert.equal(x.results.settlement.totalPayableKopecks,'8000000');
 assert.equal(run({guaranteeClaims}).reason,'GUARANTEE_EXPERIMENT_SCOPE');
});

test('2.15 technical aggregation and 2.16 financial comparison are isolated from official fee',()=>{
 const massEntries=[{id:'m1',organizationId:'o',year:2026,
  sourceLineKey:'doc:1',reportForm:'741:1',reportTable:'1',
  reportRowKey:'p',massField:'grossMass',mass:'1.234',unit:'kg',verified:true}];
 const costQuotes=[{id:'quote',organizationId:'o',year:2026,group:1,
  remainingKg:50000,plannedCreditedKg:20000,
  quoteRubPerCreditedTonne:3000,additionalRub:1000}];
 const out=run({massEntries,costQuotes});
 assert.equal(out.status,'STAGING_BLOCK2_BUNDLE');
 assert.equal(out.results.massAggregation.rows[0].exactGrams,'1234');
 assert.equal(out.results.costQuotes[0].status,'PRELIMINARY');
 assert.equal(out.results.costQuotes[0].appliedToPayable,false);
 assert.equal(out.results.settlement.totalPayableKopecks,'50000000');
 assert.equal(run({massEntries:[massEntries[0],massEntries[0]]}).status,'BLOCKED');
});

test('mixed-org rows and unsupported context always fail closed',()=>{
 assert.equal(run({serverEvidenceVerified:false}).status,'BLOCKED');
 assert.equal(run({rows:[baseRow,{...baseRow,id:'b',organizationId:'foreign'}]}).status,'BLOCKED');
 assert.equal(run({rows:[baseRow,baseRow]}).status,'BLOCKED');
 assert.equal(run({year:2024}).status,'BLOCKED');
});

test('duplicate secondary identifiers and cross-claim guarantee reuse fail closed',()=>{
 const catalog={rows:[{id:13,codes:['23.13.11'],footnotes:[],minPercent:15}]};
 const share={id:'s',organizationId:'o',year:2026,okpd2:'23.13.11',
  positionId:13,scopeVerified:true,dateApplicabilityVerified:true,
  shareBasisVerified:true,totalGrams:'1000',eligibleGrams:'150'};
 assert.equal(run({shareChecks:[share,share]},rateData,catalog).status,'BLOCKED');
 const cost={id:'q',organizationId:'o',year:2026,group:1,
  remainingKg:50000,plannedCreditedKg:10000,
  quoteRubPerCreditedTonne:3000};
 assert.equal(run({costQuotes:[cost,cost]}).status,'BLOCKED');
 const act={id:'act',organizationId:'o',year:2026,act:{}};
 assert.equal(run({actChecks:[act,act]}).status,'BLOCKED');
});

test('two PP1486 claims on the same old lot cannot cumulatively exceed original mass',()=>{
 const lot={id:'lot',organizationId:'o',productKey:'p',year:2025,
  verified:true,originalMassGrams:'100000000',previouslyExportedGrams:'0',
  homogeneousSettlementVerified:true,settlement:'fee_paid',
  originalPaidKopecks:'50000000',paymentReference:'pay',paymentVerified:true};
 const make=(id,grams)=>({id,organizationId:'o',year:2026,
  calculationYear:2026,lot,allocations:[{id:'a'+id,sourceKey:'dt:'+id,
   lotId:'lot',organizationId:'o',productKey:'p',exportYear:2026,
   evidenceVerified:true,previouslyClaimed:false,grams}]});
 assert.equal(run({priorExports:[make('p1','60000000'),make('p2','30000000')]}).status,'STAGING_BLOCK2_BUNDLE');
 assert.equal(run({priorExports:[make('p1','60000000'),make('p2','60000000')]}).reason,'PRIOR_LOT_OVERALLOCATED');
 assert.equal(run({priorExports:[make('p1','NaN')]}).reason,'PRIOR_LOT_MASS_INVALID');
});

test('PP750 discount for bank guarantee requires exact verified document and ledger link',()=>{
 const shipment={origin:'import_non_eaeu',releaseDate:'2026-09-01',
  kind:'goods',productListed:true,classificationVerified:true};
 const bankEvidence={kind:'bank_guarantee',documentId:'bankdoc'};
 const r={...baseRow,id:'e',route:'PP750',formId:'APP3_T1',
  shipmentScopeVerified:true,annualAggregationVerified:true,massEvidenceVerified:true,
  shipment,experimentAmounts:{requiredKg:10000,prepaidKg:2000,creditedKg:4000,
   guaranteeFeeKopecks:200000,keyRateBasisPoints:1500,securityScope:'single_position'},
  evidence:[bankEvidence],
  originEvidence:{verified:true,organizationId:'o',productKey:'p',
   year:2026,eventDate:'2026-09-01',origin:'import_non_eaeu',shipment}};
 const ev={id:'act',maximumKg:'4000',officialVerified:true,
  registryVerified:true,classificationVerified:true,
  legalPeriodVerified:true,documentVerified:true};
 const allocationControl={evidence:[ev],serverReservationVerified:true,
  allocations:[{id:'allocated',evidenceId:'act',kg:'4000',
   reportingYear:2026,obligationId:'e',periodEligibilityVerified:true,
   groupEligibilityVerified:true,carryoverEligibilityVerified:true,
   externalPriorUseChecked:true}]};
 const missing=run({rows:[r],allocationControl});
 assert.equal(missing.reason,'SECURITY_EVIDENCE_OR_EXPENSE_UNVERIFIED');
 const securityEvidence={verified:true,serverFinancialLedgerVerified:true,
  scopeVerified:true,organizationId:'o',year:2026,rowId:'e',
  kind:'bank_guarantee',documentId:'bankdoc',feeKopecks:200000};
 const ok=run({rows:[{...r,securityEvidence}],allocationControl});
 assert.equal(ok.status,'STAGING_BLOCK2_BUNDLE');
 assert.equal(ok.results.settlement.totalPayableKopecks,'3900000');
 assert.equal(run({rows:[{...r,securityEvidence:{...securityEvidence,feeKopecks:199999}}],allocationControl}).status,'BLOCKED');
});

test('verified previous export fee applies only to same product and mapped form',()=>{
 const lot={id:'lot1',organizationId:'o',productKey:'p',year:2025,
 verified:true,originalMassGrams:'100000000',previouslyExportedGrams:'0',
 homogeneousSettlementVerified:true,settlement:'fee_paid',originalPaidKopecks:'50000000',paymentReference:'pay',paymentVerified:true};
 const p={id:'p1',organizationId:'o',year:2026,calculationYear:2026,lot,
 allocations:[{id:'e1',sourceKey:'dt:1',lotId:'lot1',organizationId:'o',productKey:'p',exportYear:2026,evidenceVerified:true,previouslyClaimed:false,grams:'20000000'}],
 application:{formId:'APP1_T1',legalMappingVerified:true,persistentReservationVerified:true}};
 const x=run({priorExports:[p]});
 assert.equal(x.status,'STAGING_BLOCK2_BUNDLE');
 assert.equal(x.results.settlement.totalPayableKopecks,'40000000');
 assert.equal(x.results.priorExports[0].appliedToPayable,true);
 assert.equal(run({priorExports:[{...p,application:{...p.application,persistentReservationVerified:false}}]}).status,'BLOCKED');
 assert.equal(run({priorExports:[{...p,application:{...p.application,formId:'APP1_T3'}}]}).status,'BLOCKED');
});
test('verified grouped guarantee applies against actual gross rows before offsets',()=>{
 const shipment={origin:'import_non_eaeu',releaseDate:'2026-09-01',kind:'goods',productListed:true,classificationVerified:true};
 const make=(id)=>({...baseRow,id,route:'PP750',formId:'APP3_T1',
 shipmentScopeVerified:true,annualAggregationVerified:true,massEvidenceVerified:true,shipment,
 experimentAmounts:{requiredKg:10000,prepaidKg:0,creditedKg:4000,guaranteeFeeKopecks:0,keyRateBasisPoints:1500,securityScope:'none'},
 originEvidence:{verified:true,organizationId:'o',productKey:'p',year:2026,eventDate:'2026-09-01',origin:'import_non_eaeu',shipment}});
 const rows=[make('a'),make('b')];
 const evidence=rows.map(r=>({id:'act-'+r.id,maximumKg:'4000',officialVerified:true,registryVerified:true,classificationVerified:true,legalPeriodVerified:true,documentVerified:true}));
 const allocationControl={evidence,serverReservationVerified:true,allocations:rows.map(r=>({id:'alloc-'+r.id,evidenceId:'act-'+r.id,kg:'4000',reportingYear:2026,obligationId:r.id,periodEligibilityVerified:true,groupEligibilityVerified:true,carryoverEligibilityVerified:true,externalPriorUseChecked:true}))};
 const claim={id:'gc',organizationId:'o',year:2026,verified:true,
 rows:rows.map(r=>({id:r.id,organizationId:'o',year:2026,table:'T1',requiredKg:10000,prepaidKg:0,creditedKg:4000,grossKopecks:6000000})),
 guarantees:[{id:'g',organizationId:'o',claimYear:2026,verified:true,previouslyClaimed:false,rowIds:['a','b'],feeKopecks:1000000,rateBasisPoints:1500,financialLedgerVerified:true,documentVerified:true}],
 application:{legalMappingVerified:true,persistentReservationVerified:true}};
 const x=run({rows,allocationControl,guaranteeClaims:[claim]});
 assert.equal(x.status,'STAGING_BLOCK2_BUNDLE');
 assert.equal(x.results.settlement.totalPayableKopecks,'11600000');
 assert.equal(x.results.guaranteeClaims[0].appliedToPayable,true);
 assert.equal(run({rows,allocationControl,guaranteeClaims:[{...claim,rows:[{...claim.rows[0],grossKopecks:5900000},claim.rows[1]]}]}).reason,'GUARANTEE_BASE_MISMATCH');
});

test('PP1486 historical recycling reduces the normative obligation before carryover and fees',()=>{
 const lot={id:'lot1',organizationId:'o',productKey:'p',year:2025,verified:true,
 originalMassGrams:'100000000',previouslyExportedGrams:'0',homogeneousSettlementVerified:true,
 settlement:'recycling_completed',recyclingVerified:true,actReference:'old-act'};
 const p={id:'p1',organizationId:'o',year:2026,calculationYear:2026,lot,
 allocations:[{id:'e1',sourceKey:'dt:1',lotId:'lot1',organizationId:'o',productKey:'p',exportYear:2026,evidenceVerified:true,previouslyClaimed:false,grams:'20000000'}],
 application:{rowId:'a',formId:'APP1_T1',legalMappingVerified:true,persistentReservationVerified:true,reportingPeriodVerified:true}};
 const x=run({priorExports:[p]});
 assert.equal(x.status,'STAGING_BLOCK2_BUNDLE');
 assert.equal(x.results.settlement.totalPayableKopecks,'30000000');
 assert.equal(x.results.settlement.massDetails[0].originalRequiredWholeKg,'50000');
 assert.equal(x.results.settlement.massDetails[0].adjustedRequiredKg,'30000');
 assert.equal(x.results.priorExports[0].appliedToPayable,true);
 assert.equal(run({priorExports:[{...p,application:{...p.application,reportingPeriodVerified:false}}]}).reason,'PRIOR_EXPORT_MASS_APPLICATION_SCOPE');
 assert.equal(run({priorExports:[{...p,allocations:[{...p.allocations[0],grams:'60000000'}]}]}).reason,'PRIOR_EXPORT_MASS_EXCEEDS_OBLIGATION');
 assert.equal(run({priorExports:[{...p,application:undefined}]}).results.settlement.totalPayableKopecks,'50000000');
 const fractional=run({priorExports:[{...p,allocations:[{...p.allocations[0],grams:'20000500'}]}]});
 assert.equal(fractional.status,'STAGING_BLOCK2_BUNDLE');
 assert.deepEqual(fractional.results.settlement.details[0].requiredKgExact,{numerator:'59999',denominator:'2'});
 assert.equal(fractional.results.settlement.totalPayableKopecks,'30000000');
 assert.equal(run({rows:[{...baseRow,verifiedPriorExportReduction:{kg:'10000',claimIds:['fake'],legalMappingVerified:true,persistentReservationVerified:true}}]}).reason,'UNMAPPED_PRIOR_EXPORT_REDUCTION');
});

test('verified PP741 mass mapping sums source grams before rounding and calculation',()=>{
 const map={mappingVerified:true,reportForm:'741:1',reportTable:'1',reportRowKey:'p',fields:{grossKg:'grossMass'}};
 const row={...baseRow,massEntryMapping:map,massInput:{...annualMass,grossKg:undefined}};
 const make=(id)=>({id,organizationId:'o',year:2026,sourceLineKey:'doc:'+id,reportForm:'741:1',reportTable:'1',reportRowKey:'p',massField:'grossMass',mass:'0.3',unit:'kg',verified:true});
 const massEntries=[make('a'),make('b')];
 const x=run({rows:[row],massEntries});
 assert.equal(x.status,'STAGING_BLOCK2_BUNDLE');
 assert.equal(x.results.massAggregation.rows[0].exactGrams,'600');
 assert.equal(x.results.massAggregation.rows[0].roundedKg,'1');
 assert.equal(x.results.settlement.totalPayableKopecks,'1000');
 assert.equal(x.validation.massRounding,'VERIFIED_ROW_MAPPING_APPLIED');
 assert.equal(run({rows:[{...row,massInput:{...row.massInput,grossKg:'0'}}],massEntries}).reason,'ROUNDED_MASS_INPUT_CONFLICT');
 assert.equal(run({rows:[row,{...row,id:'b'}],massEntries}).reason,'MASS_SOURCE_MISSING_OR_REUSED');
 assert.equal(run({rows:[row]}).reason,'MASS_SOURCE_MISSING_OR_REUSED');
});

test('same bank guarantee document cannot be deducted from two single-position rows',()=>{
 const shipment={origin:'import_non_eaeu',releaseDate:'2026-09-01',kind:'goods',productListed:true,classificationVerified:true};
 const make=id=>({...baseRow,id,route:'PP750',formId:'APP3_T1',
 shipmentScopeVerified:true,annualAggregationVerified:true,massEvidenceVerified:true,shipment,
 experimentAmounts:{requiredKg:10000,prepaidKg:0,creditedKg:4000,guaranteeFeeKopecks:200000,keyRateBasisPoints:1500,securityScope:'single_position'},
 evidence:[{kind:'bank_guarantee',documentId:'same-bankdoc'}],
 securityEvidence:{verified:true,serverFinancialLedgerVerified:true,scopeVerified:true,organizationId:'o',year:2026,rowId:id,kind:'bank_guarantee',documentId:'same-bankdoc',feeKopecks:200000},
 originEvidence:{verified:true,organizationId:'o',productKey:'p',year:2026,eventDate:'2026-09-01',origin:'import_non_eaeu',shipment}});
 const rows=[make('a'),make('b')];
 const evidence=rows.map(r=>({id:'act-'+r.id,maximumKg:'4000',officialVerified:true,registryVerified:true,classificationVerified:true,legalPeriodVerified:true,documentVerified:true}));
 const allocationControl={evidence,serverReservationVerified:true,allocations:rows.map(r=>({id:'alloc-'+r.id,evidenceId:'act-'+r.id,kg:'4000',reportingYear:2026,obligationId:r.id,periodEligibilityVerified:true,groupEligibilityVerified:true,carryoverEligibilityVerified:true,externalPriorUseChecked:true}))};
 assert.equal(run({rows,allocationControl}).reason,'GUARANTEE_SOURCE_REUSED');
});
