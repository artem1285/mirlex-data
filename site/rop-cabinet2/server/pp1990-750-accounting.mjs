import {reportOrganization} from '../core/report-organization.mjs';
import {persistDraftInTransaction} from '../core/draft-transaction.mjs';
import {createHash} from 'node:crypto';
import {calculateBlock2Bundle} from '../core/block2-bundle.mjs';
import {build750Draft} from '../core/pp750-report.mjs';
import {calculateHistoricalImport2024} from '../core/pp1990-historical-calculation.mjs';
import {prepareProtectedReport} from '../core/protected-report-preparation.mjs';
import {print1990Or750Form,supports1990Or750Form} from '../core/pp1990-750-forms.mjs';
import {build750IntentNotice,build750SuretyAgreement} from '../core/pp750-security-documents.mjs';

const securityBuilders={PP750_INTENT_NOTICE:build750IntentNotice,SURETY_299:build750SuretyAgreement};
const id=value=>typeof value==='string'&&/^[A-Za-z0-9._:-]{1,160}$/.test(value);
const blocked=reason=>({status:'BLOCKED',reason});

// The application role reads only verified snapshots exposed by the accounting
// view. Authorize receives the same PostgreSQL transaction as the view query.
export function create1990Or750Accounting({pool,authorize,database,organization}={}){
 if(typeof pool?.connect!=='function'||typeof authorize!=='function')throw Error('ACCOUNTING_CONNECTION_REQUIRED');
 async function load(scope){
  const c=await pool.connect();
  try{
   await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
   if(await authorize(c,scope)!==true){await c.query('ROLLBACK');return null;}
   const sourceIds=[...scope.sourceIds].sort();
   const query=await c.query(
    'select input, input::text as canonical_input, source_versions from mirlex2_pp1990_750_accounting where organization_id=$1 and report_year=$2 and form_id=$3 and source_ids=$4::text[] and verified is true limit 2',
    [scope.organizationId,scope.year,scope.formId,sourceIds]
   );
   const record=query.rowCount===1?query.rows[0]:null;
   const input=record?.input;
   const verified=input&&typeof input==='object'&&!Array.isArray(input)&&await authorize(c,scope)===true;
   await c.query('COMMIT');
   return verified?{...scope,sourceIds,sourceVersions:record.source_versions,accountingDigest:createHash('sha256').update(record.canonical_input).digest('hex'),authenticated:true,serverEvidenceVerified:true,input}:null;
  }catch(error){try{await c.query('ROLLBACK');}catch{}throw error;}finally{c.release();}
 }
 async function generate({session,request}={}){
  if(session?.authenticated!==true||!id(session.subjectId)||!id(request?.organizationId)||!id(request.formId)||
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
   if(organization){
    const current=reportOrganization(organization,scope.organizationId);
    if(!current)return blocked('REPORT_ORGANIZATION_REQUIRED');
    const reviewed=trusted.input.organization;
    if(!reviewed||['id','type','inn','ogrn'].some(key=>reviewed[key]!==current[key]))
     return blocked('REPORT_PROFILE_EVIDENCE_MISMATCH');
    trusted.input={...trusted.input,organization:{...reviewed,...current}};
   }
   let document;
   if(Object.hasOwn(securityBuilders,scope.formId)){
    if(trusted.input.shipment?.releaseDate?.slice(0,4)!==String(scope.year))return blocked('ACCOUNTING_SHIPMENT_YEAR');
    document=securityBuilders[scope.formId]({...trusted.input,organizationId:scope.organizationId,serverEvidenceVerified:true});
    if(document.status==='DOCUMENT_READY'){
     document={...document,canFileWithAuthority:false,
      content:document.content.replace('</style>','</style><p><strong>ЧЕРНОВИК MIRLEX — НЕ ДЛЯ ПОДАЧИ.</strong></p>')};
    }
   }else{
    const input={...trusted.input};
    if(scope.formId==='PP1990_APP3'){
     if(input.calculationInput){
      if(input.calculationInput.organizationId!==scope.organizationId||input.calculationInput.year!==scope.year)
       return blocked('ACCOUNTING_CALCULATION_SCOPE');
      const calculationInput={...input.calculationInput,serverEvidenceVerified:true};
      const calculation=scope.year===2024?
       calculateHistoricalImport2024({calculationInput,rows:input.rows}):
       calculateBlock2Bundle(calculationInput,input.rateData);
      if(calculation.status==='BLOCKED')return calculation;
      input.calculation=calculation;
     }
     if(input.experimentReports){
      const context={organizationId:scope.organizationId,year:scope.year,
       organization:input.organization,serverEvidenceVerified:true};
      const massReport=build750Draft({...input.experimentReports.mass,...context,appendix:2});
      if(massReport.status==='BLOCKED')return massReport;
      input.massReport=massReport;
      if(input.experimentReports.recycling){
       const recyclingReport=build750Draft({...input.experimentReports.recycling,...context,appendix:3,massReport});
       if(recyclingReport.status==='BLOCKED')return recyclingReport;
       input.recyclingReport=recyclingReport;
      }
     }
    }
    const prepared=await prepareProtectedReport({session,request,authorize:()=>true,
     loadReportContext:()=>({...trusted,input})});
    if(prepared.status==='BLOCKED')return prepared;
    document=print1990Or750Form(prepared);
   }
   if(document.status==='BLOCKED')return document;
   return {status:'DOCUMENT_GENERATED',document,scope,sourceVersions:trusted.sourceVersions,
    accountingDigest:trusted.accountingDigest};
  }catch{return blocked('ACCOUNTING_DOCUMENT_FAILED');}
 }
 async function prepare(args){
  const result=await generate(args);
  return result.document??result;
 }
 async function save({session,request}={}){
  if(!id(request?.reportId)||!database)return blocked('REPORT_STORAGE_REQUIRED');
  const generated=await generate({session,request});
  if(generated.status!=='DOCUMENT_GENERATED')return generated;
  const {scope,document,sourceVersions,accountingDigest}=generated;
  if(!sourceVersions||JSON.stringify(Object.keys(sourceVersions).sort())!==JSON.stringify(scope.sourceIds))
   return blocked('SOURCE_VERSIONS_REQUIRED');
  const body={formId:scope.formId,document,sourceVersions,accountingDigest};
  try{
   const revision=await persistDraftInTransaction({session,organizationId:scope.organizationId,year:scope.year,
    reportId:request.reportId,body,sourceIds:scope.sourceIds,database});
   return {status:'DOCUMENT_SAVED',revision};
  }catch(error){return blocked(['FORBIDDEN','REVISION_CONFLICT','SOURCE_OWNERSHIP_UNVERIFIED'].includes(error.message)?
   error.message:'DOCUMENT_STORAGE_FAILED');}
 }
 async function verifiedSourceVersions(scope,versions){
  if(!versions||Array.isArray(versions)||!Object.keys(versions).length)return false;
  const c=await pool.connect();
  try{
   await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
   if(await authorize(c,scope)!==true){await c.query('ROLLBACK');return false;}
   const result=await c.query(
    'select count(*)::int as n from jsonb_each_text($3::jsonb) as listed(id,version) join mirlex2_pp1990_750_source s on s.source_id=listed.id and s.source_version=listed.version where s.organization_id=$1 and s.report_year=$2 and s.verified is true',
    [scope.organizationId,scope.year,versions]);
   const allowed=result.rows[0].n===Object.keys(versions).length&&await authorize(c,scope)===true;
   await c.query('COMMIT');
   return allowed;
  }catch(error){try{await c.query('ROLLBACK');}catch{}throw error;}finally{c.release();}
 }
 async function download({session,request}={}){
  if(session?.authenticated!==true||!id(session.subjectId)||!id(request?.organizationId)||
     !id(request.reportId)||!id(request.formId)||!Number.isInteger(request.year)||
     !Number.isSafeInteger(request.version)||request.version<1||typeof database?.readSavedRevision!=='function')
   return blocked('DOCUMENT_READ_SCOPE');
  const scope={subjectId:session.subjectId,organizationId:request.organizationId,year:request.year,
   reportId:request.reportId,version:request.version,permission:'rop:draft:read'};
  try{
   const saved=await database.readSavedRevision(scope);
   if(saved?.prepared?.formId!==request.formId||saved.revision?.version!==scope.version||
      saved.prepared.document?.status!=='DOCUMENT_READY'||
      await verifiedSourceVersions(scope,saved.prepared.sourceVersions)!==true)return blocked('DOCUMENT_UNAVAILABLE');
   return {mime:'text/html;charset=utf-8',...saved.prepared.document,revision:saved.revision};
  }catch{return blocked('DOCUMENT_UNAVAILABLE');}
 }
 return {prepare,save,download};
}
