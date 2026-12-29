import test from 'node:test';
import assert from 'node:assert/strict';
import {partialReport,reportPreviewMetrics} from './report-preview.mjs';
test('Manual 29.12 item 3.5 partial fee report preserves exact known monetary and mass values',()=>{
 const profile={id:'org',type:'legal',name:'Организация',roles:['producer']};
 const record={id:'r',table:1,group:10,name:'Мониторы',okpd:'26.20.17.110',grossKg:'20',normPercent:35,origin:'production_rf',sourceRefs:['operation']};
 const position={id:'r',formId:'APP1_T1',requiredKg:{numerator:'7',denominator:'1'},normBaseKg:'20',creditedKg:{numerator:'0',denominator:'1'},feeMassKg:{numerator:'7',denominator:'1'},accrued:{numerator:'230118',denominator:'10'},baseRubPerTonne:'32874',coefficient:1};
 const result=partialReport({formId:'PP1990_APP1',organizationId:'org',year:2026,profile,records:[record],positions:[position],reason:'MONEY_ROUNDING_REVIEW'});
 const cells=Object.fromEntries(result.draft.tables[0].rows[0].cells.map(c=>[c.key,c.value]));
 assert.equal(cells.feeRub,'230.118');
 assert.equal(result.canFileWithAuthority,false);
 assert.equal(result.draft.partial,true);
 assert.ok(reportPreviewMetrics(result.draft).some(m=>m.label==='Экосбор'&&m.value==='230.118'));
});
