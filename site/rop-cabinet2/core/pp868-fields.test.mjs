import test from 'node:test';
import assert from 'node:assert/strict';
import {normalize868Details,packTypes,packCharacteristics,closureNames} from './pp868-fields.mjs';
test('Manual 29.12 item 2.8c optional PP868 fields and exact unit mass',()=>{
 assert.deepEqual([packTypes.length,packCharacteristics.length,closureNames.length],[33,7,14]);
 const pack={packPurpose:'2',packType:'14',packCharacteristics:'1',bodyMassGrams:'0,123456789',extraPresence:'no',extraMassGrams:'10',closurePresence:'yes',closureType:'11',closureName:'2',closureMassGrams:'0.012345678'};
 assert.deepEqual(normalize868Details(pack,{kind:'packaging',group:33}),{packPurpose:'2',packType:'14',packCharacteristics:'1',bodyMassGrams:'0.123456789',extraPresence:'no',closurePresence:'yes',closureType:'11',closureName:'2',closureMassGrams:'0.012345678'});
 assert.equal(normalize868Details(pack,{kind:'packaging',group:45}),null);
 assert.equal(normalize868Details({...pack,packType:'34'},{kind:'packaging',group:33}),null);
 assert.deepEqual(normalize868Details({standard:'ГОСТ 123',trademark:'МАРКА',alternateCode:'26.20.17.110',hasPackaging:'no'},{kind:'product',type:'eaeu'}),{standard:'ГОСТ 123',trademark:'МАРКА',alternateCode:'26.20.17.110',hasPackaging:'no'});
 assert.equal(normalize868Details({standard:'ГОСТ 123',bodyMassGrams:'123'},{kind:'product',type:'eaeu'}),null);
});
