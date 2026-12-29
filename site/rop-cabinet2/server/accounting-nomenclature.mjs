import {normalize868Details} from '../core/pp868-fields.mjs';
import {randomUUID} from 'node:crypto';
import {normalizeRopCode,workingRopClassification} from '../core/working-rop-classification.mjs';

const key=text=>text.normalize('NFKC').trim().toLocaleLowerCase('ru').replace(/\s+/gu,' ');
export function findDuplicateJournalPayment(entry,operations){
 if(entry.type!=='payment'||entry.archived)return undefined;
 return operations.find(other=>(!entry.id||other.id!==entry.id)&&!other.archived&&other.type==='payment'&&
  (key(other.reference)===key(entry.reference)&&other.date===entry.date||
   Boolean(entry.documentId&&!entry.importedFromWorkbook&&!other.importedFromWorkbook&&other.documentId===entry.documentId)));
}
export function duplicatesJournalPayment(entry,operations){
 return Boolean(findDuplicateJournalPayment(entry,operations));
}
export function journalNomenclature(operations){
 return operations.flatMap(op=>{
  if(op.archived||!['production','packaging','eaeu','nonEaeu'].includes(op.type))return [];
  const code=op.packagingMark||op.code;
  return code?[{id:randomUUID(),type:op.type,code,name:op.name,name_key:key(op.name)}]:[];
 });
}
export function insertJournalNomenclature(parameter){
 return `insert into mirlex2_nomenclature(organization_id,id,type,code,name,name_key)
  select $1,position.id,position.type,position.code,position.name,position.name_key
  from updated cross join jsonb_to_recordset(${parameter}::jsonb) as position(id uuid,type text,code text,name text,name_key text)
  on conflict (organization_id,type,code,name_key) do nothing`;
}
const columns='id,version,type,code,name,article,unit_mass_kg as "unitMassKg",details,(archived_at is not null) as archived';
export async function listNomenclature(pool,organizationId,{includeArchived=false}={}){
 const {rows}=await pool.query('select '+columns+' from mirlex2_nomenclature where organization_id=$1'+
  (includeArchived?'':' and archived_at is null')+' order by name,id',[organizationId]);
 return rows;
}
function positionFields(edit){
 const article=edit.article===undefined?undefined:edit.article===null?'':edit.article;
 const mass=edit.unitMassKg===undefined?undefined:edit.unitMassKg===null?'':edit.unitMassKg;
 const notes=edit.characteristics;
 if(article!==undefined&&(typeof article!=='string'||article.trim().length>80||/[\p{Cc}\p{Cs}]/u.test(article))||
    mass!==undefined&&(typeof mass!=='string'||mass!==''&&(!/^\d{1,8}(?:[.,]\d{1,9})?$/.test(mass)||Number(mass.replace(',','.'))<=0))||
    notes!==undefined&&(typeof notes!=='string'||notes.trim().length>500||/[\p{Cc}\p{Cs}]/u.test(notes)))
  return null;
 return {article:article?.trim(),mass:mass?.replace(',','.'),details:notes===undefined?undefined:{characteristics:notes.trim()}};
}
export async function changeNomenclature(pool,organizationId,edit,uuid){
 const action=edit?.action;
 if(!['archive','restore','edit','purge'].includes(action)||!Array.isArray(edit.items)||!edit.items.length||edit.items.length>10000||
    edit.items.some(item=>!item||typeof item.id!=='string'||!uuid.test(item.id)||!Number.isSafeInteger(item.version)||item.version<1)||
    new Set(edit.items.map(item=>item.id)).size!==edit.items.length)
  return {status:422,reason:'INVALID_NOMENCLATURE'};
 // No deletion of a position represented in the current or historical journal.
 // Lock the organization journal first, in the same order as journal writes.
 if(action==='purge'){
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
   const {rows:[state]}=await client.query('select operations from mirlex2_demo_scenario where organization_id=$1 for update',[organizationId]);
   const selected=await client.query(`select n.id,n.type,n.code,n.name from mirlex2_nomenclature n
    join jsonb_to_recordset($2::jsonb) i(id uuid,version int) using(id,version)
    where n.organization_id=$1 and n.archived_at is not null for update of n`,[organizationId,JSON.stringify(edit.items)]);
   if(!state||selected.rowCount!==edit.items.length){await client.query('ROLLBACK');return {status:409,reason:'STATE_CONFLICT'};}
   const {rows:history}=await client.query('select snapshot from mirlex2_operation_history where organization_id=$1',[organizationId]);
   // The catalogue identity is type + code + normalized name, not either field alone.
   // Shared classifier codes must not prevent cleanup of unrelated positions.
   const identity=(type,code,name)=>JSON.stringify([type,normalizeRopCode(type,code),key(name)]);
   const identities=operations=>new Set(operations.filter(op=>['production','packaging','eaeu','nonEaeu'].includes(op.type))
    .map(op=>identity(op.type,op.packagingMark||op.code||'',op.name??'')));
   const current=identities(state.operations),historical=identities(history.map(entry=>entry.snapshot));
   const blocked=[],allowed=[];
   for(const item of selected.rows){
    const id=identity(item.type,item.code,item.name);
    const reason=current.has(id)?'JOURNAL_OPERATION':historical.has(id)?'JOURNAL_HISTORY':null;
    if(reason)blocked.push({id:item.id,name:item.name,code:item.code,reason});
    else allowed.push(item.id);
   }
   if(!allowed.length){await client.query('ROLLBACK');return {status:409,reason:'NOMENCLATURE_LINKED',blocked};}
   const deleted=await client.query('delete from mirlex2_nomenclature where organization_id=$1 and id=any($2::uuid[]) and archived_at is not null',[organizationId,allowed]);
   if(deleted.rowCount!==allowed.length){await client.query('ROLLBACK');return {status:409,reason:'STATE_CONFLICT'};}
   await client.query('COMMIT');return {status:200,count:deleted.rowCount,...(blocked.length?{blocked}:{})};
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 }
 const fields=action==='edit'?positionFields(edit):{};
 if(!fields||action==='edit'&&Object.values(fields).every(value=>value===undefined))
  return {status:422,reason:'INVALID_NOMENCLATURE'};
 const result=await pool.query(`with selected as (
  select n.id,n.version from mirlex2_nomenclature n
  join jsonb_to_recordset($2::jsonb) i(id uuid,version int) using(id,version)
  where n.organization_id=$1 and (n.archived_at is not null)=($3='restore') for update of n
 )
 update mirlex2_nomenclature n set
 archived_at=case $3 when 'archive' then now() when 'restore' then null else n.archived_at end,
 article=case when $4::text is null then n.article else nullif($4,'') end,
 unit_mass_kg=case when $5::text is null then n.unit_mass_kg else nullif($5,'')::numeric end,
 details=n.details||coalesce($6::jsonb,'{}'::jsonb),version=n.version+1
 from selected where organization_id=$1 and n.id=selected.id and n.version=selected.version
 and (select count(*) from selected)=jsonb_array_length($2::jsonb) returning n.id`,
 [organizationId,JSON.stringify(edit.items),action,fields.article,fields.mass,fields.details]);
 return result.rowCount===edit.items.length?{status:200,count:result.rowCount}:{status:409,reason:'STATE_CONFLICT'};
}
// Store packaging characteristics of a catalogue position, never operation quantities.
export function positionPackaging(rows,year,normalizePackagingDetails){
 if(!Array.isArray(rows)||rows.length>41||typeof normalizePackagingDetails!=='function')return null;
 const result=[],seen=new Set();
 for(const row of rows){
  if(!row||!Number.isInteger(row.group)||typeof row.referenceMarking!=='string'||
     !/^[A-Z-]{1,10}\/\d{1,2}$/.test(row.referenceMarking)||
     row.actualMarking!=null&&typeof row.actualMarking!=='string'||
     row.unitMassKg!=null&&typeof row.unitMassKg!=='string')return null;
  const mass=row.unitMassKg??'';
  if(mass!==''&&(!/^\d{1,8}(?:[.,]\d{1,9})?$/.test(mass)||Number(mass.replace(',','.'))<=0))return null;
  const material={type:'eaeu',name:'Упаковка',packagingMark:row.referenceMarking,reportYear:year};
  if(!normalizePackagingDetails({packagingGroup:row.group,actualMarking:row.actualMarking??''},material)||!material.packagingMaterial)return null;
  const {group,name,reference}=material.packagingMaterial;
  const identity=JSON.stringify([group,name,reference]);
  if(seen.has(identity))return null;
  seen.add(identity);
  const pp868=row.pp868===undefined?undefined:normalize868Details(row.pp868,{kind:'packaging',group});
  if(pp868===null)return null;
  result.push({group,materialName:name,referenceMarking:reference,actualMarking:material.actualMarkingRaw??'',unitMassKg:mass===''?null:mass.replace(',','.'),...(pp868===undefined?{}:{pp868})});
 }
 return result;
}
export async function saveNomenclature(pool,organizationId,edit,{uuid,activities,year,preview=false,normalizePackagingDetails}){
 if(!edit||!activities.includes(edit.type)||typeof edit.name!=='string'||typeof edit.code!=='string'||
    !edit.name.trim()||edit.name.trim().length>150||/[\p{Cc}\p{Cs}]/u.test(edit.name)||
    !Number.isSafeInteger(edit.version))return {status:422,reason:'INVALID_NOMENCLATURE'};
 const fields=positionFields(edit);
 if(!fields)return {status:422,reason:'INVALID_NOMENCLATURE'};
 if(edit.packaging!==undefined){
  const packaging=positionPackaging(edit.packaging,year,normalizePackagingDetails);
  if(!packaging)return {status:422,reason:'INVALID_NOMENCLATURE'};
  fields.details={...fields.details,packaging};
 }
 const {type}=edit;
 if(edit.pp868!==undefined){
  const pp868=normalize868Details(edit.pp868,{kind:'product',type});
  if(pp868===null)return {status:422,reason:'INVALID_NOMENCLATURE'};
  if(fields.details?.packaging?.length)delete pp868.hasPackaging;
  fields.details={...fields.details,pp868};
 }
 const code=normalizeRopCode(type,edit.code);
 if(edit.pp868Packaging!==undefined){
  const classification=workingRopClassification({type,name:edit.name,code:'',packagingMark:code},year);
  const position=classification?.status==='listed'?classification.positions[0]:null;
  if(!position||position.section!==3)return {status:422,reason:'INVALID_NOMENCLATURE'};
  const pp868Packaging=normalize868Details(edit.pp868Packaging,{kind:'standalone',group:position.group});
  if(pp868Packaging===null)return {status:422,reason:'INVALID_NOMENCLATURE'};
  fields.details={...fields.details,pp868Packaging};
 }
 // A catalogue position may be outside the ROP list or require clarification.
 // Validate identifier structure, not the result of ROP classification.
 const validCode=['production','packaging'].includes(type)?
  /^\d{2}\.\d{2}(?:\.(?:\d|\d{2}(?:\.\d{3})?))?$/.test(code):
  /^(?:\d{4}|\d{6}|\d{8,10}|[A-Z-]{1,10}\/\d{1,2})$/.test(code);
 if(!validCode)
  return {status:422,reason:'INVALID_NOMENCLATURE'};
 const name=edit.name.trim();
 const existing=edit.id!=null;
 if(existing?(!uuid.test(edit.id)||edit.version<1):edit.version!==0)return {status:422,reason:'INVALID_NOMENCLATURE'};
 const id=existing?edit.id:randomUUID();
 const values=[organizationId,id,type,code,name,key(name)];
 if(preview){
  const found=await pool.query('select 1 from mirlex2_nomenclature where organization_id=$1 and type=$2 and code=$3 and name_key=$4',
   [organizationId,type,code,key(name)]);
  return found.rowCount?{status:409,reason:'DUPLICATE_NOMENCLATURE'}:{status:200};
 }

 try{
  const result=existing?
   await pool.query(`update mirlex2_nomenclature set type=$3,code=$4,name=$5,name_key=$6,version=version+1,
    article=case when $8::text is null then article else nullif($8,'') end,
    unit_mass_kg=case when $9::text is null then unit_mass_kg else nullif($9,'')::numeric end,
    details=details||coalesce($10::jsonb,'{}'::jsonb)
    where organization_id=$1 and id=$2 and version=$7 and archived_at is null returning ${columns}`,
   [...values,edit.version,fields.article,fields.mass,fields.details]):
   await pool.query(`insert into mirlex2_nomenclature(organization_id,id,type,code,name,name_key,article,unit_mass_kg,details)
    values($1,$2,$3,$4,$5,$6,nullif($7,''),nullif($8,'')::numeric,coalesce($9::jsonb,'{}'::jsonb)) returning ${columns}`,
   [...values,fields.article,fields.mass,fields.details]);
  return result.rowCount?{status:existing?200:201,item:result.rows[0]}:{status:409,reason:'STATE_CONFLICT'};
 }catch(error){
  if(error.code==='23505')return {status:409,reason:'DUPLICATE_NOMENCLATURE'};
  throw error;
 }
}
