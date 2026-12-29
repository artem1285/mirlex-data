// Amendment to the single authoritative catalogue, PP RF 23.12.2026 No. 1782.
// The base dataset remains the historical record for 2026.
export const amendment1782=Object.freeze({
 effectiveFrom:'2027-01-01',number:1782,
 source:'https://publication.pravo.gov.ru/document/0001202612230037',
 textSource:'https://www.alta.ru/tamdoc/26ps1782/'
});
const effective=year=>Number(year)>=2027;
export const excluded1782=row=>row?.section===1&&row.group===10&&row.okpd==='25.21.12';
export const active2414Row=(row,year)=>!effective(year)||!excluded1782(row);
export const pallet1782=(row,year)=>effective(year)&&row?.section===2&&row.group===17&&['16.24.11.110','16.24.11.190'].includes(row.okpd);
export function footnote2414(number,text,year){
 if(number===10&&effective(year))return text+' С 01.01.2027 для импортируемых деревянных паллет, поддонов и прочих погрузочных щитов из 4415 20 применяются соответствующие позиции группы № 17 раздела II (ПП № 1782).';
 return text;
}
