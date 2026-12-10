import {addMoney,subtractMoney,readMoney,moneyJson,displayMoney} from './exact-money.mjs';

const deny=reason=>({status:'BLOCKED',reason});
const id=value=>typeof value==='string'&&/^[A-Za-z0-9._:-]{1,160}$/.test(value);

export function paymentKopecksFromJournal(value){
 if(typeof value!=='string'||!/^\d{1,8}(?:\.\d{1,2})?$/.test(value))return null;
 const [rubles,fraction='']=value.split('.');
 const amount=BigInt(rubles)*100n+BigInt(fraction.padEnd(2,'0'));
 return amount>0n?amount:null;
}

export function formatJournalRubles(kopecks){
 return String(kopecks/100n)+(kopecks%100n?'.'+String(kopecks%100n).padStart(2,'0'):'');
}

// Only independently confirmed annual payments reach this adapter. The
// statutory amount and the cash balance remain separate. Pre-release
// payments already included as mass in Appendix 3 cannot be used here.
export function reconcile1990Payments({organizationId,year,settlement,payments}={}){
 if(!id(organizationId)||!Number.isInteger(year)||settlement?.status!=='STAGING_SETTLEMENT'||
    !Array.isArray(settlement.forms)||!Array.isArray(payments))return deny('PAYMENT_RECONCILIATION_CONTEXT');
 const forms=new Map(settlement.forms.map(form=>[form.id,form])),used=new Set();
 if(forms.size!==settlement.forms.length)return deny('PAYMENT_TARGET_CONFLICT');
 const paidByForm=new Map(),documents=new Set(),operations=new Set();
 for(const payment of payments){
  if(!payment||payment.organizationId!==organizationId||payment.reportYear!==year||
     payment.verified!==true||payment.accountingReconciled!==true||payment.purpose!=='annual_fee'||
     !id(payment.transactionId)||used.has(payment.transactionId)||!forms.has(payment.formId)||
     typeof payment.kopecks!=='string'||!/^([1-9]\d{0,19})$/.test(payment.kopecks))
   return deny('PAYMENT_SOURCE_UNVERIFIED_OR_REUSED');
  for(const [value,index] of [[payment.documentId,documents],[payment.operationId,operations]]){
   if(value==null)continue;
   if(!id(value)||index.has(value))return deny('PAYMENT_SOURCE_UNVERIFIED_OR_REUSED');
   index.add(value);
  }
  used.add(payment.transactionId);
  paidByForm.set(payment.formId,(paidByForm.get(payment.formId)??0n)+BigInt(payment.kopecks));
 }
 try{
  const result=[];
  let total=[0n,1n],displayTotal=0n;
  for(const [formId,form] of forms){
   const payable=readMoney(form.exactPayableKopecks),paid=paidByForm.get(formId)??0n;
   const overpaid=paid*payable[1]>payable[0];
   const remaining=overpaid?[0n,1n]:subtractMoney(payable,[paid,1n]);
   const excess=overpaid?subtractMoney([paid,1n],payable):[0n,1n];
   result.push({formId,paidKopecks:String(paid),remaining:moneyJson(remaining),overpayment:moneyJson(excess)});
   total=addMoney(total,remaining);
   displayTotal+=BigInt(displayMoney(remaining));
  }
  return {status:'RECONCILED',forms:result,exactRemainingKopecks:moneyJson(total),
   remainingKopecks:String(displayTotal),moneyRoundingReviewRequired:settlement.moneyRoundingReviewRequired===true};
 }catch{return deny('PAYMENT_PRECISION_REVIEW');}
}
