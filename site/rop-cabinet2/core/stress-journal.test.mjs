import assert from 'node:assert/strict';
import test from 'node:test';
import {prepareWorkingFee} from './pp1990-working-journal.mjs';
import {reconcile1990Payments} from './pp1990-payment-balance.mjs';
import {massGrams} from './mass-rounding.mjs';
import {prepareProtectedReport} from './protected-report-preparation.mjs';
import {seed,random,profile,row,roles,generate,expected} from '../staging/stress-fixtures.mjs';

const organizationId=profile.id;
const prepare=(operations,year,extra)=>prepareWorkingFee({organizationId,year,profile,operations,asOf:year+'-12-31',...extra});
const draft=async(context,formId,year)=>prepareProtectedReport({
 session:{authenticated:true,subjectId:'stress-user'},
 request:{organizationId,year,formId,sourceIds:context.reportSources[formId]},
 authorize:()=>true,loadReportContext:scope=>({...scope,authenticated:true,serverEvidenceVerified:true,input:context.reports[formId]})
});
const amount=value=>{
 const [whole,fraction='']=value.split('.');
 return BigInt(whole)*100000n+BigInt(fraction.padEnd(5,'0'));
};
test('10,000 seeded operational sequences agree with independent mass and fee controls',async()=>{
 const next=random();
 let operations=0,checkpoints=0,validatedReports=0,roundingBlocks=0;
 for(let run=0;run<10000;run++){
  const year=2026+next(2);
  let result,check,entries;
  try{
   entries=generate(next,year,15,(snapshot,step)=>{
    try{
     result=prepare(snapshot,year);
     check=expected(snapshot,year);
     assert.deepEqual(result.calculation.issues,[]);
     assert.equal(result.record.grossKg,check.gross);
     assert.equal(result.calculation.requiredKg,check.required);
     assert.equal(result.calculation.feeKopecks,check.fee);
     if(check.fee!==null)assert.equal(result.calculation.paymentBalance.remainingKopecks,check.fee);
     for(const position of result.calculation.positions??[]){
      assert.ok(BigInt(position.remainingKg.numerator)>=0n);
      assert.equal(position.creditedKg.numerator,'0');
     }
     checkpoints++;
    }catch(error){throw Error(JSON.stringify({step,snapshot}),{cause:error});}
   });
   operations+=entries.length;
   if(run%100===0)for(const [form,total] of [['PP1990_APP1',check.general],['PP1990_APP3',check.experimental]]){
    if(!result.reports[form])continue;
    const saved=await draft(result,form,year);
    if(check.general%1000n||check.experimental%1000n){
     assert.equal(saved.reason,'MONEY_ROUNDING_REVIEW');
     roundingBlocks++;
     continue;
    }
    assert.equal(saved.status,'STAGING_PREPARED_REPORT',saved.reason);
    assert.equal(saved.draft.tables.reduce((sum,t)=>sum+amount(t.summary?.payableRub??'0'),0n),total);
    validatedReports++;
   }
  }catch(error){throw Error(JSON.stringify({seed,run,year,entries}),{cause:error});}
 }
 console.log(JSON.stringify({seed,sequences:10000,operations,checkpoints,validatedReports,roundingBlocks}));
});

function combinations(values,size,start=0,prefix=[]){
 if(prefix.length===size)return [prefix];
 return values.slice(start).flatMap((value,i)=>combinations(values,size,start+i+1,[...prefix,value]));
}
test('exhaustive 3-way and 4-way interaction projections',()=>{
 const levels=[roles,[2026,2027],['1','5','99999999'],['ordinary','repeat','wrong-year'],
  ['none','verified','unverified'],['none','matched','excess','reused'],['none','edit']];
 const dimensions=levels.map((_,i)=>i),groups=[...combinations(dimensions,3),...combinations(dimensions,4)];
 let states=[[]];
 for(const values of levels)states=states.flatMap(row=>values.map(value=>[...row,value]));
 const projections=groups.map(()=>new Set());
 for(const state of states){
  const [type,year,quantity,event,confirmation,cash,correction]=state;
  const input=row('primary',type,quantity,year);
  if(correction==='edit')input.quantity=String(+quantity+1);
  if(event==='wrong-year')input.date=(year===2026?2027:2026)+'-01-01';
  const entries=[input,row('declaration','export',2,year)];
  if(event==='repeat')entries.push({...input,id:'repeat'});
  const verifiedExport=confirmation==='verified'&&type==='production';
  const evidence=confirmation==='none'?undefined:{organizationId,year,verified:confirmation==='verified',
   positions:verifiedExport?[{rowId:'primary',group:1,grossKg:input.quantity,
    export:{kg:'1',verified:true,documentId:'export-proof',reference:'ДТ 1',exporter:'Самостоятельно'}}]:[],
   sourceIds:['primary','export-proof'],attachments:[]};
  const output=prepare(entries,year,{verifiedEvidence:evidence});
  if(event!=='ordinary'||confirmation==='unverified'){
   assert.equal(output.calculation.feeKopecks,null,JSON.stringify(state));
  }else{
   const control=verifiedExport?[{...input,quantity:String(+input.quantity-1)}]:entries;
   assert.equal(output.calculation.feeKopecks,expected(control,year).fee??'0',JSON.stringify(state));
   assert.equal(output.record.exportKg,verifiedExport?'1':'0',JSON.stringify(state));
   const settlement={status:'STAGING_SETTLEMENT',forms:output.calculation.settlementForms};
   const form=settlement.forms[0];
   const receipt={organizationId,reportYear:year,verified:true,accountingReconciled:true,purpose:'annual_fee',
    transactionId:'tx-1',documentId:'receipt',operationId:'payment',formId:form.id,kopecks:cash==='excess'?'9999999999999999':'1'};
   const result=reconcile1990Payments({organizationId,year,settlement,
    payments:cash==='none'?[]:cash==='reused'?[receipt,{...receipt,transactionId:'alias'}]:[receipt]});
   if(cash==='reused')assert.equal(result.status,'BLOCKED');
   else{
    assert.equal(result.status,'RECONCILED');
    assert.ok(BigInt(result.exactRemainingKopecks.numerator)>=0n);
    if(cash==='excess')assert.equal(result.remainingKopecks,'0');
   }
  }
  groups.forEach((group,i)=>projections[i].add(JSON.stringify(group.map(index=>state[index]))));
 }
 for(const [i,group] of groups.entries())assert.equal(projections[i].size,group.reduce((n,j)=>n*levels[j].length,1));
 console.log(JSON.stringify({factorial:states.length,threeWay:projections.slice(0,35).reduce((n,s)=>n+s.size,0),
  fourWay:projections.slice(35).reduce((n,s)=>n+s.size,0)}));
});

test('seeded dimensional properties cover fractional mass, large totals and invalid precision',()=>{
 const next=random(seed^0xfabc);
 for(let i=0;i<2000;i++){
  const whole=BigInt(next(1000000000))*100000n+BigInt(next(100000));
  const fractional=next(1000);
  const kg=whole+'.'+String(fractional).padStart(3,'0');
  const grams=whole*1000n+BigInt(fractional);
  const tonnes=String(grams/1000000n)+','+String(grams%1000000n).padStart(6,'0');
  assert.equal(massGrams(kg,'kg'),grams);
  assert.equal(massGrams(tonnes,'t'),grams);
  assert.throws(()=>massGrams(kg+'1','kg'),/SUB_GRAM_PRECISION/);
  assert.throws(()=>massGrams('-'+kg,'kg'),/INVALID_MASS/);
 }
});

test('cash balance uses the same per-form kopeck rounding as the amount due',()=>{
 const settlement={status:'STAGING_SETTLEMENT',forms:['APP1_T1','APP3_T1'].map(id=>({
  id,exactPayableKopecks:{numerator:'3',denominator:'5'}
 }))};
 const result=reconcile1990Payments({organizationId,year:2026,settlement,payments:[]});
 assert.equal(result.remainingKopecks,'2');
 assert.equal(result.exactRemainingKopecks.numerator,'6');
 assert.equal(result.exactRemainingKopecks.denominator,'5');
});

test('one payment cannot be replayed under another transaction identifier',()=>{
 const settlement={status:'STAGING_SETTLEMENT',forms:[{id:'APP1_T1',exactPayableKopecks:{numerator:'1000',denominator:'1'}}]};
 const payment={organizationId,reportYear:2026,verified:true,accountingReconciled:true,purpose:'annual_fee',
  transactionId:'bank-1',documentId:'receipt',operationId:'journal-op',formId:'APP1_T1',kopecks:'100'};
 for(const alias of [{documentId:'other-receipt'},{operationId:'other-operation'}]){
  const result=reconcile1990Payments({organizationId,year:2026,settlement,
   payments:[payment,{...payment,transactionId:'bank-2',...alias}]});
  assert.equal(result.reason,'PAYMENT_SOURCE_UNVERIFIED_OR_REUSED');
 }
});

test('release boundary and year rollover do not put future or invalid mass in annual drafts',()=>{
 const release=(date,asOf,year=2026)=>prepare([{...row('release','nonEaeu',1000,year),date}],year,{asOf});
 const planned=release('2026-09-01','2026-08-31');
 assert.equal(planned.record.grossKg,'0');
 assert.equal(planned.calculation.feeKopecks,null);
 assert.deepEqual(planned.releaseChoices.map(choice=>choice.date),['2026-09-01']);
 const actual=release('2026-09-01','2026-09-01');
 assert.equal(actual.record.grossKg,'1000');
 assert.equal(actual.calculation.feeKopecks,'607500');
 assert.ok(actual.reports.PP1990_APP3);
 assert.deepEqual(actual.releaseChoices,[]);
 assert.equal(release('2027-01-01','2026-12-31').calculation.issues[0].reason,'INVALID_OPERATION_MASS_OR_PERIOD');
 assert.equal(release('2027-01-01','2027-01-01',2027).calculation.feeKopecks,'842400');
 assert.equal(release('2027-02-29','2027-03-01',2027).calculation.issues[0].reason,'INVALID_OPERATION_MASS_OR_PERIOD');
 const zero=prepare([row('zero','production',0)],2026);
 assert.equal(zero.calculation.issues[0].reason,'INVALID_OPERATION_MASS_OR_PERIOD');
});
