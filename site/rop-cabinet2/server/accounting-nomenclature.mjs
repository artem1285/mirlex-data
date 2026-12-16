import {randomUUID} from 'node:crypto';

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
export async function listNomenclature(pool,organizationId){
 const {rows}=await pool.query('select id,version,type,code,name from mirlex2_nomenclature where organization_id=$1 order by name,id',[organizationId]);
 return rows;
}
export async function saveNomenclature(pool,organizationId,edit,{uuid,activities,findProductionGoods,year}){
 if(!edit||!activities.includes(edit.type)||typeof edit.name!=='string'||typeof edit.code!=='string'||
    !edit.name.trim()||edit.name.trim().length>150||/[\p{Cc}\p{Cs}]/u.test(edit.name)||
    !Number.isSafeInteger(edit.version))return {status:422,reason:'INVALID_NOMENCLATURE'};
 const {type}=edit;
 const rawCode=edit.code.trim().toUpperCase();
 const mark=/^([A-Z-]{1,10})\s*\/\s*(\d{1,2})$/.exec(rawCode);
 const code=mark?mark[1]+'/'+Number(mark[2]):rawCode;
 const classified=['production','packaging'].includes(type)?
  findProductionGoods(code,type,year).find(item=>item.code===code):null;
 if(['production','packaging'].includes(type)?!classified:!/^\d{10}$|^[A-Z-]{1,10}\/\d{1,2}$/.test(code))
  return {status:422,reason:'INVALID_NOMENCLATURE'};
 const name=edit.name.trim();
 const existing=edit.id!=null;
 if(existing?(!uuid.test(edit.id)||edit.version<1):edit.version!==0)return {status:422,reason:'INVALID_NOMENCLATURE'};
 const id=existing?edit.id:randomUUID();
 const values=[organizationId,id,type,code,name,key(name)];
 try{
  const result=existing?
   await pool.query(`update mirlex2_nomenclature set type=$3,code=$4,name=$5,name_key=$6,version=version+1
    where organization_id=$1 and id=$2 and version=$7 returning id,version,type,code,name`,[...values,edit.version]):
   await pool.query(`insert into mirlex2_nomenclature(organization_id,id,type,code,name,name_key)
    values($1,$2,$3,$4,$5,$6) returning id,version,type,code,name`,values);
  return result.rowCount?{status:existing?200:201,item:result.rows[0]}:{status:409,reason:'STATE_CONFLICT'};
 }catch(error){
  if(error.code==='23505')return {status:409,reason:'DUPLICATE_NOMENCLATURE'};
  throw error;
 }
}
