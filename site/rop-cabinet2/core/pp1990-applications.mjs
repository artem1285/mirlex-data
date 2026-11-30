// PP1990 applications 4, 6, 8. Drafts only; authority decisions are never generated.
import {reportOrganization} from './report-organization.mjs';
const names={4:'Заявление о проведении совместной сверки расчетов суммы экологического сбора',6:'Заявление о зачете суммы излишне уплаченного (взысканного) экологического сбора',8:'Заявление о возврате суммы излишне уплаченного (взысканного) экологического сбора'};
const str=x=>typeof x==='string'&&x.trim().length>0;
const money=x=>typeof x==='string'&&/^\d{1,20}$/.test(x);
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const bad=reason=>({status:'BLOCKED',reason,officialReportAllowed:false,canFileWithAuthority:false});
const amount=x=>({rubles:(BigInt(x)/100n).toString(),kopecks:(BigInt(x)%100n).toString().padStart(2,'0')});
function thirdAnniversary(s){const [y,m,d]=s.split('-').map(Number);const last=new Date(Date.UTC(y+3,m,0)).getUTCDate();return new Date(Date.UTC(y+3,m-1,Math.min(last,d))).toISOString().slice(0,10);}
export function build1990Application({appendix,organizationId,organization,applicationDate,signer,attachments,reconciliation,payments,reason,calculationReference,erroneousPayment,requestedKopecks,bank,lastPaymentDate,serverEvidenceVerified}={}){
 const profile=reportOrganization(organization,organizationId);
 if(![4,6,8].includes(appendix)||!profile||serverEvidenceVerified!==true||!date(applicationDate)||!str(signer?.name)||signer.authorityVerified!==true||!Array.isArray(attachments)||!attachments.length||attachments.some(a=>!a||!str(a.name)||!str(a.documentId)||a.verified!==true||a.organizationId!==organizationId))return bad('APPLICATION_CONTEXT_REQUIRED');
 if(new Set(attachments.map(a=>a.documentId)).size!==attachments.length)return bad('DUPLICATE_ATTACHMENT');
 let fields={recipient:'Росприроднадзор',applicant:profile,signerName:signer.name,applicationDate};
 if(appendix===4){
  if(!attachments.some(a=>['payment','export','component','overpayment_evidence'].includes(a.kind)))return bad('RECONCILIATION_EVIDENCE_REQUIRED');
 }else{
  if(!date(lastPaymentDate)||lastPaymentDate>applicationDate||applicationDate>thirdAnniversary(lastPaymentDate))return bad('THREE_YEAR_PERIOD_REVIEW');
  if(!reconciliation||reconciliation.organizationId!==organizationId||reconciliation.officialVerified!==true||!str(reconciliation.number)||!date(reconciliation.date)||reconciliation.date>applicationDate||!money(reconciliation.availableKopecks)||!money(requestedKopecks)||BigInt(requestedKopecks)===0n||BigInt(requestedKopecks)>BigInt(reconciliation.availableKopecks))return bad('RECONCILIATION_AMOUNT_REQUIRED');
  if(appendix===6&&BigInt(requestedKopecks)!==BigInt(reconciliation.availableKopecks))return bad('OFFSET_RECONCILIATION_MISMATCH');
  if(!attachments.some(a=>a.kind==='signer_authority')||signer.representative===true&&!attachments.some(a=>a.kind==='representative_authority'))return bad('AUTHORITY_DOCUMENT_REQUIRED');
  if(!Array.isArray(payments)||!payments.length||payments.some(p=>!p||p.organizationId!==organizationId||p.verified!==true||!str(p.number)||!date(p.date)||p.date>lastPaymentDate)||new Set(payments.map(p=>p.number+'|'+p.date)).size!==payments.length||!str(reason)||erroneousPayment!==true&&!str(calculationReference))return bad('PAYMENT_EVIDENCE_REQUIRED');
  fields={...fields,reconciliation:{number:reconciliation.number,date:reconciliation.date},payer:profile,payments:payments.map(p=>({number:p.number,date:p.date})),reason,calculationReference:erroneousPayment===true?null:calculationReference,amount:amount(requestedKopecks)};
  if(appendix===8){
   if(!bank||bank.organizationId!==organizationId||bank.verified!==true||!str(bank.name)||!/^\d{20}$/.test(bank.account||'')||!/^\d{20}$/.test(bank.correspondentAccount||''))return bad('BANK_DETAILS_REQUIRED');
   fields.bank={name:bank.name,account:bank.account,correspondentAccount:bank.correspondentAccount};
  }
 }
 return {status:'STAGING_APPLICATION_DRAFT',formId:'PP1990_APP'+appendix,title:names[appendix],organizationId,fields,attachments:attachments.map(a=>({name:a.name,documentId:a.documentId})),source:{edition:'2025-12-30',url:'https://www.consultant.ru/document/cons_doc_LAW_495349/'},officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
}
