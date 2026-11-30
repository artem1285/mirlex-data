import test from 'node:test';
import assert from 'node:assert/strict';
import {xmlSafeText} from './prepared-report-export.mjs';

test('export accepts Russian text, tabs, line breaks and valid supplementary Unicode',()=>{
 assert.equal(xmlSafeText('Акт № 762\tстрока\n📄'),'Акт № 762\tстрока\n📄');
});
test('export rejects invalid XML controls and lone UTF-16 surrogates',()=>{
 for(const bad of ['\u0000','\u0001','\u000B','\u001F','\uFFFE','\uFFFF','\uD800','\uDC00','Акт\uD800номер']){
  assert.throws(()=>xmlSafeText(bad));
 }
});
