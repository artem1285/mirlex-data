import catalog from '../../../rop-2414.json' with {type:'json'};

const activities=['production','packaging','eaeu','nonEaeu'];
const period=Object.keys(catalog.meta.packaging_rule);
const nameKey=value=>value.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
const sameName=(a,b)=>nameKey(a)===nameKey(b);
export const goodsTnved=/^[0-9]{10}$/;
export const materialMark=/^[A-Z-]{1,10}\/[0-9]{1,2}$/;
const okpd=/^[0-9]{2}\.[0-9]{2}(?:\.[0-9]{1,2}){1,2}(?:\.[0-9]{3})?$/;
const domestic=new Map(),foreign=new Map();
const materials=catalog.data.filter(position=>position.section===3);
const append=(index,key,value)=>index.set(key,[...(index.get(key)??[]),value]);
for(const position of catalog.data){
 if(position.section===3)continue;
 if(position.okpd)append(domestic,position.section+':'+position.okpd,position);
 for(const rule of position.tnRules??[])append(foreign,rule.codeDigits,position);
}
const prefixes=[...new Set([...foreign.keys()].map(code=>code.length))];
const noteNumbers=(position,rules=[])=>[...new Set([
 ...(position.section===3?[]:[1]),...(position.rowFootnotes??[]),
 ...rules.flatMap(rule=>rule.footnotes??[]),
 ...(rules.some(rule=>!rule.isFrom&&!rule.footnotes?.length&&rule.codeDigits.length<10)?[2]:[])
])].sort((a,b)=>a-b);

export function workingRopClassification({type,name,code,packagingMark,packagingGroup}={},year){
 if(!activities.includes(type))return null;
 const result=(status,reason,positions=[])=>({status,reason,year,positions,
  source:catalog.meta.official_source,resolution:catalog.meta.resolution});
 const needs=(reason,positions)=>result('needs_review',reason,positions);
 if(!period.includes(String(year)))return needs('PERIOD_UNSUPPORTED');
 if(typeof code!=='string'||typeof name!=='string'||!name.trim()||
    packagingMark!=null&&typeof packagingMark!=='string')return needs('IDENTITY_REQUIRED');
 const imported=type==='eaeu'||type==='nonEaeu';
 const mark=packagingMark?.trim().toUpperCase()||'';
 const normalizedCode=code.trim();
 if((mark&&(!imported||normalizedCode||!materialMark.test(mark)))||
    (!mark&&!(imported?goodsTnved:okpd).test(normalizedCode)))return needs('IDENTIFIER_REQUIRED');
 const canonicalMark=mark?mark.replace(/\/(\d+)$/,(_,digits)=>'/'+Number(digits)):'';
 const relevant=mark?materials:imported?
  [...new Set(prefixes.flatMap(length=>foreign.get(normalizedCode.slice(0,length))??[]))]:
  domestic.get((type==='production'?1:2)+':'+normalizedCode)??[];
 const candidates=relevant.flatMap(position=>{
  if(mark){
   if(position.section!==3||packagingGroup&&position.group!==Number(packagingGroup))return [];
   const [letter,numberText]=mark.split('/'),number=Number(numberText);
   if(letter!=='-'&&!position.markings?.includes(letter)||
      !position.packagingCodes?.some(value=>Number(value)===number)&&
      !position.packagingRanges?.some(([lo,hi])=>number>=Number(lo)&&number<=Number(hi)))return [];
   return [{position,rules:[]}];
  }
  if(!imported)return position.section===(type==='production'?1:2)&&position.okpd===normalizedCode?[{position,rules:[]}]:[];
  const rules=position.tnRules?.filter(rule=>normalizedCode.startsWith(rule.codeDigits));
  return rules?.length?[{position,rules}]:[];
 });
 if(!candidates.length)return mark&&packagingGroup?needs('PACKAGING_GROUP_MISMATCH'):result('not_listed','IDENTIFIER_NOT_IN_LIST');
 const describe=({position,rules})=>{
  const group=catalog.groups[position.group];
  return {section:position.section,group:position.group,groupName:group.name,norm:group.type==='product'?group.norms?.[year]:catalog.meta.packaging_rule[year],
   normBasis:group.type==='product'?'ПП № 2414':Number(year)===2026?
    'Часть 5 статьи 7 Федерального закона № 451-ФЗ':'Пункт 4 статьи 24.2 Федерального закона № 89-ФЗ',
   name:position.name,okpd:position.okpd??null,code:canonicalMark||normalizedCode,listCode:mark?null:imported?position.tnvedRaw:position.okpd,
   ...(position.section===3?{packagingMarkingText:position.packagingMarkingText,packagingCodeText:position.packagingCodeText}:{}),
   notes:noteNumbers(position,rules).map(number=>({number,text:catalog.footnotes[number]}))};
 };
 const positions=candidates.map(describe);
 const named=candidates.filter(({position})=>sameName(position.name,name));
 const chosen=named.length===1?named[0]:candidates.length===1?candidates[0]:null;
 if(!chosen)return needs('AMBIGUOUS_LIST_POSITION',positions);
 const {position,rules}=chosen;
 const notes=noteNumbers(position,rules);
 if((rules.some(rule=>rule.isFrom)&&!sameName(position.name,name))||
    notes.some(note=>[5,6,9].includes(note))||notes.includes(3)&&!sameName(position.name,name)&&/электрическ/iu.test(name))return needs('RESTRICTION_NEEDS_EVIDENCE',positions);
 if(notes.includes(7)&&!['844331','844332','844339'].some(prefix=>normalizedCode.startsWith(prefix)))
  return result('not_listed','EXCLUDED_SUBPOSITION',[describe(chosen)]);
 if(notes.includes(8)&&normalizedCode.startsWith('851890000'))
  return result('not_listed','EXCLUDED_SUBPOSITION',[describe(chosen)]);
 const match=describe(chosen);
 return match.norm==null?needs('NORM_NOT_AVAILABLE',[match]):result('listed','MATCHED_LIST_POSITION',[match]);
}
