// PP1990 app.3 notes 26–29, 46–48: one expense entry per instrument,
// allocate deduction per covered position. Multiple instruments retain separate lines.
import {readMoney,addMoney} from './exact-money.mjs';
const eq=([a,b],[c,d])=>a*d===b*c;
const str=x=>typeof x==='string'&&x.trim().length>0;
const bad=reason=>({status:'BLOCKED',reason});
export function mapGuaranteeReport({organizationId,year,claims=[],documents=[],rows}){
 if(!Array.isArray(claims)||!Array.isArray(documents)||!Array.isArray(rows))return bad('GUARANTEE_REPORT_CONTEXT');
 const byId=new Map(),used=new Set(),byRow=new Map(),rowIds=new Set(rows.map(r=>r.calculationRowId));
 for(const d of documents){
  if(!d||!str(d.id)||byId.has(d.id)||d.organizationId!==organizationId||d.year!==year||d.verified!==true||!str(d.reference)||!Number.isSafeInteger(d.feeKopecks)||d.feeKopecks<0||!Number.isSafeInteger(d.rateBasisPoints)||d.rateBasisPoints<0)return bad('GUARANTEE_REPORT_DOCUMENT');
  byId.set(d.id,d);
 }
 for(const claim of claims){
  if(claim?.appliedToPayable!==true||!Array.isArray(claim.reportScopes)||!Array.isArray(claim.rows))return bad('GROUP_GUARANTEE_FORM_MAPPING_REVIEW');
  for(const scope of claim.reportScopes){
   if(!['T1','T2'].includes(scope.table)||!Array.isArray(scope.rowIds)||!scope.rowIds.length||!Array.isArray(scope.instruments)||!scope.instruments.length||new Set(scope.rowIds).size!==scope.rowIds.length)return bad('GUARANTEE_REPORT_SCOPE');
   const targets=rows.filter(r=>scope.rowIds.includes(r.calculationRowId));
   if(targets.length!==scope.rowIds.length||targets.some(r=>'T'+r.table!==scope.table||byRow.has(r.calculationRowId)))return bad('GUARANTEE_REPORT_SCOPE');
   const lines=[];
   for(const g of scope.instruments){
    const d=byId.get(g.id);
    if(!d||used.has(g.id)||d.feeKopecks!==g.feeKopecks||d.rateBasisPoints!==g.rateBasisPoints)return bad('GUARANTEE_REPORT_DOCUMENT');
    used.add(g.id);lines.push({id:g.id,reference:d.reference,feeKopecks:g.feeKopecks,rateBasisPoints:g.rateBasisPoints});
   }
   for(const [i,r] of targets.entries()){
    const matches=claim.rows.filter(x=>x.rowId===r.calculationRowId);
    if(matches.length!==1||!rowIds.has(r.calculationRowId))return bad('GUARANTEE_REPORT_SCOPE');
    let deduction;try{deduction=readMoney(matches[0].deduction);}catch{return bad('GUARANTEE_REPORT_DEDUCTION');}
    byRow.set(r.calculationRowId,{deduction,lines:i===0?lines:[],scopeId:claim.id});
   }
  }
  if(claim.rows.some(x=>!byRow.has(x.rowId)))return bad('GUARANTEE_REPORT_SCOPE');
 }
 if(used.size!==documents.length)return bad('GUARANTEE_REPORT_UNUSED_DOCUMENT');
 return {status:'STAGING',byRow};
}
