import {paymentKopecksFromJournal} from '../core/pp1990-payment-balance.mjs';

// Accessed only by the report backend using its authenticated journal scope.
// User-entered operation fields are used to reconcile, never to verify a bank transfer.
export async function loadWorkingPayments({pool,organizationId,year,operations}){
 const journals=new Map(operations.filter(row=>row.type==='payment'&&!row.archived).map(row=>[row.id,row]));
 if(!journals.size)return [];
 const {rows}=await pool.query(
  `select form_id, source_ids, input->'confirmedPayments' as payments
     from mirlex2_pp1990_750_accounting
    where organization_id=$1 and report_year=$2
      and form_id in ('PP1990_APP1','PP1990_APP3')
      and source_ids && $3::text[]
      and jsonb_typeof(input->'confirmedPayments')='array'`,
  [organizationId,year,[...journals.keys()]]);
 const result=[];
 for(const snapshot of rows)for(const payment of snapshot.payments){
  const operation=journals.get(payment?.operationId);
  if(!operation||payment.reference!==operation.reference||
     payment.kopecks!==paymentKopecksFromJournal(operation.quantity)?.toString()||
     payment.paymentDate!==operation.date||!snapshot.source_ids.includes(operation.id)||
     typeof payment.documentId!=='string'||payment.documentId===operation.id||
     !snapshot.source_ids.includes(payment.documentId)||
     typeof payment.formId!=='string'||!payment.formId.startsWith(snapshot.form_id==='PP1990_APP1'?'APP1_':'APP3_'))continue;
  result.push(payment);
 }
 return result;
}
