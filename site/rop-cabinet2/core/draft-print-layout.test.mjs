import test from 'node:test';
import assert from 'node:assert/strict';
import {continuationBands,splitDraftTable} from './draft-print-layout.mjs';
import {PP741_TABLES} from './pp741-report.mjs';
import {PP742_TABLES} from './pp742-report.mjs';
import {PP1990_APP1_TABLES,PP1990_APP2_TABLES,PP1990_APP3_TABLES} from './pp1990-report.mjs';
import {PP750_TABLES} from './pp750-report.mjs';
import {ACT762_COLUMNS} from './act762-report.mjs';
test('every configured statutory continuation band covers every graph once, preserving order',()=>{
 const groups=[...PP741_TABLES.map(t=>['PP741_APP'+t.appendix,t]),...PP742_TABLES.map(t=>['PP742_APP'+t.appendix,t]),...PP750_TABLES.map(t=>['PP750_APP'+t.appendix,t]),...PP1990_APP1_TABLES.map(t=>['PP1990_APP1',t]),...PP1990_APP2_TABLES.map(t=>['PP1990_APP2',t]),...PP1990_APP3_TABLES.map(t=>['PP1990_APP3',t]),['ACT762',{table:1,columns:ACT762_COLUMNS}]];
 for(const [id,t] of groups){
  const rows=[{id:'a',group:1,cells:t.columns.map(c=>({...c,value:String(c.number)}))},{id:'b',group:2,cells:t.columns.map(c=>({...c,value:String(c.number+100)}))}];
  const parts=splitDraftTable(id,{...t,rows});
  assert.deepEqual(parts.flatMap(p=>p.columns.map(c=>c.number)),t.columns.map(c=>c.number));
  assert.deepEqual(parts.flatMap(p=>p.rows[1].cells.map(c=>c.value)),rows[1].cells.map(c=>c.value));
  assert.ok(parts.every(p=>p.rows.map(r=>r.group).join(',')==='1,2'));
 }
 assert.deepEqual(continuationBands('PP741_APP1',1,34),[{from:1,to:14},{from:15,to:30},{from:31,to:34}]);
 assert.throws(()=>continuationBands('PP741_APP1',1,33),/STATUTORY_COLUMN_COUNT_CONFLICT/);
});
