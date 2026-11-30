// Logical obligation row plus detail lines: shared totals appear once.
// Used for PP742 multiple recyclers and PP1990 multiple security instruments.
export function expandReportRows(table){
 if(!Array.isArray(table?.columns)||!Array.isArray(table.rows))throw Error('TABLE_SHAPE');
 const keys=new Set(table.columns.map(c=>c.key)),ids=new Set(),out=[];
 for(const r of table.rows){
  if(!r||typeof r.id!=='string'||ids.has(r.id)||!Array.isArray(r.cells)||r.cells.length!==table.columns.length||r.cells.some((c,i)=>c.key!==table.columns[i].key||c.number!==table.columns[i].number))throw Error('ROW_SHAPE');
  ids.add(r.id);out.push(r);
  if(r.continuationRows===undefined)continue;
  if(!Array.isArray(r.continuationRows))throw Error('CONTINUATION_SHAPE');
  for(const d of r.continuationRows){
   const id=r.id+':'+d?.id;
   if(!d||typeof d.id!=='string'||ids.has(id)||!d.values||typeof d.values!=='object'||Array.isArray(d.values)||Object.keys(d.values).some(k=>!keys.has(k))||Object.values(d.values).some(v=>v!==null&&typeof v!=='string'&&typeof v!=='number'))throw Error('CONTINUATION_SHAPE');
   ids.add(id);out.push({id,group:r.group,continuationOf:r.id,cells:table.columns.map(c=>({...c,value:Object.hasOwn(d.values,c.key)?d.values[c.key]:null}))});
  }
 }
 return out;
}
