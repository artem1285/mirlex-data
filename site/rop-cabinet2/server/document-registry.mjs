// Registry metadata is append-only. Original bytes keep their existing storage and identity.
export const documentKinds=Object.freeze(['','invoice','delivery','contract','recycling','customs','payment','export','technical','production','release','packing','other']);
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const deny=(reason,status=422)=>Object.assign(Error(reason),{status});
const clean=(value,max)=>typeof value==='string'&&value.length<=max&&!/[\p{Cc}\p{Cs}]/u.test(value)?value.trim():null;
export function documentMetadata(input,{partial=false}={}){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['title','kind','number','date'].includes(key)))return null;
 const fields={};
 for(const [key,max] of Object.entries({title:255,kind:30,number:80,date:10})){
  if(partial&&!Object.hasOwn(input,key))continue;
  const value=clean(input[key]??'',max);
  if(value===null)return null;
  if(key==='kind'&&!documentKinds.includes(value))return null;
  if(key==='date'&&value){
   const date=new Date(value);
   if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==value)return null;
  }
  fields[key]=value;
 }
 return fields;
}
const headSql=`select distinct on(document_id) document_id,revision,original_version,snapshot,created_at
 from mirlex2_document_registry where organization_id=$1 and report_year=$2 order by document_id,revision desc`;
export async function listDocumentRegistry(client,organizationId,year){
 const {rows}=await client.query(`with head as (${headSql}), originals as (
  select distinct on(document_id) document_id,version,file_name,mime_type,sha256,octet_length(content) as size,created_at
  from mirlex2_act_original where organization_id=$1 and report_year=$2 order by document_id,version desc
 ) select o.document_id as id,o.version,o.file_name as "fileName",o.mime_type as mime,o.sha256,o.size,o.created_at as "uploadedAt",
  coalesce(h.revision,0) as revision,coalesce(h.snapshot,'{}'::jsonb) as metadata,h.created_at as "changedAt"
  from originals o left join head h using(document_id) order by o.created_at desc,o.document_id`,[organizationId,year]);
 return rows.map(({metadata,...row})=>({...row,title:metadata.title||row.fileName,kind:metadata.kind??'',number:metadata.number??'',date:metadata.date??'',archived:metadata.archived===true,cleared:metadata.archived===true&&metadata.cleared===true}));
}
export async function documentRegistryHistory(client,organizationId,year,id){
 if(!uuid.test(id??''))throw deny('DOCUMENT_NOT_FOUND',404);
 const args=[organizationId,year,id];
 const {rows:originals}=await client.query(`select version,file_name as "fileName",mime_type as mime,sha256,octet_length(content) as size,created_at as "uploadedAt"
  from mirlex2_act_original where organization_id=$1 and report_year=$2 and document_id=$3 order by version desc`,args);
 if(!originals.length)throw deny('DOCUMENT_NOT_FOUND',404);
 const {rows:history}=await client.query(`select revision,original_version as "originalVersion",snapshot,created_at as "changedAt"
  from mirlex2_document_registry where organization_id=$1 and report_year=$2 and document_id=$3 order by revision desc`,args);
 return {originals,history};
}
export async function lockDocument(client,org,year,id){
 await client.query('select pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify([org,year,id])]);
}
export async function appendDocumentMetadata(client,org,year,id,originalVersion,revision,snapshot){
 await client.query(`insert into mirlex2_document_registry(organization_id,report_year,document_id,revision,original_version,snapshot)
 values($1,$2,$3,$4,$5,$6::jsonb)`,[org,year,id,revision,originalVersion,JSON.stringify(snapshot)]);
}
export async function documentHead(client,org,year,id){
 const {rows}=await client.query(`select o.version,coalesce(h.revision,0) as revision,coalesce(h.snapshot,'{}'::jsonb) as snapshot
 from (select version from mirlex2_act_original where organization_id=$1 and report_year=$2 and document_id=$3 order by version desc limit 1) o
 left join lateral(select revision,snapshot from mirlex2_document_registry where organization_id=$1 and report_year=$2 and document_id=$3 order by revision desc limit 1) h on true`,[org,year,id]);
 return rows[0];
}
export async function registryDuplicate(client,org,year,digest,metadata){
 const {rows}=await client.query(`with head as (${headSql})
 select distinct o.document_id as id from mirlex2_act_original o left join head h using(document_id)
 where o.organization_id=$1 and o.report_year=$2 and (o.sha256=$3 or ($4<>'' and $5<>'' and $6<>'' and
 h.snapshot->>'kind'=$4 and h.snapshot->>'number'=$5 and h.snapshot->>'date'=$6)) order by id limit 20`,[org,year,digest,metadata.kind,metadata.number,metadata.date]);
 return rows.map(row=>row.id);
}
export async function changeDocumentRegistry({pool,organizationId,year,edit,authorize,session}){
 if(!['edit','archive','restore','clear'].includes(edit?.action)||!Array.isArray(edit.items)||!edit.items.length||edit.items.length>500||
 edit.items.some(item=>!item||!uuid.test(item.id??'')||!Number.isSafeInteger(item.revision)||item.revision<0)||
 new Set(edit.items.map(item=>item.id)).size!==edit.items.length)throw deny('INVALID_DOCUMENT_METADATA');
 const fields=edit.action==='edit'?documentMetadata(edit.metadata,{partial:true}):{};
 if(!fields||edit.action==='edit'&&!Object.keys(fields).length)throw deny('INVALID_DOCUMENT_METADATA');
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  if((await c.query('select current_database() as name')).rows[0].name!=='mirlex_cabinet2_test')throw deny('TEST_DATABASE_REQUIRED');
  if(await authorize(c,{organizationId,year,subjectId:session.subjectId,permission:'rop:document:write'})!==true)throw deny('FORBIDDEN',403);
  // Share the existing optimistic journal version: archiving must not race a new operation link.
  if(['archive','clear'].includes(edit.action))await c.query('update mirlex2_demo_scenario set version=version+1 where organization_id=$1',[organizationId]);
  const items=[...edit.items].sort((a,b)=>a.id.localeCompare(b.id));
  for(const item of items)await lockDocument(c,organizationId,year,item.id);
  for(const item of items){
   const head=await documentHead(c,organizationId,year,item.id);
   if(!head||head.revision!==item.revision||Boolean(head.snapshot.archived)!==['restore','clear'].includes(edit.action)||edit.action==='clear'&&head.snapshot.cleared===true)throw deny('STATE_CONFLICT',409);
   if(['archive','clear'].includes(edit.action)){
    // Do not hide evidence used by any saved operation or contract. Originals are never deleted.
    const {rows}=await c.query(`select exists(select 1 from mirlex2_demo_scenario s cross join lateral jsonb_array_elements(s.operations) op
     where s.organization_id=$1 and (op->>'documentId'=$2 or op#>>'{securityOriginal,id}'=$2 or op::text like '%'||$2||'%'))
     or exists(select 1 from mirlex2_contract_revision where organization_id=$1 and snapshot#>>'{original,id}'=$2) as linked`,[organizationId,item.id]);
    if(rows[0].linked)throw deny('DOCUMENT_HAS_LINKS',409);
   }
   await appendDocumentMetadata(c,organizationId,year,item.id,head.version,head.revision+1,{...head.snapshot,...fields,...(edit.action==='edit'?{}:{archived:edit.action!=='restore',cleared:edit.action==='clear'})});
  }
  await c.query('COMMIT');return {count:items.length};
 }catch(error){try{await c.query('ROLLBACK');}catch{}throw error;}finally{c.release();}
}
