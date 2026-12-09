import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {workingRopClassification as classify} from './working-rop-classification.mjs';
import {normalizeOperation,operationInputError} from '../staging/work-account.mjs';

test('PP2414 returns the applicable list position, reporting-year norm and restrictions',()=>{
 const ambiguous={type:'eaeu',code:'6301100000',name:'Одеяло'};
 assert.equal(classify(ambiguous,2026).status,'needs_review');
 const input={...ambiguous,name:'Одеяла (кроме электрических одеял)'};
 const confirmed=classify(input,2026);
 assert.equal(confirmed.status,'listed');
 assert.equal(confirmed.positions[0].group,1);
 assert.equal(confirmed.positions[0].norm,30);
 assert.equal(classify(input,2027).positions[0].norm,40);
 assert.ok(confirmed.positions[0].notes.some(note=>note.number===3&&note.text.includes('электрических')));
 assert.equal(classify({...input,code:'9999999999'},2026).status,'not_listed');
 assert.equal(classify({...input,code:'6301'},2026).status,'needs_review');
 assert.equal(classify({...input,code:'',packagingMark:'PP/5'},2026).positions[0].section,3);
});

test('Journal validation keeps original names and separates product codes from packaging marks',()=>{
 const profile={activities:['production','eaeu'],flags:[]};
 const entry={type:'production',date:'2026-03-01',reference:'Накладная',name:'Одеяло для склада',code:'13.92.11.110',quantity:'100'};
 const normalized=normalizeOperation(entry,profile,2026);
 assert.equal(normalized.name,entry.name);
 assert.equal(normalized.ropStatus,'listed');
 assert.notEqual(classify(normalized,2026).positions[0].name,normalized.name);
 assert.match(operationInputError({...entry,type:'eaeu',code:'6301'},profile,2026),/десяти цифр/);
 const packaging=normalizeOperation({...entry,type:'eaeu',code:'',packagingMark:'PP/5'},profile,2026);
 assert.equal(packaging.code,'');
 assert.equal(packaging.packagingMark,'PP/5');
});
