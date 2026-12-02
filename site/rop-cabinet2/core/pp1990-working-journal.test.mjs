import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareWorkingFee} from './pp1990-working-journal.mjs';
import {reconcile1990Payments} from './pp1990-payment-balance.mjs';
import {prepareProtectedReport} from './protected-report-preparation.mjs';

const organizationId='test-org',year=2026,asOf='2026-12-02';
const profile={id:organizationId,type:'legal',name:'Организация',legalForm:'ООО',inn:'1234567890',
 kpp:'987654321',ogrn:'1234567890123',address:'Адрес',registrationDocument:'Запись',okved:'13.92',
 okato:'12345678',oktmo:'12345678',phone:'+70000000000',preparerName:'Эколог',preparerPosition:'Эколог',
 roles:['producer','importer']};
const goods='Одеяла (кроме электрических одеял)';
const experiment='Брюки мужские или для мальчиков трикотажные или вязаные';
const operation=(id,type,code,name,date='2026-10-01',reference=id,quantity='1000')=>
 ({id,type,code,name,date,reference,quantity});
const prepare=(operations,options)=>prepareWorkingFee({organizationId,year,asOf,profile,operations,...options});
async function report(context,formId){
 const request={organizationId,year,formId,sourceIds:context.reportSources[formId]};
 return prepareProtectedReport({session:{authenticated:true,subjectId:'user'},request,authorize:()=>true,
  loadReportContext:scope=>({...scope,authenticated:true,serverEvidenceVerified:true,input:context.reports[formId]})});
}
test('working origins use different statutory tables and a planned release is outside annual mass',async()=>{
 const context=prepare([
  operation('p','production','13.92.11.110',goods),
  operation('k','packaging','16.24.11.110','Поддоны'),
  operation('e','eaeu','6301100000',goods),
  operation('w','eaeu','PP/5','Полипропилен'),
  operation('o','nonEaeu','6301100000',goods),
  operation('x','nonEaeu','6103490001',experiment),
  operation('f','nonEaeu','6103490001',experiment,'2026-12-20')
 ]);
 assert.equal(context.record.grossKg,'6000');
 assert.equal(context.calculation.requiredKgExact,'2700');
 assert.equal(context.calculation.issues.length,0);
 assert.deepEqual(context.reportSources.PP1990_APP2,['f']);
 assert.deepEqual(context.reportSources.PP1990_APP3,['x']);
 for(const formId of ['PP1990_APP1','PP1990_APP2','PP1990_APP3','PP750_APP2']){
  const result=await report(context,formId);
  assert.equal(result.status,'STAGING_PREPARED_REPORT',result.reason);
 }
 const annual=await report(context,'PP1990_APP1');
 assert.deepEqual(annual.draft.tables.map(t=>t.rows.length),[4,0,1]);
 assert.ok(annual.draft.tables[0].rows.some(r=>r.group===17));
 assert.equal(annual.draft.tables[2].rows[0].group,38);
});
test('unverified exports and reuse of a source line cannot lower the fee',()=>{
 const source=operation('p','production','13.92.11.110',goods);
 const baseline=prepare([source]);
 const ignored=prepare([source,operation('q','export',source.code,goods),operation('r','recycling',source.code,goods)]);
 assert.equal(ignored.calculation.feeKopecks,baseline.calculation.feeKopecks);
 const duplicate=prepare([source,{...source,id:'duplicate'}]);
 assert.equal(duplicate.calculation.feeKopecks,null);
 assert.equal(duplicate.calculation.issues[0].reason,'DUPLICATE_OPERATION_LINE');
});
test('confirmed cash remains separate from the statutory fee, with no cross-form offsets or reuse',()=>{
 const organizationId='org';
 const payment={transactionId:'unique',organizationId,reportYear:2026,formId:'APP1_T1',
  verified:true,accountingReconciled:true,purpose:'annual_fee',kopecks:'150'};
 const settlement={status:'STAGING_SETTLEMENT',forms:['APP1_T1','APP3_T1'].map(id=>({
  id,exactPayableKopecks:{numerator:'100',denominator:'1'}
 }))};
 const context={organizationId,year,settlement};
 const result=reconcile1990Payments({...context,payments:[payment]});
 assert.equal(result.remainingKopecks,'100');
 assert.equal(result.forms[0].overpayment.numerator,'50');
 assert.equal(reconcile1990Payments({...context,payments:[payment,{...payment,formId:'APP3_T1'}]}).status,'BLOCKED');
 assert.equal(reconcile1990Payments({...context,payments:[{...payment,purpose:'pre_release'}]}).status,'BLOCKED');
});

test('rounding is applied after aggregation of the same annual classification',async()=>{
 const entries=['a','b'].map(id=>operation(id,'production','13.92.11.110',goods,'2026-03-01',id,'1'));
 const input=prepare(entries);
 assert.equal(input.calculation.requiredKgExact,'0.6');
 const filed=await report(input,'PP1990_APP1');
 assert.equal(filed.status,'STAGING_PREPARED_REPORT',filed.reason);
 const row=filed.draft.tables[0].rows[0];
 assert.equal(row.cells.find(c=>c.key==='feeMassKg').value,'1');
 assert.equal(row.cells.find(c=>c.key==='feeRub').value,'20.25');
});

test('group 5 uses the ordinary coefficient only outside the special OKPD list',()=>{
 const ordinary=prepare([operation('bike','production','22.11.12.120','Шины пневматические для велосипедов')]);
 assert.equal(ordinary.calculation.feeKopecks,'556750');
 const special=prepare([operation('car','production','22.11.11.000',
  'Шины и покрышки пневматические для легковых автомобилей новые')]);
 assert.equal(special.calculation.feeKopecks,null);
 assert.equal(special.calculation.issues[0].reason,'TYRE_SCOPE_UNVERIFIED');
});
