import {active2414Row,excluded1782,pallet1782,footnote2414,amendment1782} from './pp2414-edition.mjs';
import {tnvedMatch,okpdMatch,section3NumericMatch,section3MarkingMatch,textMatch,applySemanticFilter} from './rop-check-predicates.mjs';
import semantic from '../../../tnved-semantic-map.json' with {type:'json'};
import catalog from '../../../rop-2414.json' with {type:'json'};

const activities=['production','packaging','eaeu','nonEaeu'];
const period=Object.keys(catalog.meta.packaging_rule);
const nameKey=value=>value.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
const sameName=(a,b)=>nameKey(a)===nameKey(b);
export const goodsTnved=/^[0-9]{10}$/;
export const materialMark=/^[A-Z-]{1,10}\/[0-9]{1,2}$/;
const okpd=/^\d{2}\.\d{2}(?:\.(?:\d|\d{2}(?:\.\d{3})?))?$/;
export const validDomesticCode=code=>typeof code==='string'&&okpd.test(code);
const tnved=/^(?:\d{4}|\d{6}|\d{8,10})$/;
const materials=catalog.data.filter(position=>position.section===3);
const goods=catalog.data.filter(position=>position.section!==3);
const domestic=new Map(),foreign=new Map();
const append=(index,key,value)=>index.set(key,[...(index.get(key)??[]),value]);
for(const position of goods){
 if(position.okpd)append(domestic,position.section+':'+position.okpd,position);
 for(const rule of position.tnRules??[])append(foreign,rule.codeDigits,position);
}
const prefixes=[...new Set([...foreign.keys()].map(code=>code.length))];
// One canonical identifier for manual entry, Excel and stored catalogue records.
export function normalizeRopCode(type,value){
 if(typeof value!=='string')return value;
 if(!activities.includes(type))return value.trim();
 const raw=value.trim().toUpperCase();
 const imported=type==='eaeu'||type==='nonEaeu';
 if(imported){
  const mark=/^([A-Z-]{1,10})\s*\/\s*(\d{1,2})$/.exec(raw);
  if(mark)return mark[1]+'/'+Number(mark[2]);
  if(/^\d[\d\s.-]*\d$/.test(raw))return raw.replace(/[\s.-]/g,'');
 }else if(['production','packaging'].includes(type)&&/^\d{4,9}$/.test(raw)){
  return [raw.slice(0,2),raw.slice(2,4),raw.slice(4,6),raw.slice(6)].filter(Boolean).join('.');
 }
 return raw;
}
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
 let mark=normalizeRopCode(type,packagingMark??'');
 let normalizedCode=normalizeRopCode(type,code);
 if(imported&&!mark&&materialMark.test(normalizedCode)){mark=normalizedCode;normalizedCode='';}
 const byName=!mark&&!normalizedCode;
 if((mark&&(!imported||normalizedCode||!materialMark.test(mark)))||
    (!mark&&!byName&&!(imported?tnved:okpd).test(normalizedCode)))return needs('IDENTIFIER_REQUIRED');
 const canonicalMark=mark?mark.replace(/\/(\d+)$/,(_,digits)=>'/'+Number(digits)):'';
 const section=type==='production'?1:2;
 const relevant=mark?materials:imported?
  goodsTnved.test(normalizedCode)?[...new Set(prefixes.flatMap(length=>foreign.get(normalizedCode.slice(0,length))??[]))]:goods:
  domestic.get(section+':'+normalizedCode)??goods.filter(item=>item.section===section);
 const matches=[];let excludedBy1782=false;
 for(const item of relevant){
  if(!active2414Row(item,year)){
   if(excluded1782(item)&&(!mark&&(imported?tnvedMatch(item,normalizedCode):okpdMatch(item,normalizedCode))))excludedBy1782=true;
   continue;
  }
  if(mark){
   const [letter,number]=mark.split('/');
   if(packagingGroup&&item.group!==Number(packagingGroup))continue;
   if(letter!=='-'&&!section3MarkingMatch(item,letter)&&!item.markings?.includes(letter))continue;
   const match=section3NumericMatch(item,number);
   if(match)matches.push(match);
  }else{
   const match=byName?textMatch(item,name):imported?tnvedMatch(item,normalizedCode):okpdMatch(item,normalizedCode);
   if(match)matches.push(match);
  }
 }
 const candidates=applySemanticFilter(matches,semantic.codes?.[normalizedCode])
  .map(({item,rule,certainty})=>({position:item,rules:rule?[rule]:[],certainty}));
 // A failed search is not proof of exemption from ROP. Only a related, explicitly
 // excluded full TN VED subposition can produce a negative result automatically.
 const related=imported&&!mark&&!byName?relevant.filter(item=>item.tnRules?.some(rule=>normalizedCode.startsWith(rule.codeDigits))):[];
 if(!candidates.length&&excludedBy1782)return {...result('not_listed','EXCLUDED_BY_1782'),amendment:amendment1782,source:amendment1782.source,resolution:'ПП РФ № 1782 от 23.12.2026'};
 if(!candidates.length)return mark&&packagingGroup?needs('PACKAGING_GROUP_MISMATCH'):
  imported&&!mark&&goodsTnved.test(normalizedCode)&&related.length?result('not_listed','EXCLUDED_SUBPOSITION'):
  needs(byName?'IDENTIFIER_REQUIRED':'IDENTIFIER_NOT_IN_LIST');
 const describe=({position,rules})=>{
  const group=catalog.groups[position.group];
  return {section:position.section,group:position.group,groupName:group.name,norm:group.type==='product'?group.norms?.[year]:catalog.meta.packaging_rule[year],
   normBasis:group.type==='product'?'ПП № 2414':Number(year)===2026?
    'Часть 5 статьи 7 Федерального закона № 451-ФЗ':'Пункт 4 статьи 24.2 Федерального закона № 89-ФЗ',
   name:position.name,okpd:position.okpd??null,code:canonicalMark||normalizedCode,listCode:mark?null:imported?position.tnvedRaw:position.okpd,
   ...(position.section===3?{packagingMarkingText:position.packagingMarkingText,packagingCodeText:position.packagingCodeText}:{}),
   notes:[...new Set([...noteNumbers(position,rules),...(imported&&pallet1782(position,year)?[10]:[])])].map(number=>({number,text:footnote2414(number,catalog.footnotes[number],year)}))};
 };
 const positions=candidates.map(describe);
 if(byName||(!mark&&imported&&!goodsTnved.test(normalizedCode))||(!mark&&!imported&&candidates.every(candidate=>candidate.certainty!=='confirmed')))
  return needs('IDENTIFIER_REQUIRED',positions);
 const named=candidates.filter(({position})=>sameName(position.name,name));
 const chosen=named.length===1?named[0]:candidates.length===1?candidates[0]:null;
 if(!chosen)return needs('AMBIGUOUS_LIST_POSITION',positions);
 const {position,rules}=chosen;
 // A source name cannot override a subposition excluded by the reference matcher.
 if(imported&&!mark&&related.length>matches.length&&!sameName(position.name,name))
  return needs('RESTRICTION_NEEDS_EVIDENCE',positions);
 const notes=noteNumbers(position,rules);
 if((rules.some(rule=>rule.isFrom)&&!sameName(position.name,name))||
    notes.some(note=>[5,6,9].includes(note))||notes.includes(3)&&!sameName(position.name,name)&&/электрическ/iu.test(name))return needs('RESTRICTION_NEEDS_EVIDENCE',positions);
 const match=describe(chosen);
 return match.norm==null?needs('NORM_NOT_AVAILABLE',[match]):imported&&pallet1782(position,year)?{...result('listed','MATCHED_LIST_POSITION',[match]),amendment:amendment1782,source:amendment1782.source,resolution:'ПП РФ № 2414 в редакции ПП № 1782'}:result('listed','MATCHED_LIST_POSITION',[match]);
}
