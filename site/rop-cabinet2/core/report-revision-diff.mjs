// Read-only difference between two authenticated saved report draft revisions.
const id=s=>typeof s==='string'&&/^[A-Za-z0-9._:-]{1,160}$/.test(s);
const blocked=reason=>({status:'BLOCKED',reason,officialReportAllowed:false,canFileWithAuthority:false});
function index(prepared){
 const draft=prepared.draft;
 if(!draft||draft.formId!==prepared.formId)throw Error('INVALID_DRAFT');
 const tables=draft.tables||draft.forms?.map(f=>f.table)||draft.sites;
 if(!Array.isArray(tables)||!tables.length)throw Error('UNSUPPORTED_LAYOUT');
 const out=new Map();
 tables.forEach((t,i)=>{
  if(!Array.isArray(t.columns)||!Array.isArray(t.rows))throw Error('INVALID_TABLE');
  const tableId=String(t.id??draft.forms?.[i]?.formId??('table-'+i));
  if(!id(tableId))throw Error('INVALID_TABLE_ID');
  t.rows.forEach(r=>{
   if(!id(r?.id)||!Array.isArray(r.cells)||r.cells.length!==t.columns.length)throw Error('INVALID_ROW');
   const key=tableId+'|'+r.id;
   if(out.has(key))throw Error('DUPLICATE_ROW');
   const cells={};
   t.columns.forEach((c,j)=>{
    const v=r.cells[j];
    if(!id(c.key)||v?.key!==c.key||v.number!==c.number||Object.hasOwn(cells,c.key))throw Error('INVALID_CELL');
    if(v.value!==null&&typeof v.value!=='string'&&typeof v.value!=='number')throw Error('INVALID_VALUE');
    cells[c.key]=v.value;
   });
   out.set(key,{tableId,rowId:r.id,cells});
  });
 });
 return out;
}
export function compareReportRevisions({before,after}={}){
 if(before?.prepared?.status!=='STAGING_PREPARED_REPORT'||after?.prepared?.status!=='STAGING_PREPARED_REPORT'||before.revision?.persisted!==true||after.revision?.persisted!==true)return blocked('SAVED_REVISIONS_REQUIRED');
 const a=before.revision,b=after.revision,p=before.prepared,q=after.prepared;
 if(!id(a.reportId)||a.reportId!==b.reportId||a.organizationId!==b.organizationId||a.year!==b.year||p.organizationId!==q.organizationId||p.organizationId!==a.organizationId||p.year!==q.year||p.year!==a.year||p.formId!==q.formId||!Number.isSafeInteger(a.version)||!Number.isSafeInteger(b.version)||a.version<1||b.version<=a.version)return blocked('REVISION_SCOPE_OR_ORDER');
 if(!/^[a-f0-9]{64}$/.test(a.digest)||!/^[a-f0-9]{64}$/.test(b.digest))return blocked('REVISION_DIGEST_REQUIRED');
 try{
  const old=index(p),now=index(q),changes=[];
  for(const key of [...new Set([...old.keys(),...now.keys()])].sort()){
   const x=old.get(key),y=now.get(key);
   if(!x||!y){const r=x||y;changes.push({tableId:r.tableId,rowId:r.rowId,kind:x?'removed':'added'});continue;}
   for(const field of [...new Set([...Object.keys(x.cells),...Object.keys(y.cells)])].sort()){
    if(!Object.hasOwn(x.cells,field)||!Object.hasOwn(y.cells,field)||x.cells[field]!==y.cells[field])changes.push({tableId:x.tableId,rowId:x.rowId,kind:'cell',field,before:Object.hasOwn(x.cells,field)?x.cells[field]:null,after:Object.hasOwn(y.cells,field)?y.cells[field]:null});
   }
  }
  return {status:'STAGING_REVISION_DIFF',organizationId:a.organizationId,year:a.year,reportId:a.reportId,formId:p.formId,fromVersion:a.version,toVersion:b.version,fromDigest:a.digest,toDigest:b.digest,changes,officialReportAllowed:false,canFileWithAuthority:false};
 }catch{return blocked('UNSUPPORTED_OR_INVALID_DRAFT_LAYOUT');}
}