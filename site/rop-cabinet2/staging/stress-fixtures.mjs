export const seed=0x5ca1ab1e;
export function random(initial=seed){
 let state=initial;
 return limit=>{
  state^=state<<13;state^=state>>>17;state^=state<<5;
  return (state>>>0)%limit;
 };
}
export const profileDetails={inn:'0199999992',kpp:'987654321',ogrn:'1260199999993',address:'Тестовый офис',
 preparerName:'Эколог',legalForm:'ООО',registrationDocument:'Лист записи',okved:'13.92',
 okato:'12345678',oktmo:'12345678',phone:'+70000000000',preparerPosition:'Эколог'};
export const profile={...profileDetails,id:'stress-org',type:'legal',name:'ООО Изолированные испытания',roles:['producer','importer']};
const products={
 production:['13.92.11.110','Одеяла (кроме электрических одеял)'],
 packaging:['16.24.11.110','Поддоны деревянные'],
 eaeu:['6301100000','Одеяла (кроме электрических одеял)'],
 nonEaeu:['6103490001','Брюки мужские или для мальчиков трикотажные или вязаные']
};
export const roles=Object.keys(products);
const rates={2026:[20250n,3808n],2027:[21060n,3960n]};
export function row(id,type,quantity,year=2026){
 const [code,name]=products[type]??['',type];
 return {id:String(id),type,date:year+'-02-01',name,code,quantity:String(quantity),reference:'Источник '+id,reportYear:year};
}
export function generate(next,year,limit=15,onStep){
 const entries=[];
 for(let step=0,n=2+next(limit);step<n;step++){
  if(entries.length&&next(5)===0){
   const index=next(entries.length);
   if(next(2))entries[index]={...entries[index],quantity:String(1+next(10000))};
   else entries.splice(index,1);
  }else{
   const type=[...roles,'export','secondary','recycling','payment'][next(8)];
   entries.push(row(step,type,1+next(10000),year));
  }
  onStep?.(entries,step);
 }
 return entries;
}
// Independent oracle for four fixed catalog positions from published 2026/27 fixtures.
// Money is expressed in a thousandth of a kopeck until the final rounding.
export function expected(entries,year){
 let gross=0n,required=0n,general=0n,experimental=0n;
 for(const type of roles){
  const kg=entries.filter(item=>item.type===type).reduce((s,item)=>s+BigInt(item.quantity),0n);
  gross+=kg;
  const packaging=type==='packaging';
  const need=kg*BigInt(packaging?(year===2026?75:100):(year===2026?30:40));
  const rate=rates[year][Number(packaging)];
  required+=need;
  const amount=type==='nonEaeu'?need*rate:((need+50n)/100n)*rate*100n;
  if(type==='nonEaeu')experimental+=amount;else general+=amount;
 }
 return {gross:String(gross),required:Number(required)/100,fee:gross?String((general+500n)/1000n+(experimental+500n)/1000n):null,general,experimental};
}
