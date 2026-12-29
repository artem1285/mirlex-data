import {PP741_TABLES} from './pp741-report.mjs';
import {PP742_TABLES} from './pp742-report.mjs';
import {PP1990_APP1_TABLES,PP1990_APP2_TABLES,PP1990_APP3_TABLES} from './pp1990-report.mjs';
import {PP750_TABLES} from './pp750-report.mjs';
import {PP868_TABLES} from './pp868-report.mjs';
import {PP1486_TABLES} from './pp1486-report.mjs';
import massForm from '../data/pp741-form.v2026-05-30.json' with {type:'json'};
import recycleForm from '../data/pp742-form.v2026-05-30.json' with {type:'json'};
import {reportOrganization} from './report-organization.mjs';
const schema={
 PP741_APP1:PP741_TABLES.filter(x=>x.appendix===1),PP741_APP2:PP741_TABLES.filter(x=>x.appendix===2),
 PP742_APP1:PP742_TABLES.filter(x=>x.appendix===1),PP742_APP2:PP742_TABLES.filter(x=>x.appendix===2),
 PP1990_APP1:PP1990_APP1_TABLES,PP1990_APP2:PP1990_APP2_TABLES,PP1990_APP3:PP1990_APP3_TABLES,
 PP750_APP2:PP750_TABLES.filter(x=>x.appendix===2),PP750_APP3:PP750_TABLES.filter(x=>x.appendix===3),
 ...Object.fromEntries(Object.entries(PP868_TABLES).map(([id,t])=>[id,[t]])),
 ...Object.fromEntries(PP1486_TABLES.map(t=>['PP1486_APP'+t.appendix,[{...t,table:1}]]))
};
export const previewSchema=id=>schema[id]??[];
export {reportDeadline} from './report-deadlines.mjs';
// Incomplete preview: display only known values from the authoritative current
// records, never synthesize evidence or a calculated zero for absent data.
export function partialReport({formId,organizationId,year,profile,records=[],positions=[],operations=[],reason,release}){
 const definition=previewSchema(formId);
 if(!definition.length)return null;
 const byPosition=new Map(positions.map(row=>[row.id,row]));
 const annual=formId==='PP741_APP1'||formId==='PP742_APP1'||formId==='PP1990_APP1';
 const experiment=formId==='PP750_APP2'||formId==='PP750_APP3'||formId==='PP1990_APP3';
 const releaseForm=formId==='PP741_APP2'||formId==='PP1990_APP2';
 let source=records.filter(r=>{
  const calculated=byPosition.get(r.id);
  if(annual)return calculated?.formId?.startsWith('APP1_')||(!calculated&&r.origin!=='import_non_eaeu');
  if(experiment)return calculated?.formId?.startsWith('APP3_');
  return false;
 });
 if(releaseForm&&release?.rows)source=release.rows;
 const tables=definition.map(t=>({...t,rows:[]}));
 for(const row of source){
  const pos=byPosition.get(row.id);
  const number=annual&&formId!=='PP741_APP1'?Number(row.table===2?3:1):row.table;
  const target=tables.find(t=>t.table===number);
  if(!target)continue;
  const values={number:String(target.rows.length+1),name:row.name,okpd:row.okpd,tnved:row.tnved,tnName:row.tnName,materialLetter:row.materialLetter,materialCode:row.materialCode,grossKg:row.grossKg,normPercent:row.normPercent};
  // Use only authoritative calculation outputs, never a parallel formula.
  if(pos&&pos.requiredKg!=null&&pos.formId?.startsWith(annual?'APP1_':'APP3_')){
   values.requiredKg=pos.requiredKg;values.obligationKg=pos.normBaseKg;values.baseRubPerTonne=pos.baseRubPerTonne;values.coefficient=pos.coefficient;
  }
  target.rows.push({id:row.id,group:row.group,sourceRefs:[...row.sourceRefs??[]],cells:target.columns.map(c=>({...c,value:values[c.key]??null}))});
 }
 // For export forms, only explicit fields from the actual source document.
 if(formId.startsWith('PP1486_')){
  const type=PP1486_TABLES.find(t=>t.appendix===Number(formId.at(-1)))?.type;
  for(const op of operations.filter(o=>!o.archived&&o.type==='export'&&o.exportDetails?.type===type)){
   tables[0].rows.push({id:op.id,sourceRefs:[op.id],cells:tables[0].columns.map(c=>({...c,value:op.exportDetails[c.key]??null}))});
  }
 }
 const sourceIds=[...new Set(tables.flatMap(t=>t.rows.flatMap(r=>r.sourceRefs)))];
 const organization=reportOrganization(profile,organizationId)??Object.fromEntries(['id','type','name','shortName','brandName','legalForm','inn','kpp','address','ogrn','registrationDocument','okved','okato','oktmo','phone','email','preparerName','preparerPosition','signerName','signerAuthority','roles'].filter(k=>profile[k]!=null).map(k=>[k,profile[k]]));
 const footnotes=formId.startsWith('PP741_')?massForm.footnotes[Number(formId.at(-1))]:formId.startsWith('PP742_')?recycleForm.footnotes[Number(formId.at(-1))]:undefined;
 const draft={formId,organizationId,year,organization,tables,attachments:[],...(footnotes?{footnotes}:{}),partial:true,reason,officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
 return {status:'STAGING_PREPARED_REPORT',formId,organizationId,year,draft,sourceIds,officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
}
