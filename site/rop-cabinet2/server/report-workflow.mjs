// Block 3.11: prepare from trusted accounting records and atomically append
// immutable draft history through the existing protected transaction contract.
import {prepareProtectedReport} from '../core/protected-report-preparation.mjs';
import {persistDraftInTransaction} from '../core/draft-transaction.mjs';
import {exportPreparedReport} from '../core/prepared-report-export.mjs';
import {compareReportRevisions} from '../core/report-revision-diff.mjs';
const id=s=>typeof s==='string'&&/^[A-Za-z0-9._:-]{1,160}$/.test(s);
const deny=reason=>({status:'BLOCKED',reason,officialReportAllowed:false,canFileWithAuthority:false});
export async function savePreparedReport({session,request,authorize,loadReportContext,database,journalSources}={}){
 if(!id(request?.reportId))return deny('REPORT_ID_REQUIRED');
 const base=await prepareProtectedReport({session,request,authorize,loadReportContext});
 if(base.status!=='STAGING_PREPARED_REPORT')return base;
 const prepared=journalSources?{...base,journalSources}:base;
 return persistPreparedReport({session,request,prepared,database});
}

export async function saveReleaseMassReport({session,request,draft,authorize,database,journalSources}){
 const {organizationId,year,reportId,sourceIds}=request;
 if(!id(reportId)||!Array.isArray(sourceIds)||!sourceIds.length||!sourceIds.every(id)||
    draft?.status!=='STAGING_REPORT_DRAFT'||draft.formId!=='PP741_APP2'||draft.organizationId!==organizationId||
    draft.year!==year||draft.canFileWithAuthority!==false||draft.officialReportAllowed!==false)
  return deny('REPORT_RESULT_SCOPE');
 const scope={organizationId,year,reportId,subjectId:session.subjectId,permission:'rop:draft:read'};
 if(await authorize(scope)!==true)return deny('FORBIDDEN');
 const prepared={status:'STAGING_PREPARED_REPORT',organizationId,year,formId:draft.formId,sourceIds:[...sourceIds].sort(),
  draft,journalSources,officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
 return persistPreparedReport({session,request,prepared,database});
}

// Save only a server-built partial draft; never accept values from the client.
export async function savePartialReport({session,request,prepared,database,authorize,journalSources}){
 if(prepared?.status!=='STAGING_PREPARED_REPORT'||prepared.draft?.partial!==true||
    prepared.formId!==request.formId||prepared.organizationId!==request.organizationId||prepared.year!==request.year||
    !Array.isArray(prepared.sourceIds)||!prepared.sourceIds.length||!id(request.reportId)||
    await authorize({organizationId:request.organizationId,year:request.year,subjectId:session.subjectId,permission:'rop:draft:read'})!==true)return deny('PARTIAL_REPORT_SOURCE_REQUIRED');
 return persistPreparedReport({session,request,prepared:{...prepared,journalSources},database});
}

async function persistPreparedReport({session,request,prepared,database}){
 try{
  const revision=await persistDraftInTransaction({session,organizationId:prepared.organizationId,year:prepared.year,reportId:request.reportId,body:prepared,sourceIds:prepared.sourceIds,database});
  return {status:'STAGING_SAVED_REPORT',prepared,revision,officialReportAllowed:false,canFileWithAuthority:false};
 }catch(e){return deny(['FORBIDDEN','REVISION_CONFLICT','SOURCE_OWNERSHIP_UNVERIFIED'].includes(e?.message)?e.message:'DRAFT_PERSISTENCE_FAILED');}
}
export async function exportSavedReport({session,request,authorize,readSavedRevision}={}){
 if(session?.authenticated!==true||!id(session.subjectId)||!id(request?.organizationId)||!id(request.reportId)||!Number.isInteger(request.year)||!Number.isSafeInteger(request.version)||request.version<1||typeof authorize!=='function'||typeof readSavedRevision!=='function')return deny('EXPORT_REQUEST_REQUIRED');
 const scope=Object.freeze({subjectId:session.subjectId,organizationId:request.organizationId,year:request.year,reportId:request.reportId,version:request.version,permission:'rop:draft:read'});
 try{
  if(await authorize(scope)!==true)return deny('FORBIDDEN');
  const saved=await readSavedRevision(scope);
  if(!saved||saved.revision?.reportId!==scope.reportId||saved.revision?.version!==scope.version||saved.prepared?.organizationId!==scope.organizationId||saved.prepared?.year!==scope.year)return deny('SAVED_REVISION_SCOPE');
  if(await authorize(scope)!==true)return deny('FORBIDDEN');
  return exportPreparedReport({...saved,format:request.format});
 }catch{return deny('DRAFT_READ_FAILED');}
}

export async function compareSavedReportVersions({session,request,authorize,readSavedRevision}={}){
 if(session?.authenticated!==true||!id(session.subjectId)||!id(request?.organizationId)||!id(request.reportId)||!Number.isInteger(request.year)||!Number.isSafeInteger(request.fromVersion)||!Number.isSafeInteger(request.toVersion)||request.fromVersion<1||request.toVersion<=request.fromVersion||typeof authorize!=='function'||typeof readSavedRevision!=='function')return deny('COMPARE_REQUEST_REQUIRED');
 const base=Object.freeze({subjectId:session.subjectId,organizationId:request.organizationId,year:request.year,reportId:request.reportId,permission:'rop:draft:read'});
 try{
  const a={...base,version:request.fromVersion},b={...base,version:request.toVersion};
  if(await authorize(a)!==true||await authorize(b)!==true)return deny('FORBIDDEN');
  const before=await readSavedRevision(a),after=await readSavedRevision(b);
  if(!before||!after)return deny('SAVED_REVISIONS_REQUIRED');
  if(await authorize(a)!==true||await authorize(b)!==true)return deny('FORBIDDEN');
  return compareReportRevisions({before,after});
 }catch{return deny('DRAFT_READ_FAILED');}
}

export async function saveExportDraft({session,request,result,authorize,database,journalSources}={}){
 const {organizationId,year,reportId,formId,sourceIds}=request??{};
 const form=result?.forms?.find(f=>f.formId===formId);
 if(session?.authenticated!==true||!id(session.subjectId)||!id(organizationId)||reportId!==formId||
    !/^PP1486_APP[123]$/.test(formId)||!Array.isArray(sourceIds)||!sourceIds.length||!sourceIds.every(id)||
    result?.status!=='STAGING_UNCONFIRMED_EXPORT_DRAFTS'||result.organizationId!==organizationId||result.year!==year||
    result.publicationAllowed!==false||result.officialReportAllowed!==false||result.canFileWithAuthority!==false||!form||
    !Array.isArray(form.table?.rows)||form.table.rows.length!==sourceIds.length||
    new Set(sourceIds).size!==sourceIds.length||form.table.rows.some(row=>!sourceIds.includes(row.id)))
  return deny('REPORT_RESULT_SCOPE');
 if(await authorize({organizationId,year,reportId,subjectId:session.subjectId,permission:'rop:draft:read'})!==true)return deny('FORBIDDEN');
 const draft={formId,year,forms:[form],officialReportAllowed:false,canFileWithAuthority:false};
 const prepared={status:'STAGING_PREPARED_REPORT',organizationId,year,formId,sourceIds:[...sourceIds].sort(),draft,journalSources,
  officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
 return persistPreparedReport({session,request,prepared,database});
}

export async function saveDeclaredMaterialBalance({session,request,result,authorize,database,journalSources}={}){
 const {organizationId,year,reportId,formId,sourceIds}=request??{};
 const rows=result?.tables?.[0]?.rows;
 if(session?.authenticated!==true||!id(session.subjectId)||!id(organizationId)||reportId!==formId||
    !/^PP1991_(ROP|SHARE)_APP1$/.test(formId)||!Array.isArray(sourceIds)||!sourceIds.length||!sourceIds.every(id)||
    new Set(sourceIds).size!==sourceIds.length||result?.status!=='STAGING_DECLARED_MATERIAL_BALANCE'||
    result.organizationId!==organizationId||result.year!==year||result.formId!==formId||result.publicationAllowed!==false||
    result.officialReportAllowed!==false||result.canFileWithAuthority!==false||result.requiresTechnicalConfirmation!==true||
    !Array.isArray(rows)||!rows.length||rows.some(row=>!sourceIds.includes(row.id)))
  return deny('REPORT_RESULT_SCOPE');
 if(await authorize({organizationId,year,reportId,subjectId:session.subjectId,permission:'rop:draft:read'})!==true)return deny('FORBIDDEN');
 const prepared={status:'STAGING_PREPARED_REPORT',organizationId,year,formId,sourceIds:[...sourceIds].sort(),
  draft:result,journalSources,officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
 return persistPreparedReport({session,request,prepared,database});
}

export async function saveDeclaredTechnicalDossier({session,request,result,authorize,database}={}){
 const {organizationId,year,formId,reportId}=request??{};
 if(session?.authenticated!==true||!id(session.subjectId)||!id(organizationId)||reportId!==formId||
    !/^PP1991_(ROP|SHARE)_TECHNICAL$/.test(formId)||result?.status!=='STAGING_DECLARED_TECHNICAL_DRAFT'||
    result.organizationId!==organizationId||result.year!==year||result.formId!==formId||
    result.publicationAllowed!==false||result.officialReportAllowed!==false||result.canFileWithAuthority!==false||
    result.requiresTechnicalConfirmation!==true||!Array.isArray(result.attachments))
  return deny('REPORT_RESULT_SCOPE');
 if(await authorize({organizationId,year,reportId,subjectId:session.subjectId,permission:'rop:draft:read'})!==true)return deny('FORBIDDEN');
 const sourceIds=[...new Set(result.attachments.map(a=>a.documentId))].sort();
 if(!sourceIds.every(id))return deny('REPORT_RESULT_SCOPE');
 const prepared={status:'STAGING_PREPARED_REPORT',organizationId,year,formId,sourceIds,draft:result,
  officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
 return persistPreparedReport({session,request,prepared,database});
}


export async function saveDeclaredProductionStatement({session,request,result,authorize,database,journalSources}={}){
 const {organizationId,year,reportId,formId,sourceIds}=request??{};
 if(session?.authenticated!==true||!id(session.subjectId)||!id(organizationId)||reportId!==formId||
    !/^PP1991_(ROP|SHARE)_PRODUCTION$/.test(formId)||!Array.isArray(sourceIds)||!sourceIds.length||
    !sourceIds.every(id)||new Set(sourceIds).size!==sourceIds.length||
    result?.status!=='STAGING_DECLARED_PRODUCTION_DRAFT'||result.organizationId!==organizationId||
    result.year!==year||result.formId!==formId||result.publicationAllowed!==false||
    result.officialReportAllowed!==false||result.canFileWithAuthority!==false||
    result.requiresTechnicalConfirmation!==true||!Array.isArray(result.tables?.[0]?.rows)||
    !result.tables[0].rows.length||result.tables[0].rows.some(row=>!sourceIds.includes(row.id)))
   return deny('REPORT_RESULT_SCOPE');
 if(await authorize({organizationId,year,reportId,subjectId:session.subjectId,permission:'rop:draft:read'})!==true)return deny('FORBIDDEN');
 const prepared={status:'STAGING_PREPARED_REPORT',organizationId,year,formId,sourceIds:[...sourceIds].sort(),
  draft:result,journalSources,officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
 return persistPreparedReport({session,request,prepared,database});
}
