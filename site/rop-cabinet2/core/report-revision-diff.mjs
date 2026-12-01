// Read-only difference between two authenticated saved report draft revisions.
const id=s=>typeof s==='string'&&/^[A-Za-z0-9._:-]{1,160}$/.test(s);
const blocked=reason=>({status:'BLOCKED',reason,officialReportAllowed:false,canFileWithAuthority:false});
function index(prepared){
 const draft=prepared.draft;
 if(!draft||draft.formId!==prepared.formId)throw Error('INVALID_DRAFT');
 const tables=draft.tables||draft.forms?.map(f=>f.table)||draft.sites;
 if(!Array.isArray(tables)||!tables.length)throw Error('UNSUPPORTED_LAYOUT');
 const out=new Map(),tableIds=new Set(),schemas=new Map(),tableMetadata=new Map(),rowMetadata=new Map();
 tables.forEach((t,i)=>{
  if(!Array.isArray(t.columns)||!Array.isArray(t.rows))throw Error('INVALID_TABLE');
  const tableId=String(t.id??draft.forms?.[i]?.formId??('table-'+i));
  if(!id(tableId)||tableIds.has(tableId))throw Error('DUPLICATE_OR_INVALID_TABLE_ID');
  tableIds.add(tableId);
  const columnKeys=new Set(),columnNumbers=new Set();
  for(const c of t.columns){if(!id(c?.key)||!Number.isSafeInteger(c.number)||c.number<1||columnKeys.has(c.key)||columnNumbers.has(c.number))throw Error('INVALID_COLUMN_SCHEMA');columnKeys.add(c.key);columnNumbers.add(c.number);}
  schemas.set(tableId,[...t.columns].map(c=>({key:c.key,number:c.number})));
  // Totals, statutory captions and footnotes are part of the saved report, not row cells.
  // Compare them without returning potentially sensitive free-text metadata.
  const {columns,rows,...metadata}=t;
  tableMetadata.set(tableId,{metadata,columnDetails:columns.map(c=>({key:c.key,number:c.number,label:c.label??null,note:c.note??null,footnote:c.footnote??null}))});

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
   const {cells:ignoredCells,...metadata}=r;
   rowMetadata.set(key,metadata);
   out.set(key,{tableId,rowId:r.id,cells});
  });
 });
 return {rows:out,schemas,tableMetadata,rowMetadata};
}
export function compareReportRevisions({before,after}={}){
 if(before?.prepared?.status!=='STAGING_PREPARED_REPORT'||after?.prepared?.status!=='STAGING_PREPARED_REPORT'||before.revision?.persisted!==true||after.revision?.persisted!==true)return blocked('SAVED_REVISIONS_REQUIRED');
 const a=before.revision,b=after.revision,p=before.prepared,q=after.prepared;
 if(!id(a.reportId)||a.reportId!==b.reportId||a.organizationId!==b.organizationId||a.year!==b.year||p.organizationId!==q.organizationId||p.organizationId!==a.organizationId||p.year!==q.year||p.year!==a.year||p.formId!==q.formId||!Number.isSafeInteger(a.version)||!Number.isSafeInteger(b.version)||a.version<1||b.version<=a.version)return blocked('REVISION_SCOPE_OR_ORDER');
 if(!/^[a-f0-9]{64}$/.test(a.digest)||!/^[a-f0-9]{64}$/.test(b.digest))return blocked('REVISION_DIGEST_REQUIRED');
 try{
  const old=index(p),now=index(q),changes=[];
  // A correction can change section I or the evidence list without changing a table cell.
  // Report only the changed area: do not copy personal details into diff/audit logs.
  for(const field of ['organization','attachments','releaseDate','source']){
   if(JSON.stringify(p.draft[field]??null)!==JSON.stringify(q.draft[field]??null))
    changes.push({kind:'documentMetadata',field});
  }
  // Appendix-specific form headers and site metadata can change without altering table cells.
  // Emit only area markers: never expose contact, address or signature data in audit output.
  for(const field of ['forms','sites']){
   const left=p.draft[field],right=q.draft[field];
   const redact=x=>Array.isArray(x)?x.map(item=>{
    if(!item||typeof item!=='object')return item;
    const {table,columns,rows,...metadata}=item;
    return metadata;
   }):x??null;
   if(JSON.stringify(redact(left))!==JSON.stringify(redact(right)))
    changes.push({kind:'documentMetadata',field});
  }
  for(const tableId of [...new Set([...old.schemas.keys(),...now.schemas.keys()])].sort()){
   const x=old.schemas.get(tableId),y=now.schemas.get(tableId);
   if(JSON.stringify(x)!==JSON.stringify(y))changes.push({tableId,kind:'tableSchema',before:x??null,after:y??null});
  }
  for(const tableId of [...new Set([...old.tableMetadata.keys(),...now.tableMetadata.keys()])].sort()){
   if(JSON.stringify(old.tableMetadata.get(tableId)??null)!==JSON.stringify(now.tableMetadata.get(tableId)??null))
    changes.push({kind:'tableMetadata',tableId});
  }
  for(const key of [...new Set([...old.rows.keys(),...now.rows.keys()])].sort()){
   const x=old.rows.get(key),y=now.rows.get(key);
   if(!x||!y){const r=x||y;changes.push({tableId:r.tableId,rowId:r.rowId,kind:x?'removed':'added'});continue;}
   if(JSON.stringify(old.rowMetadata.get(key))!==JSON.stringify(now.rowMetadata.get(key)))changes.push({tableId:x.tableId,rowId:x.rowId,kind:'rowMetadata'});
   for(const field of [...new Set([...Object.keys(x.cells),...Object.keys(y.cells)])].sort()){
    if(!Object.hasOwn(x.cells,field)||!Object.hasOwn(y.cells,field)||x.cells[field]!==y.cells[field])changes.push({tableId:x.tableId,rowId:x.rowId,kind:'cell',field,before:Object.hasOwn(x.cells,field)?x.cells[field]:null,after:Object.hasOwn(y.cells,field)?y.cells[field]:null});
   }
  }
  return {status:'STAGING_REVISION_DIFF',organizationId:a.organizationId,year:a.year,reportId:a.reportId,formId:p.formId,fromVersion:a.version,toVersion:b.version,fromDigest:a.digest,toDigest:b.digest,changes,officialReportAllowed:false,canFileWithAuthority:false};
 }catch{return blocked('UNSUPPORTED_OR_INVALID_DRAFT_LAYOUT');}
}