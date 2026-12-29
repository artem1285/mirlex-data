import {workingRopClassification,normalizeRopCode} from './working-rop-classification.mjs';
import {packPurposes,packTypes,packCharacteristics,closurePurposes,closureNames} from './pp868-fields.mjs';
import pp2414 from '../../../rop-2414.json' with {type:'json'};

export const pp868Titles={PP868_APP4:'Форма предоставления информации об упаковке, отходы от использования которой подлежат утилизации',PP868_APP5:'Форма предоставления информации о товарах, отходы от использования которых подлежат утилизации'};
const tnvedTitle='единой Товарной номенклатуры внешнеэкономической деятельности Евразийского экономического союза (ТН ВЭД ЕАЭС)';
const okpdTitle='по Общероссийскому классификатору продукции по видам экономической деятельности ОК 034-2014 (КПЕС 2008)';
const columns=entries=>entries.map(([key,label],index)=>({key,label,statutoryHeading:label,number:index+1}));
export const PP868_TABLES={
 PP868_APP4:{table:1,columns:columns([
 ['packPurpose','Предназначение упаковки <1>'],['packType','Наименование типа упаковки <2>'],['materialName','Наименование материала <3>'],['group','Группа упаковки <4>'],['groupMaterial','Материал упаковки <4>'],['materialLetter','Буквенное обозначение упаковки <3>'],['materialCode','Цифровой код упаковки <3>'],['tnName','Наименование позиции '+tnvedTitle],['tnved','Код '+tnvedTitle],['packOkpdName','Наименование упаковки товаров <5>'],['packOkpd','Код '+okpdTitle+' <5>'],['standard','Документ по стандартизации (ГОСТ, ТУ) <6>'],['packCharacteristics','Характеристики упаковки <7>'],['trademark','Товарный знак, используемый на упаковке <6>'],['bodyMassGrams','Вес единичного изделия (грамм) (без дополнительных элементов) <8>'],['extraElements','Дополнительные элементы упаковки <6>'],['extraMaterial','Материал дополнительных элементов <3>'],['extraMassGrams','Общий вес дополнительных элементов на единичном изделии (грамм) <9>'],['closureType','Наименование типа укупорочного средства <10>'],['closureName','Наименование укупорочного средства <11>'],['closureMassGrams','Вес единичного укупорочного средства (грамм) <12>'],['totalMassGrams','Общая масса упаковки (грамм) <13>']])},
 PP868_APP5:{table:1,columns:columns([
 ['name','Наименование товара '+okpdTitle],['group','Номер и наименование группы товаров, отходы от использования которых подлежат утилизации <1>'],['tnName','Наименование позиции '+tnvedTitle],['tnved','Код '+tnvedTitle],['okpd','Код '+okpdTitle],['trademark','Товарный знак, используемый на упаковке <2>'],['standard','Документ по стандартизации (ГОСТ, ТУ)'],['unitMassKg','Вес единичного изделия (килограммов)'],['hasPackaging','Наличие упаковки']])}
};
const listNote=list=>list.map((label,i)=>(i+1)+' — '+label).join('; ');
const notes4={1:'ТР ТС 005/2011, приложение 5, раздел I.',2:'Выбор типов упаковки: '+listNote(packTypes)+'.',3:'ТР ТС 005/2011, приложение 3: материал и маркировка.',4:'ПП № 2414, раздел III: группа и материал.',5:'ОК 034-2014 (КПЕС 2008).',6:'Сведения поставщика информации в произвольной форме.',7:'Специальные характеристики при наличии: '+listNote(packCharacteristics)+'.',8:'Вес единичного изделия без дополнительных элементов, граммы.',9:'Вес дополнительных элементов, граммы.',10:'ТР ТС 005/2011, приложение 5, раздел II.',11:'Выбор типов укупорочных средств: '+listNote(closureNames)+'.',12:'Вес единичного укупорочного изделия, граммы.',13:'Общая масса единицы упаковки, граммы.'};
const notes5={1:'ПП № 2414, разделы I и II.',2:'Словесное обозначение товарного знака; не артикул.'};
const imported=op=>['eaeu','nonEaeu'].includes(op.type);
const clean=s=>String(s??'').normalize('NFKC').trim().toLocaleLowerCase('ru').replace(/\s+/gu,' ');
const identity=(type,code,name)=>JSON.stringify([type,normalizeRopCode(type,code),clean(name)]);
const present=v=>v!==undefined&&v!==null&&v!=='';
const label=(list,id,first=1)=>list[Number(id)-first]??null;
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s);
function kgToGrams(kg){
 if(typeof kg!=='string'||!/^\d{1,12}(?:\.\d{1,9})?$/.test(kg))return null;
 const [whole,fraction='']=kg.split('.');
 const n=BigInt(whole)*1000000000n+BigInt(fraction.padEnd(9,'0'));
 const integer=n/1000000n,rest=(n%1000000n).toString().padStart(6,'0').replace(/0+$/,'');
 return String(integer)+(rest?'.'+rest:'');
}
function decimalsEqual(values,total){
 if(![...values,total].every(v=>typeof v==='string'&&/^\d+(?:\.\d{1,9})?$/.test(v)))return null;
 const scaled=v=>{const [w,f='']=v.split('.');return BigInt(w)*1000000000n+BigInt(f.padEnd(9,'0'));};
 return values.reduce((n,v)=>n+scaled(v),0n)===scaled(total);
}
export function build868Draft({organizationId,year,appendix,organization,operations,nomenclature,asOf,serverEvidenceVerified}={}){
 const formId='PP868_APP'+appendix,schema=PP868_TABLES[formId];
 if(!schema||serverEvidenceVerified!==true||organization?.id!==organizationId||!Number.isInteger(year)||!date(asOf)||!Array.isArray(operations)||!Array.isArray(nomenclature))return {status:'BLOCKED',reason:'REPORT_CONTEXT_REQUIRED'};
 const active=operations.filter(op=>!op.archived&&date(op.date)&&op.date.startsWith(year+'-')&&op.date<=asOf&&['production','packaging','eaeu','nonEaeu'].includes(op.type));
 const byId=new Map(active.map(op=>[op.id,op]));
 const nom=new Map(nomenclature.filter(x=>!x.archived).map(p=>[identity(p.type,p.code,p.name),p]));
 const getNom=op=>nom.get(identity(op.type,op.packagingMark||op.code||'',op.name));
 const childOf=new Map();
 for(const op of active)if(op.packagingParentId&&byId.has(op.packagingParentId)){const children=childOf.get(op.packagingParentId)??[];children.push(op);childOf.set(op.packagingParentId,children);}
 const result=new Map(),issues=[];
 function add(key,op,position,values,missing=[],extraRefs=[]){
  const existing=result.get(key);
  if(existing){existing.sourceRefs=[...new Set([...existing.sourceRefs,op.id,...extraRefs])];return;}
  result.set(key,{id:op.id,sourceRefs:[...new Set([op.id,...extraRefs])],...(position?{nomenclatureId:position.id,nomenclatureVersion:position.version}:{}),missing,
   cells:schema.columns.map(c=>({...c,value:present(values[c.key])?values[c.key]:null}))});
 }
 for(const op of active){
  if(op.packagingParentId)continue;
  const position=getNom(op),classification=workingRopClassification({...op,code:op.packagingMark?'':op.code},year),legal=classification?.status==='listed'?classification.positions[0]:null;
  if(appendix===5){
   if(classification?.status==='not_listed'||legal?.section===3||op.packagingMark||op.packagingGroup>32)continue;
   if(!legal||![1,2].includes(legal.section)){
    if(classification?.positions?.some(p=>[1,2].includes(p.section)))issues.push({operationId:op.id,nomenclatureId:position?.id,reason:'Уточнить классификацию ПП № 2414'});
    continue;
   }
   const d=position?.details?.pp868??{};
   const packageRows=position?.details?.packaging??[];
   const hasPackaging=childOf.get(op.id)?.length?'Да':op.packagingStatus==='none'?'Нет':packageRows.length||d.hasPackaging==='yes'?'Да':d.hasPackaging==='no'?'Нет':null;
   const values={name:legal.name,group:legal.group+' · '+legal.groupName,
    tnName:imported(op)?d.tnName:d.alternateName,tnved:imported(op)?op.code:d.alternateCode,
    okpd:imported(op)?legal.okpd??d.alternateCode:op.code,trademark:d.trademark,standard:d.standard,unitMassKg:position?.unitMassKg,hasPackaging};
   // TN VED nomenclature label must be the actual tariff designation; not product name.
   if(imported(op)&&!values.tnName)values.tnName=pp2414.data.find(x=>x.section===legal.section&&x.okpd===legal.okpd)?.tnRules?.find(r=>op.code.startsWith(r.codeDigits))?.tnName??null;
   const required=['name','group','okpd','unitMassKg','hasPackaging',...(imported(op)?['tnName','tnved']:[])];
   add(identity(op.type,op.code,op.name),op,position,values,required.filter(k=>!present(values[k])));
  }else if(imported(op)){
   const children=childOf.get(op.id)??[];
   const packRows=position?.details?.packaging??[];
   if(op.packagingStatus==='none'&&!children.length)continue;
   // Existing package records supply unit attributes; actual operation links establish scope.
   const candidates=children.length?children.map(child=>{
    const ref=child.packagingMaterial?.reference??child.packagingMark??child.code;
    const match=packRows.find(p=>p.group===(child.packagingGroup??child.packagingMaterial?.group)&&p.referenceMarking===ref);
    const childPosition=getNom(child);
    const standalone=childPosition?.details?.pp868Packaging;
    return {pack:match??{group:child.packagingGroup??child.packagingMaterial?.group,materialName:child.packagingMaterial?.name,referenceMarking:ref,actualMarking:child.actualMarkingRaw??child.actualMarking??standalone?.actualMarking,unitMassKg:childPosition?.unitMassKg,pp868:standalone},source:child,position:match?position:childPosition??position,matched:Boolean(match||standalone)};
   }):packRows.length?packRows.map(pack=>({pack,source:op,matched:true,declaredOnly:true})):
    (op.packagingGroup>32||legal?.section===3)?[{pack:{group:op.packagingGroup??legal?.group,materialName:op.packagingMaterial?.name??legal?.name,referenceMarking:op.packagingMark??op.code,actualMarking:op.actualMarkingRaw??op.actualMarking??position?.details?.pp868Packaging?.actualMarking,unitMassKg:position?.unitMassKg,pp868:position?.details?.pp868Packaging},source:op,matched:Boolean(position?.details?.pp868Packaging)}]:[];
   if(!candidates.length){if(op.packagingStatus!=='none')issues.push({operationId:op.id,nomenclatureId:position?.id,reason:'Уточнить наличие упаковки поставки'});continue;}
   for(const {pack,source,matched,declaredOnly,position:directPosition} of candidates){
    const sourcePosition=directPosition??position;
    if(!Number.isInteger(pack.group)||pack.group<33||pack.group>52)continue;
    const p=pack.pp868??{},mark=/^([A-Z-]+)\s*\/?\s*(\d{1,2})$/i.exec(pack.actualMarking??'');
    const material=pack.materialName;
    const values={packPurpose:label(packPurposes,p.packPurpose),packType:label(packTypes,p.packType),materialName:material,
     group:String(pack.group),groupMaterial:pack.materialName,materialLetter:mark?.[1],materialCode:mark?.[2],
     tnName:p.tnName,tnved:p.tnved,packOkpdName:p.packOkpdName,packOkpd:p.packOkpd,standard:p.standard,
     packCharacteristics:label(packCharacteristics,p.packCharacteristics),trademark:p.trademark,bodyMassGrams:p.bodyMassGrams,
     extraElements:p.extraElements,extraMaterial:p.extraMaterial,extraMassGrams:p.extraPresence==='no'?'0':p.extraMassGrams,
     closureType:label(closurePurposes,p.closureType,9),closureName:label(closureNames,p.closureName),closureMassGrams:p.closurePresence==='no'?'0':p.closureMassGrams,
     totalMassGrams:kgToGrams(pack.unitMassKg)};
    const required=['packPurpose','packType','materialName','group','groupMaterial','materialCode','tnName','tnved','packOkpdName','packOkpd','bodyMassGrams','totalMassGrams'];
    if(p.extraPresence==='yes')required.push('extraElements','extraMaterial','extraMassGrams');
    if(p.closurePresence==='yes')required.push('closureType','closureName','closureMassGrams');
    const missing=required.filter(k=>!present(values[k]));
    if(!p.extraPresence)missing.push('extraPresence');
    if(!p.closurePresence)missing.push('closurePresence');
    if(!matched||declaredOnly)issues.push({operationId:source.id,nomenclatureId:sourcePosition?.id,reason:declaredOnly?'Сверить упаковку номенклатуры с фактической поставкой':'Дополнить сведения об упаковке в номенклатуре'});
    if(decimalsEqual([values.bodyMassGrams,values.extraMassGrams,values.closureMassGrams],values.totalMassGrams)===false){
     issues.push({operationId:source.id,nomenclatureId:sourcePosition?.id,reason:'Массы компонентов не совпадают с общей массой единицы упаковки'});
    }
    const key=JSON.stringify([identity(op.type,op.code,op.name),pack.group,pack.materialName,pack.referenceMarking]);
    add(key,op,sourcePosition,values,missing,[source.id]);
   }
  }
 }
 const rows=[...result.values()];
 const sourceIds=[...new Set([...rows.flatMap(r=>r.sourceRefs),...issues.map(i=>i.operationId)])];
 if(!sourceIds.length)return {status:'BLOCKED',reason:'NO_APPLICABLE_INFORMATION'};
 return {status:'STAGING_REPORT_DRAFT',formId,organizationId,year,organization:{id:organizationId,type:organization.type,name:organization.name,signerName:organization.signerName,signerAuthority:organization.signerAuthority},tables:[{...schema,rows}],attachments:[],footnotes:appendix===4?notes4:notes5,sourceIds,issues,source:{edition:'2026-05-30',formEdition:'2024-06-01',url:appendix===4?'https://www.consultant.ru/document/cons_doc_LAW_417028/3e988b92c593e1b1341aa4f0a56158aa7b6e6769/':'https://www.consultant.ru/document/cons_doc_LAW_417028/dcb1d70f1acf101f8654f4f21cccd3173dc9b5d0/'},officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
}
