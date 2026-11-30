// Internal settlement adjustments; exact fractions, no implicit rounding.
// PP1990 app.3 and PP1486 p.6: apply only authenticated, reserved, mapped claims.
import {allocateOffset} from './offset1990.mjs';
const deny=reason=>({status:'BLOCKED',reason,publicationAllowed:false});
const num=x=>typeof x==='string'&&/^\d+$/.test(x);
export function settleAdjustments({settlement,rows,adjustments,organizationId,year,decisions}){
 if(settlement?.status!=='STAGING_SETTLEMENT'||!Array.isArray(rows)||!Array.isArray(adjustments)||!Array.isArray(decisions))return deny('ADJUSTMENT_CONTEXT_REQUIRED');
 const totals=new Map(settlement.forms.map(f=>[f.id,BigInt(f.grossKopecks)]));
 const byRow=new Map(rows.map(r=>[r.id,r]));
 const details=new Map(settlement.details.map(r=>[r.id,r]));
 const used=new Set(),rowTotals=new Map(),formTotals=new Map();
 for(const a of adjustments){
  if(!a||!a.id||used.has(a.id)||a.organizationId!==organizationId||a.year!==year||a.legalMappingVerified!==true||a.persistentReservationVerified!==true||!num(a.amount?.numerator)||!num(a.amount?.denominator)||BigInt(a.amount.denominator)===0n)return deny('ADJUSTMENT_EVIDENCE_REQUIRED');
  used.add(a.id);
  if(!totals.has(a.formId))return deny('ADJUSTMENT_FORM_MISSING');
  const n=BigInt(a.amount.numerator),d=BigInt(a.amount.denominator);
  if(a.kind==='guarantee'){
   const r=byRow.get(a.rowId),p=details.get(a.rowId);
   if(r?.route!=='PP750'||r.formId!==a.formId||!p||r.experimentAmounts.guaranteeFeeKopecks!==0)return deny('GUARANTEE_SCOPE_OR_DOUBLE_DISCOUNT');
   const old=rowTotals.get(r.id)||[0n,1n],nn=old[0]*d+n*old[1],dd=old[1]*d;
   if(nn*BigInt(p.gross.denominator)>BigInt(p.gross.numerator)*dd)return deny('ROW_DISCOUNT_EXCEEDS_FEE');
   rowTotals.set(r.id,[nn,dd]);
  }else if(a.kind!=='prior_export_fee')return deny('UNSUPPORTED_ADJUSTMENT');
  const old=formTotals.get(a.formId)||[0n,1n];formTotals.set(a.formId,[old[0]*d+n*old[1],old[1]*d]);
 }
 const forms=[];
 for(const [id,gross] of totals){
  const [n,d]=formTotals.get(id)||[0n,1n];
  if(n%d!==0n)return deny('ADJUSTMENT_ROUNDING_REVIEW');
  const amount=n/d;
  if(amount>gross||gross>BigInt(Number.MAX_SAFE_INTEGER))return deny('ADJUSTMENT_EXCEEDS_FORM');
  forms.push({id,grossKopecks:Number(gross-amount),beforeAdjustmentsKopecks:gross.toString(),adjustmentKopecks:amount.toString()});
 }
 const result=allocateOffset({organizationId,year,forms,decisions});
 if(result.status!=='STAGING')return deny(result.reason);
 return {...settlement,forms:result.forms,totalPayableKopecks:result.forms.reduce((s,f)=>s+BigInt(f.payableKopecks),0n).toString(),adjustmentsApplied:true,publicationAllowed:false,officialReportAllowed:false};
}
