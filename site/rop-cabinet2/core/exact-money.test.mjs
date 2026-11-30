import test from 'node:test';
import assert from 'node:assert/strict';
import {allocateOffset} from './offset1990.mjs';
import {settleAdjustments} from './settlement-adjustments.mjs';
import {settlementPreview} from './settlement-preview.mjs';
const scope={organizationId:'o',year:2026};
const decision={id:'d',organizationId:'o',applicableYear:2026,status:'approved',verified:true,reference:'rpn1',targetForm:'APP1_T1',availableKopecks:1};
const f={id:'APP1_T1',grossKopecks:1,exactGrossKopecks:{numerator:'3',denominator:'5'}};
test('fractional display must not enlarge the legally available offset balance',()=>{
 assert.equal(allocateOffset({...scope,forms:[f],decisions:[decision]}).reason,'OFFSET_EXCEEDS_TARGET_REVIEW');
 const x=allocateOffset({...scope,forms:[f],decisions:[]});
 assert.equal(x.forms[0].payableKopecks,1);
 assert.equal(x.forms[0].moneyRoundingReviewRequired,true);
 assert.deepEqual(x.forms[0].exactPayableKopecks,{numerator:'3',denominator:'5',unit:'kopeck'});
 assert.equal(allocateOffset({...scope,forms:[{id:'APP1_T1',grossKopecks:10}],decisions:[decision,{...decision,id:'d2'}]}).reason,'DUPLICATE_DECISION_REFERENCE');
});
test('deductions use exact amount and round only displayed net, not each component',()=>{
 const settlement={status:'STAGING_SETTLEMENT',forms:[{id:'APP1_T1',grossKopecks:2,exactGrossKopecks:{numerator:'8',denominator:'5'}}],details:[]};
 const a={...scope,id:'a',kind:'prior_export_fee',formId:'APP1_T1',amount:{numerator:'3',denominator:'5'},legalMappingVerified:true,persistentReservationVerified:true};
 const x=settleAdjustments({...scope,settlement,rows:[],adjustments:[a],decisions:[decision]});
 assert.equal(x.status,'STAGING_SETTLEMENT');
 assert.equal(x.totalPayableKopecks,'0');
 assert.equal(x.moneyRoundingReviewRequired,true);
 assert.deepEqual(x.exactTotalPayableKopecks,{numerator:'0',denominator:'1',unit:'kopeck'});
 assert.equal(settleAdjustments({...scope,settlement,rows:[],adjustments:[{...a,amount:{numerator:'17',denominator:'10'}}],decisions:[]}).reason,'ADJUSTMENT_EXCEEDS_FORM');
});
test('fractional kopecks in real annual settlement preserve exact result and flag display',()=>{
 const d={years:[2026],groups:{'1':{base:{'2026':1},table_coefficient:{'2026':1.23}}}};
 const r={...scope,id:'a',priorYear:2025,group:1,route:'PP742_APP1',formId:'APP1_T1',formRouteVerified:true,requiredKg:'1',currentKg:'0',priorKg:'0',identityVerified:true,priorReportVerified:true,currentMassVerified:true,evidenceVerified:true,normMassVerified:true,allocationVerified:true};
 const x=settlementPreview({...scope,serverEvidenceVerified:true,rows:[r],decisions:[]},d);
 assert.equal(x.status,'STAGING_SETTLEMENT');
 assert.equal(x.totalPayableKopecks,'0');
 assert.deepEqual(x.exactTotalPayableKopecks,{numerator:'123',denominator:'1000',unit:'kopeck'});
 assert.equal(x.moneyRoundingReviewRequired,true);
});
