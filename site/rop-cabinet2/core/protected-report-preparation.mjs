import {feeReportEdition,annualImportReportEdition} from './pp1990-edition.mjs';
// Block 3.8–3.9. One protected entrypoint for all report draft builders.
// No values, verification flags or calculated amounts are accepted from the browser.
import {pp741AccountingInput} from './pp741-accounting.mjs';
import {build868Draft} from './pp868-report.mjs';
import {build741Draft} from './pp741-report.mjs';
import {pp742AccountingInput} from './pp742-accounting.mjs';
import {route742} from './pp742-rules.mjs';
import {build742Draft} from './pp742-report.mjs';
import {build742DraftFromImportSources} from './pp742-import-sources.mjs';
import {build1990App1Draft,build1990App2Draft,build1990App3Draft} from './pp1990-report.mjs';
import {build1990Application} from './pp1990-applications.mjs';
import {build750Draft} from './pp750-report.mjs';
import {build1486Drafts} from './pp1486-report.mjs';
import {build1991ProductionDraft,build1991TechnicalDraft} from './pp1991-report.mjs';
import {buildAct762Review} from './act762-report.mjs';
const definitions={
 PP868_APP4:[build868Draft,{appendix:4}],PP868_APP5:[build868Draft,{appendix:5}],
 PP741_APP1:[build741Draft,{appendix:1}],PP741_APP2:[build741Draft,{appendix:2}],
 PP742_APP1:[build742Draft,{appendix:1}],PP742_APP2:[build742DraftFromImportSources,{appendix:2}],
 PP1990_APP1:[build1990App1Draft,{}],PP1990_APP2:[build1990App2Draft,{}],PP1990_APP3:[build1990App3Draft,{}],
 PP1990_APP4:[build1990Application,{appendix:4}],PP1990_APP6:[build1990Application,{appendix:6}],PP1990_APP8:[build1990Application,{appendix:8}],
 PP750_APP2:[build750Draft,{appendix:2}],PP750_APP3:[build750Draft,{appendix:3}],
 PP1486:[build1486Drafts,{}],
 PP1991_ROP_APP1:[build1991ProductionDraft,{procedure:'ROP'}],PP1991_SHARE_APP1:[build1991ProductionDraft,{procedure:'SHARE'}],
 PP1991_ROP_TECHNICAL:[build1991TechnicalDraft,{procedure:'ROP'}],PP1991_SHARE_TECHNICAL:[build1991TechnicalDraft,{procedure:'SHARE'}],
 ACT762:[buildAct762Review,{}]
};
export const REPORT_TYPES=Object.freeze(Object.keys(definitions));
const id=s=>typeof s==='string'&&/^[A-Za-z0-9._:-]{1,160}$/.test(s);
const deny=reason=>({status:'BLOCKED',reason,officialReportAllowed:false,canFileWithAuthority:false});
function normalize(v){
 if(v===null||typeof v==='string'||typeof v==='boolean')return v;
 if(typeof v==='number'){if(!Number.isFinite(v))throw Error('INVALID_NUMBER');return Number.isSafeInteger(v)&&!Object.is(v,-0)?v:String(v);}
 if(Array.isArray(v))return v.map(normalize);
 if(v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype){
  const entries=Object.entries(v).filter(([,x])=>x!==undefined);
  if(entries.some(([k])=>['__proto__','constructor','prototype'].includes(k)))throw Error('INVALID_KEY');
  return Object.fromEntries(entries.map(([k,x])=>[k,normalize(x)]));
 }throw Error('INVALID_VALUE');
}
export async function prepareProtectedReport({session,request,authorize,loadReportContext}={}){
 if(session?.authenticated!==true||!id(session.subjectId)||!id(request?.organizationId)||!Number.isInteger(request.year)||request.year<2024||request.year>2030||!Object.hasOwn(definitions,request.formId)||!Array.isArray(request.sourceIds)||!request.sourceIds.length||request.sourceIds.length>10000||request.sourceIds.some(x=>!id(x))||new Set(request.sourceIds).size!==request.sourceIds.length||typeof authorize!=='function'||typeof loadReportContext!=='function')return deny('REPORT_REQUEST_REQUIRED');
 const scope=Object.freeze({subjectId:session.subjectId,organizationId:request.organizationId,year:request.year,formId:request.formId,sourceIds:Object.freeze([...request.sourceIds].sort()),permission:'rop:draft:read'});
 try{
  if(await authorize(scope)!==true)return deny('FORBIDDEN');
  const trusted=await loadReportContext(scope);
  if(!trusted||trusted.authenticated!==true||trusted.subjectId!==scope.subjectId||trusted.organizationId!==scope.organizationId||trusted.year!==scope.year||trusted.formId!==scope.formId||trusted.serverEvidenceVerified!==true||!Array.isArray(trusted.sourceIds)||JSON.stringify([...trusted.sourceIds].sort())!==JSON.stringify(scope.sourceIds)||!trusted.input||typeof trusted.input!=='object')return deny('SOURCE_CONTEXT_UNVERIFIED');
  if(await authorize(scope)!==true)return deny('FORBIDDEN');
  let applicableEdition=null;
  if(scope.formId.startsWith('PP1990_')){
   const submissionDate=trusted.input.submissionDate??trusted.input.applicationDate;
   applicableEdition=scope.formId==='PP1990_APP3'?annualImportReportEdition({year:scope.year,submissionDate}):feeReportEdition(submissionDate);
   if(!applicableEdition)return deny('PP1990_APPLICABLE_EDITION_REQUIRED');
  }
  const [builder,params]=definitions[scope.formId];
  let input=trusted.input;
  if(scope.formId.startsWith('PP741_') && Object.hasOwn(input,'accounting')){
   try{input=pp741AccountingInput(scope,input);}
   catch(error){return deny(error.message.startsWith('PP741_')?error.message:'PP741_ACCOUNTING_INVALID');}
  }
  if(scope.formId.startsWith('PP742_')&&Object.hasOwn(input,'recyclingAccounting')){
   try{input=pp742AccountingInput(scope,input);}
   catch(error){return deny(error.message.startsWith('PP742_')?error.message:'PP742_ACCOUNTING_INVALID');}
  }
  if(scope.formId==='PP742_APP2'){
   if(scope.year<2028)return deny('APPENDIX2_SUSPENDED_UNTIL_2028');
   if(!Array.isArray(input.importSourceLines)||!input.importSourceLines.length)return deny('IMPORT_SOURCE_LINES_REQUIRED');
   const allowedDocuments=new Set(scope.sourceIds);
   if(input.importSourceLines.some(line=>!allowedDocuments.has(line?.documentId)))return deny('IMPORT_SOURCE_SCOPE');
   for(const line of input.importSourceLines){
    const route=route742({origin:'import_non_eaeu',eventDate:line.eventDate,reportingYear:scope.year,
     experimentStatus:line.experimentStatus});
    if(route.form!=='PP742_APPENDIX_2')return deny(route.status==='BLOCKED'?route.reason:'IMPORT_ROUTE_CONFLICT');
   }
   if(Array.isArray(input.attachments)&&input.attachments.some(attachment=>!allowedDocuments.has(attachment?.documentId)))
    return deny('IMPORT_ATTACHMENT_SCOPE');
  }
  const draft=builder({...input,...params,organizationId:scope.organizationId,year:scope.year,serverEvidenceVerified:true,
   ...(scope.formId==='ACT762'?{sourceIds:scope.sourceIds}:{})},
   input.importSourceLines);
  if(draft?.status==='BLOCKED')return {
   ...deny(draft.reason),
   ...(scope.formId==='ACT762'&&draft.issues?.length?{issues:draft.issues}:{})
  };
  if(!['STAGING_REPORT_DRAFT','STAGING_APPLICATION_DRAFT','STAGING_EXPORT_DRAFTS','STAGING_ACT_REVIEW_PASS'].includes(draft?.status)||draft.organizationId!==scope.organizationId||draft.year!==undefined&&draft.year!==scope.year||draft.formId!==undefined&&draft.formId!==scope.formId)return deny('REPORT_RESULT_SCOPE');
  return {status:'STAGING_PREPARED_REPORT',organizationId:scope.organizationId,year:scope.year,formId:scope.formId,sourceIds:[...scope.sourceIds],draft:normalize({...draft,...(applicableEdition?{applicableEdition}: {})}),officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
 }catch{return deny('REPORT_PREPARATION_FAILED');}
}
