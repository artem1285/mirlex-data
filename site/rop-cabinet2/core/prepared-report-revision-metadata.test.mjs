import test from 'node:test';
import assert from 'node:assert/strict';
import {exportRevisionMetadata} from './prepared-report-export.mjs';

const a='a'.repeat(64),b='b'.repeat(64);
test('revision metadata embeds version and immutable digest for draft exports',()=>{
 const rows=exportRevisionMetadata({version:2,digest:a,previousDigest:b});
 assert.deepEqual(rows,[['Редакция','2'],['Контрольная сумма SHA-256',a],['Предыдущая редакция SHA-256',b],['Статус','Черновик — не для подачи']]);
 assert.equal(exportRevisionMetadata({version:1,digest:a,previousDigest:null})[2][1],'Первая редакция');
});
test('revision metadata fails closed on malformed digest or version',()=>{
 for(const r of [{version:0,digest:a,previousDigest:null},{version:1,digest:'fake',previousDigest:null},{version:2,digest:a,previousDigest:'bad'},{version:1,digest:a,previousDigest:undefined}]){
  assert.throws(()=>exportRevisionMetadata(r),/INVALID_REVISION_METADATA/);
 }
});
