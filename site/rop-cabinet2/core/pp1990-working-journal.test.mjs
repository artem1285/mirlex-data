import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareWorkingFee} from './pp1990-working-journal.mjs';
import {reconcile1990Payments} from './pp1990-payment-balance.mjs';
import {prepareProtectedReport} from './protected-report-preparation.mjs';
import {random} from '../staging/stress-fixtures.mjs';
import {calculationWorkbook} from '../server/calculation-register.mjs';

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
  operation('e','eaeu','6301209000',goods),
  operation('w','eaeu','PP/5','Полипропилен'),
  operation('o','nonEaeu','6301209000',goods),
  operation('x','nonEaeu','6103490001',experiment),
  operation('f','nonEaeu','6103490001',experiment,'2026-12-20')
 ]);
 assert.equal(context.record.grossKg,'6000');
 assert.equal(context.calculation.requiredKgExact,'2700');
 assert.equal(context.calculation.issues.length,0);
 assert.deepEqual(context.reportSources.PP1990_APP2,['f']);
 assert.deepEqual(context.reportSources.PP1990_APP3,['x']);
 assert.equal(context.calculation.positions.find(p=>p.formId==='APP3_T1').normBaseKg,'1000');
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

function confirmedRecycling(rowId,kg){
 const documentId='act-'+rowId;
 return {documentId,position:{rowId,group:1,grossKg:'1000',recycling:{
  verified:true,documentIds:[documentId],currentKg:kg,priorKg:'0',selfRecycledKg:'0',contractRecycledKg:kg,
  registryNumber:'Р-1',actRefs:'Акт 1',contractRefs:'Договор 1',outputName:'Изделие',outputOkpd:'22.22.19',outputKg:kg}},
  source:{id:documentId,documentId,maximumKg:kg,officialVerified:true,registryVerified:true,
   classificationVerified:true,legalPeriodVerified:true,documentVerified:true},
  allocation:{id:'alloc-'+rowId,evidenceId:documentId,kg,reportingYear:year,obligationId:rowId,
   periodEligibilityVerified:true,groupEligibilityVerified:true,carryoverEligibilityVerified:true,externalPriorUseChecked:true}};
}
function reviewed(positions,ids,extra={}){
 return {verified:true,organizationId,year,positions,sourceIds:ids,attachments:[],...extra};
}
test('confirmed export and reserved recycling flow through annual fee and evidence trail',async()=>{
 const source=operation('p','production','13.92.11.110',goods);
 for(const [kg,remaining,excess] of [['100','140','0'],['240','0','0'],['280','0','40']]){
  const r=confirmedRecycling('p',kg);
  r.position.export={kg:'200',verified:true,documentId:'export-doc',reference:'ДТ 1',exporter:'Самостоятельно'};
  const evidence=reviewed([r.position],['p','export-doc',r.documentId],{
   allocationControl:{evidence:[r.source],allocations:[r.allocation],serverReservationVerified:true}});
  const output=prepare([source],{verifiedEvidence:evidence});
  assert.equal(output.calculation.issues.length,0,JSON.stringify(output.calculation.issues));
  assert.equal(output.record.exportKg,'200');
  assert.equal(output.calculation.requiredKg,240);
  assert.equal(output.calculation.remainingKg,remaining);
  assert.equal(output.calculation.positions[0].nextYearCandidateKg.numerator,excess);
  assert.ok(output.reportSources.PP1990_APP1.includes(r.documentId));
  assert.ok(output.reportSources.PP742_APP1.includes(r.documentId));
  const recyclingReport=await report(output,'PP742_APP1');
  assert.equal(recyclingReport.status,'STAGING_PREPARED_REPORT',recyclingReport.reason);
  assert.equal((await report(output,'PP1990_APP1')).status,'STAGING_PREPARED_REPORT');
  const duplicate=prepare([source],{verifiedEvidence:{...evidence,allocationControl:{
   ...evidence.allocationControl,allocations:[r.allocation,{...r.allocation,id:'duplicate'}]}}});
  assert.equal(duplicate.calculation.feeKopecks,null);
 }
});
test('confirmed secondary-material record uses PP1901 and routes to Appendix 1 table 2',async()=>{
 const source=operation('p','production','13.92.11.110',goods);
 const secondary={name:'Вторичное сырьё',code:'13.10',kg:'500',share:'0.5',documentId:'decision',
  input:{organizationId,year,productKey:'p',section:1,origin:'production_rf',baseMassGrams:'1000000',normPercent:30,
   materials:[{id:'m1',kind:'primary',usedGrams:'500000',verified:true},
    {id:'m2',kind:'secondary',origin:'RF',alreadyCredited:false,usedGrams:'500000',verified:true}],
   confirmation:{verified:true,kind:'ROP_1991',reference:'Решение',organizationId,productKey:'p',year,
    confirmedBaseGrams:'1000000',eligibleGrams:'500000',totalGrams:'1000000',date:'2026-11-25'}}};
 const output=prepare([source],{verifiedEvidence:reviewed([{rowId:'p',group:1,grossKg:'1000',secondary}],
  ['p','decision','m1','m2'])});
 assert.equal(output.calculation.issues.length,0,JSON.stringify(output.calculation.issues));
 assert.equal(output.calculation.requiredKg,150);
 const position=output.calculation.positions[0];
 assert.equal(position.secondary.share,'0.5');
 assert.equal(position.secondary.confirmation,'Решение');
 assert.equal(Number(position.secondary.coefficient.numerator)/Number(position.secondary.coefficient.denominator),0.5);
 const result=await report(output,'PP1990_APP1');
 assert.equal(result.status,'STAGING_PREPARED_REPORT',result.reason);
 assert.equal(result.draft.tables[1].rows.length,1);
});
test('experiment supports confirmed prepayment and reserved recycling without double payment',async()=>{
 const x=operation('x','nonEaeu','6103490001',experiment);
 const r=confirmedRecycling('x','100');
 r.position.prepayment={kg:'50',reference:'Платёж до выпуска',verified:true,documentId:'payment',transactionId:'transaction'};
 const evidence=reviewed([r.position],['x',r.documentId,'payment'],{allocationControl:{evidence:[r.source],
  allocations:[r.allocation],serverReservationVerified:true}});
 const output=prepare([x],{verifiedEvidence:evidence});
 assert.equal(output.calculation.issues.length,0,JSON.stringify(output.calculation.issues));
 assert.equal(output.calculation.remainingKg,'150');
 for(const formId of ['PP750_APP3','PP1990_APP3']){
  const result=await report(output,formId);
  assert.equal(result.status,'STAGING_PREPARED_REPORT',result.reason);
 }
 const reused=prepare([x],{verifiedEvidence:evidence,confirmedPayments:[{transactionId:'transaction'}]});
 assert.equal(reused.calculation.issues[0].reason,'PREPAYMENT_REUSED_AS_ANNUAL');
});

test('2027 packaging uses full mass and its own rate year; out-of-period operation is rejected',()=>{
 const source=operation('w','packaging','16.24.11.110','Поддоны','2027-03-01','Выпуск','1000');
 const output=prepare([source],{year:2027,asOf:'2027-12-01'});
 assert.equal(output.calculation.requiredKg,1000);
 assert.equal(output.calculation.positions[0].year,2027);
 assert.equal(output.calculation.positions[0].normPercent,100);
 assert.match(output.calculation.positions[0].normBasis.label,/89-ФЗ/);
 assert.match(output.calculation.positions[0].coefficientBasis.url,/^https:/);
 assert.equal(prepare([source]).calculation.issues[0].reason,'INVALID_OPERATION_MASS_OR_PERIOD');
});

test('multiple pre-release dates expose independent choices and preserve the annual scope',()=>{
 const first=operation('a','nonEaeu','6103490001',experiment,'2026-12-20','ДТ 1');
 const second=operation('b','nonEaeu','6103490001',experiment,'2026-12-21','ДТ 2','2000');
 const output=prepare([first,second]);
 assert.equal(output.record.grossKg,'0');
 assert.equal(output.reports.PP1990_APP2,undefined);
 assert.deepEqual(output.releaseChoices.map(c=>c.id),['a','b']);
 assert.deepEqual(output.releaseReports.b.sourceIds,['b']);
 assert.equal(output.releaseQuotes.b,String(2n*BigInt(output.releaseQuotes.a)));
});

test('rounding, missing applicable documents and payment coverage keep the exact liability visible',()=>{
 const producer=operation('p','production','13.92.11.110',goods);
 const baseline=prepare([producer]);
 const fee=baseline.calculation.feeKopecks;
 const payment={transactionId:'payment',organizationId,reportYear:2026,formId:'APP1_T1',
  verified:true,accountingReconciled:true,purpose:'annual_fee',kopecks:fee};
 const paid=prepare([producer],{confirmedPayments:[payment]});
 assert.equal(paid.calculation.paymentBalance.remainingKopecks,'0');
 assert.equal(paid.calculation.feeKopecks,fee);
 const unsupported=prepare([producer],{verifiedEvidence:reviewed([],['p'],{
  decisions:[{documentId:'unavailable',persistentReservationVerified:true}]} )});
 assert.equal(unsupported.calculation.issues[0].reason,'VERIFIED_OFFSET_DOCUMENT_REQUIRED');
 const base2027=prepare([operation('pack','packaging','16.24.11.110','Поддоны',
  '2027-01-01','Выпуск','99999999')],{year:2027,asOf:'2027-12-02'});
 assert.equal(base2027.calculation.requiredMass.numerator,'99999999');
});

test('one act or its line cannot enter through multiple evidence identifiers',()=>{
 const source=operation('p','production','13.92.11.110',goods);
 const r=confirmedRecycling('p','100');
 const output=prepare([source],{verifiedEvidence:reviewed([r.position],['p',r.documentId],{
  allocationControl:{evidence:[r.source,{...r.source,id:'alias',documentLineId:'line-1'}],
   allocations:[r.allocation],serverReservationVerified:true}})});
 assert.equal(output.calculation.issues[0].reason,'VERIFIED_ALLOCATION_DOCUMENT_REUSED');
});

test('official tyre evidence may distinguish coefficients within one catalog classification',()=>{
 const name='Шины и покрышки пневматические для легковых автомобилей новые';
 const code='22.11.11.000';
 const entries=['a','b'].map(id=>operation(id,'production',code,name));
 const classifications=entries.map(({id:operationId},index)=>({
  operationId,documentId:'certificate-'+operationId,code,group:5,verified:true,
  tyreEvidence:{verified:true,specialRuleApplies:true,officialCertificateData:index?'absent':'present'}
 }));
 const output=prepare(entries,{verifiedEvidence:reviewed([],['a','b','certificate-a','certificate-b'],{classifications})});
 assert.equal(output.calculation.issues.length,0);
 assert.deepEqual(output.calculation.positions.map(r=>r.coefficient),[1,18]);
 assert.match(output.calculation.positions[0].coefficientRule.label,/2392/);
 assert.notEqual(output.calculation.positions[0].coefficientRule.explanation,output.calculation.positions[1].coefficientRule.explanation);
 assert.deepEqual(output.calculation.positions.map(r=>r.sourceIds),[['a'],['b']]);
});

test('seeded balances reconcile PP741, 742 and 1990 against an independent control',async()=>{
 const seed=0x741742;
 const next=random(seed);
 for(let index=0;index<300;index++){
  const exportKg=next(400),creditedCandidate=1+next(380);
  try{
   const source=operation('p','production','13.92.11.110',goods);
   const recycling=confirmedRecycling('p',String(creditedCandidate));
   if(exportKg)recycling.position.export={kg:String(exportKg),verified:true,documentId:'dt',
    reference:'ДТ 1',exporter:'Самостоятельно'};
   const evidence=reviewed([recycling.position],['p','dt',recycling.documentId],{
    allocationControl:{evidence:[recycling.source],allocations:[recycling.allocation],serverReservationVerified:true}});
   const output=prepare([source],{verifiedEvidence:evidence});
   const base=1000-exportKg,required=base*30;
   const credited=Math.min(required,creditedCandidate*100);
   const remaining=required-credited;
   const billed=Math.floor((remaining+50)/100);
   assert.deepEqual(output.calculation.issues,[]);
   assert.equal(output.calculation.requiredKg,required/100);
   assert.equal(Number(output.calculation.remainingKg),remaining/100);
   assert.equal(output.calculation.feeKopecks,String(billed*2025));
   const drafts=await Promise.all(['PP741_APP1','PP742_APP1','PP1990_APP1'].map(form=>report(output,form)));
   for(const draft of drafts)assert.equal(draft.status,'STAGING_PREPARED_REPORT',draft.reason);
   const fields=drafts.map(draft=>Object.fromEntries(draft.draft.tables[0].rows[0].cells.map(cell=>[cell.key,cell.value])));
   assert.equal(Number(fields[0].grossKg),1000);
   assert.equal(Number(fields[0].obligationKg),base);
   assert.equal(Number(fields[1].creditedKg),credited/100);
   assert.equal(Number(fields[2].feeMassKg),billed);
   assert.equal(Number(fields[2].feeRub)*100,billed*2025);
  }catch(error){throw Error(JSON.stringify({seed,index,exportKg,creditedCandidate}),{cause:error});}
 }
});

test('Previously excluded group 40 rows do not enter a calculation until deliberately saved as listed',()=>{
 const entry={...operation('p40','eaeu','','Другие виды пластмассы'),packagingMark:'OTHER/19',reportYear:2026};
 const historic=prepare([{...entry,ropStatus:'not_listed'}]);
 assert.equal(historic.massByKind.packagingKg,'0');
 assert.deepEqual(historic.calculation.issues,[]);
 const legacy=prepare([entry]);
 assert.equal(legacy.massByKind.packagingKg,'0');
 assert.ok(legacy.calculation.issues.some(issue=>issue.reason==='CLASSIFICATION_REQUIRED'));
 const confirmed=prepare([{...entry,ropStatus:'listed'}]);
 assert.equal(confirmed.massByKind.packagingKg,'1000');
 assert.equal(confirmed.calculation.requiredKgExact,'750');
});

test('planned supply errors are isolated from the annual calculation until the operation date',()=>{
 const actual=operation('actual','production','13.92.11.110',goods);
 const invalid=operation('future','production','99.99.99.999','Не определено','2026-12-20');
 const duplicate=operation('planned-copy','production',actual.code,actual.name,'2026-12-21',actual.reference);
 const baseline=prepare([actual]);
 const checked=prepare([duplicate,invalid,actual]);
 assert.equal(checked.calculation.feeKopecks,baseline.calculation.feeKopecks);
 assert.equal(checked.record.grossKg,'1000');
 assert.deepEqual(checked.calculation.issues,[]);
 assert.deepEqual(checked.calculation.plannedIssues.map(i=>i.operationId).sort(),['future','planned-copy']);
 const occurred=prepare([duplicate,invalid,actual],{asOf:'2026-12-22'});
 assert.equal(occurred.calculation.feeKopecks,null);
 assert.ok(occurred.calculation.issues.some(issue=>issue.reason==='CLASSIFICATION_REQUIRED'));
 const reusedId=prepare([actual,{...actual,date:'2026-12-20'}]);
 assert.equal(reusedId.calculation.feeKopecks,null);
 assert.ok(reusedId.calculation.issues.some(issue=>issue.reason==='DUPLICATE_OPERATION_LINE'));
});

test('experiment fee mass is preserved exactly in the calculation workbook',()=>{
 const source=operation('fractional','nonEaeu','6103490001',experiment,'2026-10-01','ДТ', '1');
 const model=prepare([source]);
 const position=model.calculation.positions[0];
 assert.equal(position.formId,'APP3_T1');
 assert.equal(position.normBaseKg,'1');
 assert.equal(position.feeMassKg,'0.3');
 const bytes=calculationWorkbook({...model,year,organization:profile.name,sources:[source],totals:{}});
 // Stored ZIP sheets contain the exact decimal string in the fee-mass column.
 const xml=bytes.toString('utf8');
 assert.match(xml,/<c r="Q3" t="inlineStr"><is><t xml:space="preserve">0\.3<\/t>/);
 assert.doesNotMatch(xml,/undefined\/undefined/);
});

test('Manual 29.12 item 2.8b actual import date not replaced with planned customs release',async()=>{
 const entry={...operation('f','nonEaeu','6103490001',experiment,'2026-12-20'),importDate:'2026-12-01'};
 const input=prepare([entry]).massReleaseReports.f.input;
 assert.equal(input.releaseDate,'2026-12-20');
 assert.equal(input.importDate,'2026-12-01');
 const result=await prepareProtectedReport({session:{authenticated:true,subjectId:'user'},request:{organizationId,year,formId:'PP741_APP2',sourceIds:['f']},authorize:()=>true,loadReportContext:scope=>({...scope,authenticated:true,serverEvidenceVerified:true,input})});
 assert.equal(result.draft.importDate,'2026-12-01');
 assert.equal(result.canFileWithAuthority,false);
 const missing=prepare([{...entry,importDate:undefined}]).massReleaseReports.f.input;
 assert.equal(missing.importDate,undefined);
});
