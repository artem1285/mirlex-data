import {previewAct762Intake} from '../core/act762-intake.mjs';
import {snapshotDigest} from '../core/draft-revisions.mjs';
import {readActOriginal,storeActOriginal} from './act-original-storage.mjs';
import {savePreparedReport} from './report-workflow.mjs';

const deny=reason=>({status:'BLOCKED',reason,officialReportAllowed:false,canFileWithAuthority:false});
const parseOriginal=async ({pool,session,request,authorizeDocument})=>{
 if(request.original==null)return null;
 const version=request.original.version;
 const numericVersion=typeof version==='string'&&/^[1-9]\d{0,8}$/.test(version)?Number(version):version;
 const result=await readActOriginal({pool,session,request:{...request,documentId:request.original.documentId,
  version:numericVersion},authorize:authorizeDocument});
 if(result.status!=='STAGING_ORIGINAL_READ')throw Error(result.reason);
 return result.original;
};

export async function previewStoredAct762({pool,session,request,bytes,tableBytes,authorize,authorizeDocument}={}){
 if(session?.authenticated!==true||typeof authorize!=='function'||!request||
    await authorize({subjectId:session.subjectId,organizationId:request.organizationId,year:request.year,permission:'rop:draft:read'})!==true)
  return deny('FORBIDDEN');
 let original,tableText=request.tableText;
 try{
  if(tableBytes!==undefined){
   if(tableText!==undefined||!Buffer.isBuffer(tableBytes)||!tableBytes.length||tableBytes.length>1024*1024)
    return deny('ACT_IMPORT_SIZE');
   try{tableText=new TextDecoder('utf-8',{fatal:true}).decode(tableBytes);}
   catch{return deny('ACT_IMPORT_ENCODING');}
  }
  if(bytes!==undefined){
   if(request.original!=null)return deny('ACT_ORIGINAL_CONFLICT');
   const stored=await storeActOriginal({pool,session,request,bytes,authorize:authorizeDocument});
   if(stored.status!=='STAGING_ORIGINAL_STORED')return stored;
   original=stored.original;
  }else original=await parseOriginal({pool,session,request,authorizeDocument});
 }catch(error){return deny(error.message);}
 const preview=previewAct762Intake({organizationId:request.organizationId,year:request.year,act:request.act,
  tableText,original});
 return {...preview,original};
}

export async function saveConfirmedAct762({pool,session,request,authorize,authorizeDocument,loadActEvidence,database}={}){
 if(!request||typeof loadActEvidence!=='function'||!Array.isArray(request.sourceIds))return deny('ACT_EVIDENCE_LOADER_REQUIRED');
 const preview=await previewStoredAct762({pool,session,request,authorize,authorizeDocument});
 if(preview.status!=='STAGING_ACT_PREVIEW')return preview;
 if(request.confirmationDigest!==preview.confirmationDigest)return deny('ACT_CONFIRMATION_REQUIRED');
 const {act,original}=preview;
 const reportId='act762-'+snapshotDigest({
  executorInn:act.executorInn.trim(),actDate:act.actDate,actNumber:act.actNumber.trim()
 });
 const sourceIds=original?[...new Set([...request.sourceIds,original.documentId])]:request.sourceIds;
 return savePreparedReport({
  session,request:{organizationId:request.organizationId,year:request.year,formId:'ACT762',reportId,sourceIds},
  authorize,database,
  loadReportContext:async scope=>{
   const trusted=await loadActEvidence(scope,structuredClone(act));
   if(!trusted)return null;
   return {...trusted,input:{
    ...trusted.input,act,original:original?{...original,extractionReviewed:true}:null,
    manualEntry:original===null,intakeVerified:true
   }};
  }
 });
}
