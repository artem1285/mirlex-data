import {experiment750} from './experiment-core.mjs';
import {roundedKg} from './journal-mass.mjs';
import {addMoney,readMoney} from './exact-money.mjs';
import {PP741_TABLES} from './pp741-report.mjs';
import {PP742_TABLES} from './pp742-report.mjs';
import {PP1990_APP1_TABLES,PP1990_APP2_TABLES,PP1990_APP3_TABLES} from './pp1990-report.mjs';
import {PP750_TABLES} from './pp750-report.mjs';
import {PP868_TABLES} from './pp868-report.mjs';
import {PP1486_TABLES} from './pp1486-report.mjs';
import massForm from '../data/pp741-form.v2026-05-30.json' with {type:'json'};
import recycleForm from '../data/pp742-form.v2026-05-30.json' with {type:'json'};
import {reportOrganization} from './report-organization.mjs';
const asFraction=value=>{
 if(value==null||value==='')return null;
 if(typeof value==='object')return readMoney(value);
 const match=/^(\d+)(?:\.(\d+))?$/.exec(String(value));if(!match)return null;
 return [BigInt(match[1]+(match[2]??'')),10n**BigInt((match[2]??'').length)];
};
function formatFraction(value){
 if(value==null)return null;
 const [n,d]=value;let whole=String(n/d),rest=n%d,decimal='';
 while(rest&&decimal.length<24){rest*=10n;decimal+=String(rest/d);rest%=d;}
 return rest?String(n)+'/'+String(d):whole+(decimal?'.'+decimal:'');
}
const decimal=value=>formatFraction(asFraction(value));
const allRows=draft=>draft?.tables?.flatMap(t=>t.rows)??draft?.forms?.flatMap(f=>f.table.rows)??[];
export function reportPreviewMetrics(draft){
 const rows=allRows(draft);
 if(!rows.length)return [];
 const fields=key=>rows.map(row=>row.cells?.find(c=>c.key===key)?.value);
 function sum(key){const values=fields(key).map(asFraction);if(values.some(v=>!v))return null;return formatFraction(values.reduce((a,b)=>addMoney(a,b),[0n,1n]));}
 const metric=(label,value,unit='кг')=>value==null?null:{label,value:String(value),unit};
 if(draft.formId.startsWith('PP868_'))return [metric('Позиции',rows.length,'шт.'),metric('Недостающие графы',rows.reduce((n,r)=>n+(r.missing?.length??0),0),'шт.')];
 if(draft.formId.startsWith('PP1486_'))return [metric('Документы',rows.length,'шт.'),metric('Документальная масса нетто',sum('netKg'))].filter(Boolean);
 if(draft.formId.startsWith('PP1991_')&&draft.productBalances?.length){
  const balances=draft.productBalances;
  return [metric('Всего сырья',formatFraction(balances.reduce((sum,r)=>{const [n,d]=asFraction(r.totalRawGrams);return addMoney(sum,[n,d*1000n]);},[0n,1n]))),metric('Учитываемое вторсырьё',formatFraction(balances.reduce((sum,r)=>{const [n,d]=asFraction(r.eligibleSecondaryGrams);return addMoney(sum,[n,d*1000n]);},[0n,1n])))];
 }
 const norms=[...new Set(fields('normPercent').filter(v=>v!=null))];
 return [metric('Масса товаров и упаковки',sum('grossKg')),metric('Норматив',norms.length===1?norms[0]:null,'%'),
  metric('Обязательство',sum('requiredKg')),metric('Зачтено',sum('creditedKg')),metric('Экосбор',sum('feeRub'),'руб.')].filter(Boolean);
}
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
  if(annual)return calculated?.formId?.startsWith('APP1_')||(!calculated&&(r.origin!=='import_non_eaeu'||r.shipments?.length&&!r.shipments.some(s=>experiment750(s).status==='APPLICABLE')));
  if(experiment)return calculated?.formId?.startsWith('APP3_')||(!calculated&&r.shipments?.some(s=>experiment750(s).status==='APPLICABLE'));
  return false;
 });
 if(releaseForm&&release?.rows)source=release.rows;
 const tables=definition.map(t=>({...t,rows:[]}));
 for(const row of source){
  const pos=byPosition.get(row.id);
  const number=annual&&formId!=='PP741_APP1'?Number(row.table===2?3:1):row.table;
  const target=tables.find(t=>t.table===number);
  if(!target)continue;
  const values={number:String(target.rows.length+1),name:row.name,okpd:row.okpd,tnved:row.tnved,tnName:row.tnName,materialLetter:row.materialLetter,materialCode:row.materialCode,grossKg:formId.startsWith('PP741_')?roundedKg(row.grossKg):row.grossKg,normPercent:row.normPercent};
  // Use only authoritative calculation outputs, never a parallel formula.
  if(pos&&pos.requiredKg!=null&&pos.formId?.startsWith(annual?'APP1_':'APP3_')){
   values.requiredKg=decimal(pos.requiredKg);values.obligationKg=decimal(pos.normBaseKg);values.baseRubPerTonne=pos.baseRubPerTonne;values.coefficient=pos.coefficient;
   values.creditedKg=decimal(pos.creditedKg);values.feeMassKg=decimal(pos.feeMassKg);
   if(pos.accrued?.numerator!=null)values.feeRub=formatFraction([BigInt(pos.accrued.numerator),BigInt(pos.accrued.denominator)*100n]);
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
