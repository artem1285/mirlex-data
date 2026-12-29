// Test-only original act storage. No extraction/signature/antivirus claim.
// Uploaded bytes are untrusted; never execute or render them server-side.
import {createHash,randomUUID} from 'node:crypto';
import {appendDocumentMetadata,documentHead,registryDuplicate} from './document-registry.mjs';
const id=s=>typeof s==='string'&&/^[A-Za-z0-9._:-]{1,160}$/.test(s);
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
const max=20*1024*1024;
const hash=b=>createHash('sha256').update(b).digest('hex');
const types={
 'application/pdf':{ext:['pdf'],magic:b=>b.subarray(0,5).toString()==='%PDF-'},
 'application/msword':{ext:['doc'],magic:b=>b.subarray(0,8).toString('hex')==='d0cf11e0a1b11ae1'},
 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':{ext:['docx'],magic:b=>b.subarray(0,4).toString('hex')==='504b0304'},
 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':{ext:['xlsx'],magic:b=>b.subarray(0,4).toString('hex')==='504b0304'},
 'image/png':{ext:['png'],magic:b=>b.subarray(0,8).toString('hex')==='89504e470d0a1a0a'},
 'image/jpeg':{ext:['jpg','jpeg'],magic:b=>b.subarray(0,3).toString('hex')==='ffd8ff'}
};
const deny=reason=>({status:'BLOCKED',reason,officialReportAllowed:false,canFileWithAuthority:false});
function scope(session,request,permission){
 if(session?.authenticated!==true||!id(session.subjectId)||!id(request?.organizationId)||!Number.isInteger(request.year)||request.year<2024||request.year>2030)return null;
 return Object.freeze({subjectId:session.subjectId,organizationId:request.organizationId,year:request.year,permission});
}
async function tx(pool,fn){
 const c=await pool.connect();
 try{await c.query('BEGIN');if((await c.query('select current_database() as name')).rows[0].name!=='mirlex_cabinet2_test')throw Error('TEST_DATABASE_REQUIRED');const value=await fn(c);await c.query('COMMIT');return value;}
 catch(e){try{await c.query('ROLLBACK');}catch{}throw e;}finally{c.release();}
}
function metadata(r){return {organizationId:r.organization_id,year:r.report_year,documentId:r.document_id,version:String(r.version),fileName:r.file_name,mimeType:r.mime_type,sha256:r.sha256,storageVerified:true,extractionReviewed:false,signatureVerified:false};}
export async function storeActOriginal({pool,session,request,bytes,authorize}={}){
 const s=scope(session,request,'rop:document:write');
 if(!s||typeof authorize!=='function'||typeof pool?.connect!=='function'||!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>max)return deny('UPLOAD_CONTEXT_REQUIRED');
 const fileName=request.fileName,mime=request.mimeType,rule=typeof mime==='string'&&Object.hasOwn(types,mime)?types[mime]:null;
 if(typeof fileName!=='string'||fileName.length<1||fileName.length>255||/[\\/\x00-\x1f\x7f]/.test(fileName)||!rule||!rule.ext.includes(fileName.split('.').at(-1).toLowerCase())||!rule.magic(bytes))return deny('FILE_TYPE_OR_NAME_REJECTED');
 const content=Buffer.from(bytes),digest=hash(content),documentId=request.documentId??randomUUID();
 if(!uuid(documentId)||request.documentId!==undefined&&(!Number.isSafeInteger(request.expectedVersion)||request.expectedVersion<1))return deny('DOCUMENT_VERSION_REQUIRED');
 try{return await tx(pool,async c=>{
  if(await authorize(c,s)!==true)return deny('FORBIDDEN');
  // Registry uploads opt in to content/requisite duplicate checks; other callers retain existing behavior.
  const registry=request.registry;
  if(registry&&request.documentId===undefined){
   await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify([s.organizationId,s.year,'document-registry'])]);
   if(registry.uploadToken){
    const same=await c.query(`select o.organization_id,o.report_year,o.document_id,o.version,o.file_name,o.mime_type,o.sha256,d.snapshot
     from mirlex2_document_registry d join mirlex2_act_original o on (o.organization_id,o.report_year,o.document_id,o.version)=(d.organization_id,d.report_year,d.document_id,d.original_version)
     where d.organization_id=$1 and d.report_year=$2 and d.snapshot->>'uploadToken'=$3 order by d.revision limit 1`,[s.organizationId,s.year,registry.uploadToken]);
    if(same.rowCount){
     if(same.rows[0].sha256!==digest||Object.entries(registry.metadata).some(([key,value])=>same.rows[0].snapshot[key]!==value))return deny('DOCUMENT_VERSION_CONFLICT');
     return {status:'STAGING_ORIGINAL_STORED',original:metadata(same.rows[0]),reused:true,officialReportAllowed:false,canFileWithAuthority:false};
    }
   }
   const duplicates=await registryDuplicate(c,s.organizationId,s.year,digest,registry.metadata);
   if(duplicates.length&&!registry.separateReason)return {...deny('DUPLICATE_DOCUMENT'),existingIds:duplicates};
  }
  if(!registry&&request.reuseIdentical===true&&request.documentId===undefined){
   await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',
    [JSON.stringify([s.organizationId,s.year,fileName,mime,digest])]);
   const same=await c.query(`select organization_id,report_year,document_id,version,file_name,mime_type,sha256
    from mirlex2_act_original where organization_id=$1 and report_year=$2 and file_name=$3 and mime_type=$4 and sha256=$5
    order by version desc,document_id limit 1`,[s.organizationId,s.year,fileName,mime,digest]);
   if(same.rowCount)return {status:'STAGING_ORIGINAL_STORED',original:metadata(same.rows[0]),reused:true,
    officialReportAllowed:false,canFileWithAuthority:false};
  }
  // Transaction lock also covers the first version when no row exists.
  await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify([s.organizationId,s.year,documentId])]);
  const head=await c.query('select coalesce(max(version),0)::int as version from mirlex2_act_original where organization_id=$1 and report_year=$2 and document_id=$3',[s.organizationId,s.year,documentId]);
  const current=head.rows[0].version;
  if(request.documentId===undefined?current!==0:current!==request.expectedVersion)return deny('DOCUMENT_VERSION_CONFLICT');
  const previous=registry&&request.documentId!==undefined?await documentHead(c,s.organizationId,s.year,documentId):null;
  if(registry&&request.documentId!==undefined&&(!previous||previous.snapshot.archived||previous.revision!==registry.expectedRevision))return deny('DOCUMENT_VERSION_CONFLICT');
  if(await authorize(c,s)!==true)return deny('FORBIDDEN');
  const q=await c.query('insert into mirlex2_act_original(organization_id,report_year,document_id,version,file_name,mime_type,sha256,content,created_by) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning organization_id,report_year,document_id,version,file_name,mime_type,sha256',[s.organizationId,s.year,documentId,current+1,fileName,mime,digest,content,s.subjectId]);
  if(registry)await appendDocumentMetadata(c,s.organizationId,s.year,documentId,current+1,(previous?.revision??0)+1,{...previous?.snapshot,...registry.metadata,...(registry.separateReason?{separateReason:registry.separateReason}:{}),...(registry.uploadToken?{uploadToken:registry.uploadToken}:{})});
  return {status:'STAGING_ORIGINAL_STORED',original:metadata(q.rows[0]),officialReportAllowed:false,canFileWithAuthority:false};
 });}catch{return deny('DOCUMENT_STORAGE_FAILED');}
}
export async function readActOriginal({pool,session,request,authorize}={}){
 const s=scope(session,request,'rop:document:read');
 if(!s||typeof authorize!=='function'||typeof pool?.connect!=='function'||!uuid(request.documentId)||!Number.isSafeInteger(request.version)||request.version<1)return deny('DOCUMENT_READ_REQUIRED');
 try{return await tx(pool,async c=>{
  if(await authorize(c,s)!==true)return deny('FORBIDDEN');
  const q=await c.query('select organization_id,report_year,document_id,version,file_name,mime_type,sha256,content from mirlex2_act_original where organization_id=$1 and report_year=$2 and document_id=$3 and version=$4',[s.organizationId,s.year,request.documentId,request.version]);
  if(q.rowCount!==1)return deny('DOCUMENT_NOT_FOUND');
  const r=q.rows[0];if(!Buffer.isBuffer(r.content)||hash(r.content)!==r.sha256)return deny('DOCUMENT_INTEGRITY_FAILED');
  if(await authorize(c,s)!==true)return deny('FORBIDDEN');
  return {status:'STAGING_ORIGINAL_READ',original:metadata(r),bytes:r.content,officialReportAllowed:false,canFileWithAuthority:false};
 });}catch{return deny('DOCUMENT_READ_FAILED');}
}
