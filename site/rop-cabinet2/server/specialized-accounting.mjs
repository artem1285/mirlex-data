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
 const get=regexp=>paragraphs.map(line=>regexp.exec(line)?.[1]?.trim()).find(Boolean)??'';
 return {paragraphs,rows,acceptedKg:format(accepted),productKg:format(products),
  fields:{actNumber:get(/акт[^№]{0,80}№\s*([^\s,]+)/iu),
   actDate:get(/(?:дата акта|дата составления)\s*[:–-]?\s*(\d{4}-\d{2}-\d{2})/iu)}};
}
