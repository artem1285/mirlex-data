// Candidate-only amendments to the original 971 coded rows. No release or credit authority.
// PP 370 (02.04.2026), PP 1525 (16.11.2026), both effective 01.01.2027.
// https://www.consultant.ru/document/cons_doc_LAW_530734/ae553ae72b414e416b31e3f37a89196a96742a1a/
// https://www.alta.ru/tamdoc/26ps1525/
export function amend2394Rows(base){
 const rows=base.map(row=>({...row}));
 const find=(g,k,c,name)=>{const a=rows.filter(r=>r.group===g&&r.kind===k&&r.codeRaw===c&&(!name||r.name===name));if(a.length!==1)throw Error('2394 amendment anchor: '+[g,k,c,name].join('/'));return a[0];};
 const patch=(g,k,c,changes,name)=>Object.assign(find(g,k,c,name),changes);
 const append=(group,kind,codeRaw,name,point)=>{
  if(rows.some(r=>r.group===group&&r.kind===kind&&r.codeRaw===codeRaw))throw Error('2394 duplicate addition');
  rows.push({group,kind,codeRaw,name,amendment:'1525:'+point});
 };
 for(const g of [7,16])patch(g,'product','20.16.10.115',{codeRaw:'20.16.10.114',amendment:'370'});
 for(const g of [11,13])patch(g,'product','24.12.13.260',{codeRaw:'20.12.19.110',name:'Оксиды прочих металлов',footnotes:['10(1)'],scope:'Только оксид кадмия',amendment:'370'});
 patch(12,'product','24.43.11',{name:'Свинец необработанный',amendment:'370'});
 patch(17,'product','16.24.11.110',{name:'Поддоны деревянные, включая поддоны с бортами',amendment:'370'});
 for(const g of [17,22,23,24,25,26,27,32,35,36,37,38,39,40,41,42,43,44,48,52])
  patch(g,'product','22.23.19.000',{codeRaw:'22.23.19',footnotes:['16'],excludedCodes:['22.23.19.190'],amendment:'370'});
 for(const g of [5,6]){
  append(g,'secondary','19.20.23.130','Жидкий продукт пиролиза от переработки отходов шин',g===5?1:2);
  append(g,'product','19.20.21','Топливо моторное, включая автомобильный и авиационный бензин',g===5?1:2);
  append(g,'product','19.20.25','Топливо реактивное керосинового типа',g===5?1:2);
 }
 for(const g of [7,16,25,38])patch(g,'product','20.16.51.119',{footnotes:['6'],amendment:'1525'});
 for(const g of [7,16])patch(g,'product','22.2',{footnotes:['6(1)'],excludedCodes:['22.21.9','22.22.9','22.23.9','22.29.29.190','22.29.9'],amendment:'1525'});
 for(const [g,p] of [[7,3],[20,8],[21,9]])append(g,'product','13.10.31.110','Волокна полиэфирные, подготовленные для прядения',p);
 for(const [g,k] of [[10,'product'],[14,'product'],[15,'product'],[31,'secondary'],[47,'secondary']]){
  patch(g,k,'38.32.22.110',{footnotes:[],amendment:'1525'},'Лом и отходы стальные');
  rows.splice(rows.indexOf(find(g,k,'38.32.22.110','Сырье вторичное стальное')),1);
 }
 for(const row of rows.filter(r=>r.group===10&&r.kind==='product'))row.headerFootnotes=['9'];
 return rows;
}
