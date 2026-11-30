import test from 'node:test';
import assert from 'node:assert/strict';
import {roundNonnegativeFraction,applyVerifiedAdjustment} from './verified-adjustment.mjs';
test('exact half-up without floating point',()=>{assert.equal(roundNonnegativeFraction('499','1000'),'0');assert.equal(roundNonnegativeFraction('500','1000'),'1');assert.equal(roundNonnegativeFraction('1500','1000'),'2');assert.throws(()=>roundNonnegativeFraction('1','0'));});
const scope={organizationId:'org',year:2026,formId:'APP1_T1',rowId:'r'};
const a={...scope,id:'a',legalMappingVerified:true,persistentReservationVerified:true,unit:'kopeck',amount:'30'};
test('verified adjustments never exceed balance or cross scope',()=>{assert.equal(applyVerifiedAdjustment({...scope,base:'100',adjustments:[a]}).payableKopecks,'70');for(const adjustments of [[a,a],[{...a,year:2025}],[{...a,amount:'101'}],[{...a,persistentReservationVerified:false}]])assert.equal(applyVerifiedAdjustment({...scope,base:'100',adjustments}).status,'BLOCKED');});
