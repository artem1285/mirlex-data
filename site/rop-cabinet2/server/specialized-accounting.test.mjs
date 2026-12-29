import test from 'node:test';
import assert from 'node:assert/strict';
import {actWordPreview,exportSpecializedLedger} from './specialized-accounting.mjs';
test('Word table preview keeps input and output grams separate',()=>{
 const incoming=['548,865','9409,435','8,175','0,297','0,407','32,099','0,722'];
 const output=['6,540','13,959','0,310','7999,720'];
 const rows=incoming.map((kg,i)=>['Отход','43412004514','4','10',kg,output[i]?'Продукт':'',
  output[i]?'20.16.51.110':'','',output[i]??'','','',''].join('\u0007'));
 rows.splice(3,0,'Продолжение таблицы');
 const result=actWordPreview(['Акт № U-10','Дата акта: 2026-03-01',...rows].join('\n'));
 assert.equal(result.acceptedKg,'10000,000');
 assert.equal(result.productKg,'8020,529');
 assert.deepEqual(result.fields,{actNumber:'U-10',actDate:'2026-03-01'});
 assert.equal(result.rows.length,7);
});
test('Word preview normalizes Russian dates and withholds conflicting act identity',()=>{
 const draft=actWordPreview('Акт утилизации № И-45\nДата акта: 29.02.2024\nДата составления: 2024-02-29');
 assert.deepEqual(draft.fields,{actNumber:'И-45',actDate:'2024-02-29'});
 assert.deepEqual(draft.warnings,[]);
 const conflicting=actWordPreview('Акт № И-45\nАкт № И-46\nДата акта: 29.02.2025\nДата составления: 2025-03-01');
 assert.deepEqual(conflicting.fields,{actNumber:'',actDate:''});
 assert.equal(conflicting.warnings.length,3);
});
test('Specialized ledger exports an XLSX archive',()=>{
 assert.equal(exportSpecializedLedger([{type:'payment',quantity:'12.34'}]).subarray(0,2).toString(),'PK');
});
