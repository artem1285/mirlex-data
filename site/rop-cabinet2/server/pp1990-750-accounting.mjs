import {prepareProtectedReport} from '../core/protected-report-preparation.mjs';
import {print1990Or750Form,supports1990Or750Form} from '../core/pp1990-750-forms.mjs';
import {build750IntentNotice,build750SuretyAgreement} from '../core/pp750-security-documents.mjs';

const securityBuilders={PP750_INTENT_NOTICE:build750IntentNotice,SURETY_299:build750SuretyAgreement};
const id=value=>typeof value==='string'&&/^[A-Za-z0-9._:-]{1,160}$/.test(value);
const blocked=reason=>({status:'BLOCKED',reason});

// The application role reads only verified snapshots exposed by the accounting
// view. Authorize receives the same PostgreSQL transaction as the view query.
export function create1990Or750Accounting({pool,authorize}={}){
 if(typeof pool?.connect!=='function'||typeof authorize!=='function')throw Error('ACCOUNTING_CONNECTION_REQUIRED');
 async function load(scope){
  const c=await pool.connect();
  try{
   await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
   if(await authorize(c,scope)!==true){await c.query('ROLLBACK');return null;}
   const sourceIds=[...scope.sourceIds].sort();
   const query=await c.query(
    'select input from mirlex2_pp1990_750_accounting where organization_id=$1 and report_year=$2 and form_id=$3 and source_ids=$4::text[] and verified is true limit 2',
    [scope.organizationId,scope.year,scope.formId,sourceIds]
   );
   const input=query.rowCount===1?query.rows[0].input:null;
   const verified=input&&typeof input==='object'&&!Array.isArray(input)&&await authorize(c,scope)===true;
   await c.query('COMMIT');
   return verified?{...scope,sourceIds,authenticated:true,serverEvidenceVerified:true,input}:null;
  }catch(error){try{await c.query('ROLLBACK');}catch{}throw error;}finally{c.release();}
 }
 async function prepare({session,request}={}){
  if(session?.authenticated!==true||!id(session.subjectId)||!id(request?.organizationId)||
     !Number.isInteger(request.year)||request.year<2024||request.year>2030||
     !Array.isArray(request.sourceIds)||!request.sourceIds.length||request.sourceIds.length>10000||
     request.sourceIds.some(s=>!id(s))||new Set(request.sourceIds).size!==request.sourceIds.length)
   return blocked('ACCOUNTING_SCOPE_REQUIRED');
  const scope={subjectId:session.subjectId,organizationId:request.organizationId,year:request.year,
   formId:request.formId,sourceIds:[...request.sourceIds].sort(),permission:'rop:draft:read'};
  if(!supports1990Or750Form(scope.formId)&&!Object.hasOwn(securityBuilders,scope.formId))
   return blocked('ACCOUNTING_FORM_REQUIRED');
  try{
   const trusted=await load(scope);
   if(!trusted)return blocked('ACCOUNTING_DATA_UNAVAILABLE');
   if(Object.hasOwn(securityBuilders,scope.formId)){
    if(trusted.input.shipment?.releaseDate?.slice(0,4)!==String(scope.year))return blocked('ACCOUNTING_SHIPMENT_YEAR');
    return securityBuilders[scope.formId]({...trusted.input,organizationId:scope.organizationId,serverEvidenceVerified:true});
   }
   // The existing protected preparer validates the loaded snapshot and runs
   // the registered calculation builders. Request fields are identifiers only.
   const prepared=await prepareProtectedReport({session,request,authorize:()=>true,
    loadReportContext:()=>trusted});
   if(prepared.status==='BLOCKED')return prepared;
   return print1990Or750Form(prepared);
  }catch{return blocked('ACCOUNTING_DOCUMENT_FAILED');}
 }
 return {prepare};
}
