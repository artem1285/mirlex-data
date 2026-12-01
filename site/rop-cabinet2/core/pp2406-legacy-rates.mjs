import {readFileSync} from 'node:fs';

const archive=JSON.parse(readFileSync(new URL('../data/pp2406-legacy-rates.json',import.meta.url),'utf8'));

// A new group can contain several former rate groups. Goods require an
// independently verified OKPD 2 cross-reference; never default by group.
export function historic2024Rate({group,table,okpd,classificationVerified}={}){
 const row=classificationVerified===true&&Number.isInteger(group)&&(
  table===1?archive.goods[group+':'+okpd]:table===2?archive.packaging[group]:null);
 if(!row)return {status:'BLOCKED',reason:'HISTORICAL_RATE_MAPPING_REQUIRED'};
 return {status:'STAGING_RATE',year:2024,group,baseRubPerTonne:row[0],coefficient:row[1],
  rateRubPerTonne:row[0]*row[1],revision:'2406-284-2024',source:archive.source};
}
