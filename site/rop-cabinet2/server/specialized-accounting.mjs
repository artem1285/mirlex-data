import {draftXlsx} from '../core/draft-xlsx.mjs';

export const specializedTypes={
 supply:['production','packaging','eaeu','nonEaeu'],
 recycling:['recycling'],payment:['payment'],export:['export']
};

export function exportSpecializedLedger(operations){
 return draftXlsx([{name:'Операции',rows:[
  ['Вид операции','Дата','Наименование','Код','Количество','Документ','Строка первичного документа',
   'Маркировка упаковки','Отчётный год','Статус','Категория вывоза','Страна назначения','Третье лицо'],
  ...operations.map(op=>[op.type,op.date,op.name,op.code,op.quantity,op.reference,op.sourceLine??'',
   op.packagingMark??'',String(op.reportYear??''),op.archived?'Архив':'Действующая',
   op.exportKind??'',op.destinationCountry??'',op.exportThirdParty??''])
 ]}]);
}

export function actWordPreview(text){
 const grams=value=>{
  const match=/^(\d+)(?:[,.](\d{1,3}))?$/.exec(value.replace(/[\s\u00a0\u202f]/g,''));
  return match?BigInt(match[1])*1000n+BigInt((match[2]??'').padEnd(3,'0')):null;
 };
 const format=value=>String(value/1000n)+','+String(value%1000n).padStart(3,'0');
 let accepted=0n,products=0n;
 const rows=[],paragraphs=[];
 for(const raw of text.split(/\r?\n/)){
  const cells=raw.split(raw.includes('\u0007')?'\u0007':'\t').map(cell=>cell.trim());
  if(cells.length===1){if(cells[0])paragraphs.push(cells[0]);continue;}
  rows.push(cells);
  // Only an intact twelve-column row of the statutory table contributes to the preview sum.
  if(cells.length!==12)continue;
  const code=/^(?:\d{11}|\d{2}\.\d{2}(?:\.\d{2,3}){1,4})$/;
  const input=/^\d{1,2}$/.test(cells[3])&&code.test(cells[1])?grams(cells[4]):null;
  const product=code.test(cells[6])?grams(cells[8]):null;
  if(input!==null)accepted+=input;
  if(product!==null)products+=product;
 }
 const candidates=regexp=>paragraphs.map(line=>regexp.exec(line)?.[1]?.trim()).filter(Boolean);
 const numbers=[...new Set(candidates(/^акт[^№]{0,80}№\s*([^\s,]+)/iu))];
 const dateTexts=candidates(/^(?:дата акта|дата составления)\s*[:–-]?\s*(\d{4}-\d{2}-\d{2}|\d{2}\.\d{2}\.\d{4})(?![\d.-])/iu);
 const dates=[...new Set(dateTexts.map(value=>{
  const iso=value.includes('.')?value.split('.').reverse().join('-'):value;
  const date=new Date(iso+'T00:00:00Z');
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===iso?iso:null;
 }))];
 const warnings=[];
 if(numbers.length>1)warnings.push('В документе указаны разные номера акта.');
 if(dates.length>1)warnings.push('В документе указаны разные даты акта.');
 if(dates.includes(null))warnings.push('Проверьте календарную дату акта.');
 return {paragraphs,rows,acceptedKg:format(accepted),productKg:format(products),warnings,
  fields:{actNumber:numbers.length===1?numbers[0]:'',actDate:dates.length===1?dates[0]??'':''}};
}
