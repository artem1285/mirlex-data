// Continuation bands transcribed from supplied statutory forms, with PP742
// checked against RPN consolidated edition 30.05.2026. This is a draft print
// layout, not a certification of exact typography or official submission format.
const bands=Object.freeze({
 PP868_APP4:{1:[12,22]},PP868_APP5:{1:[9]},
 PP741_APP1:{1:[14,30,34],2:[15]},PP741_APP2:{1:[8],2:[10]},
 PP742_APP1:{1:[15,20],2:[14,23,28],3:[16,21]},PP742_APP2:{1:[9,19,28,33],2:[14,23,28]},
 PP1990_APP1:{1:[11],2:[13,16],3:[12]},PP1990_APP2:{1:[12],2:[14]},PP1990_APP3:{1:[15,32],2:[14,27]},
 PP750_APP2:{1:[11,25],2:[13,20]},PP750_APP3:{1:[14,19],2:[16,21]},
 ACT762:{1:[5,9,12]}
});
export function continuationBands(formId,table,width){
 if(!Number.isInteger(width)||width<1||width>16384)throw Error('INVALID_COLUMN_WIDTH');
 const ends=bands[formId]?.[table]??[width];
 if(ends.at(-1)!==width)throw Error('STATUTORY_COLUMN_COUNT_CONFLICT');
 let previous=0;
 return ends.map(end=>{if(!Number.isInteger(end)||end<=previous)throw Error('INVALID_CONTINUATION_BAND');const part={from:previous+1,to:end};previous=end;return part;});
}
export function splitDraftTable(formId,table){
 const columns=table.columns,rows=table.rows;
 if(!Array.isArray(columns)||!Array.isArray(rows)||columns.some((c,i)=>c.number!==i+1))throw Error('COLUMN_SHAPE');
 return continuationBands(formId,formId==='ACT762'?1:table.table??1,columns.length).map(({from,to})=>{
  const selected=columns.slice(from-1,to);
  return {from,to,columns:selected,rows:rows.map(r=>{
   if(!Array.isArray(r.cells)||r.cells.length!==columns.length||r.cells.some((c,i)=>c.number!==columns[i].number||c.key!==columns[i].key))throw Error('ROW_SHAPE');
   return {id:r.id,group:r.group??null,groupTitle:r.groupTitle,cells:r.cells.slice(from-1,to)};
  })};
 });
}
