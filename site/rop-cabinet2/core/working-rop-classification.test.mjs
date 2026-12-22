import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {workingRopClassification as classify} from './working-rop-classification.mjs';
import {normalizeOperation,normalizePackagingDetails,operationInputError,packagingMaterials} from '../staging/work-account.mjs';

test('PP2414 returns the applicable list position, reporting-year norm and restrictions',()=>{
 const ambiguous={type:'eaeu',code:'6301209000',name:'Одеяло'};
 assert.equal(classify(ambiguous,2026).status,'needs_review');
 const input={...ambiguous,name:'Одеяла (кроме электрических одеял)'};
 const confirmed=classify(input,2026);
 assert.equal(confirmed.status,'listed');
 assert.equal(confirmed.positions[0].group,1);
 assert.equal(confirmed.positions[0].norm,30);
 assert.equal(classify(input,2027).positions[0].norm,40);
 assert.ok(confirmed.positions[0].notes.some(note=>note.number===3&&note.text.includes('электрических')));
 assert.equal(classify({...input,code:'9999999999'},2026).status,'needs_review');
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

test('Imported packaging group 40 preserves aliases and classifies its entire range in each catalog year',()=>{
 const material=packagingMaterials().filter(row=>row.group===40);
 assert.equal(packagingMaterials().length,41);
 assert.equal(material.length,1);
 assert.deepEqual(material[0].codes,['07','7']);
 assert.deepEqual(material[0].ranges,[[8,19]]);
 for(const year of [2026,2027,2028,2029]){
  for(const letter of ['O','OTHER']){
   for(const code of ['07','7',...Array.from({length:12},(_,i)=>String(8+i))]){
    const result=classify({type:'eaeu',name:material[0].name,code:'',packagingMark:letter+'/'+code},year);
    assert.equal(result.status,'listed',letter+'/'+code+' in '+year);
    assert.equal(result.positions[0].group,40);
    assert.equal(result.positions[0].code,letter+'/'+Number(code));
    assert.equal(result.positions[0].packagingMarkingText,'O или OTHER');
    assert.equal(result.positions[0].packagingCodeText,'07 или 7; 8 - 19');
   }
   for(const code of ['6','20']){
    assert.equal(classify({type:'eaeu',name:material[0].name,code:'',packagingMark:letter+'/'+code},year).status,'needs_review');
   }
  }
 }
 assert.equal(classify({type:'eaeu',name:material[0].name,code:'',packagingMark:'O/8'},2025).reason,'PERIOD_UNSUPPORTED');
 for(const [index,material] of packagingMaterials().slice(0,8).entries()){
  const digit=String(Math.max(1,index));
  assert.deepEqual(material.codes,[digit.padStart(2,'0'),digit]);
 }
});

test('Actual packaging marking remains distinct from its normalized lookup value',()=>{
 const operation={type:'eaeu',reportYear:2026,name:'Другие виды пластмассы',packagingMark:'O/07'};
 assert.equal(normalizePackagingDetails({packagingGroup:40,actualMarking:'other 07'},operation),true);
 assert.equal(operation.actualMarking,'OTHER/07');
 assert.equal(operation.actualMarkingRaw,'other 07');
 assert.equal(operation.packagingMaterial.reference,'O/7');
});

test('Imported packaging boundaries distinguish material groups and require evidence',()=>{
 const input={type:'eaeu',name:'Упаковка',code:''};
 for(const year of [2026,2027]){
  for(const stamp of ['O/93','OTHER/94'])
   assert.equal(classify({...input,packagingMark:stamp},year).positions[0].group,44);
  assert.equal(classify({...input,packagingMark:'PP/8'},year).status,'needs_review');
  assert.equal(classify({...input,packagingMark:'O/94',packagingGroup:40},year).reason,'PACKAGING_GROUP_MISMATCH');
  assert.equal(classify(input,year).status,'needs_review');
  for(const stamp of ['PET/01','PETE/1']){
   const ambiguous=classify({...input,name:'Полиэтилентерефталат',packagingMark:stamp},year);
   assert.equal(ambiguous.reason,'AMBIGUOUS_LIST_POSITION');
   assert.deepEqual(ambiguous.positions.map(row=>row.group),[33,34]);
   for(const packagingGroup of [33,34])
    assert.equal(classify({...input,packagingMark:stamp,packagingGroup},year).positions[0].group,packagingGroup);
  }
  assert.equal(classify({...input,type:'packaging',packagingMark:'O/8'},year).reason,'IDENTIFIER_REQUIRED');
 }
});

test('Cabinet predicates track /rop-check v52, including the electric blanket exclusion',async()=>{
 const {generated}=await import('../tools/sync-rop-check.mjs');
 const {readFileSync}=await import('node:fs');
 assert.equal(readFileSync(new URL('./rop-check-predicates.mjs',import.meta.url),'utf8'),generated);
 const input={type:'eaeu',code:'6301100000',name:'Одеяла (кроме электрических одеял)'};
 assert.equal(classify(input,2026).status,'needs_review');
 const electric=classify({...input,name:'Одеяла электрические'},2026);
 assert.equal(electric.status,'listed');
 assert.deepEqual(electric.positions.map(item=>item.name),['Одеяла электрические']);
 assert.equal(classify({...input,code:'8518900000'},2026).status,'not_listed');
});

test('Shared ROP lookup preserves broad candidates, formatting, names and uncertainty',()=>{
  const entry={type:'eaeu',name:'Одежда'};
  for(const [code,groups] of [['6204',[1]],['6301',[1,10]],['63.01',[1,10]]]){
   const result=classify({...entry,code},2026);
   assert.equal(result.status,'needs_review',code);
   assert.deepEqual([...new Set(result.positions.map(item=>item.group))],groups);
  }
  const laptop={type:'eaeu',name:'Ноутбук',code:'8471300000'};
  const result=classify(laptop,2026);
  assert.deepEqual(classify({...laptop,code:'8471 30 000 0'},2026),result);
  assert.ok(result.positions.length>0&&result.positions.every(item=>item.group===10));
  assert.equal(classify({type:'production',name:'Неопознанная позиция',code:'63.01'},2026).status,'needs_review');
  const named=classify({type:'production',name:'Одеяла',code:''},2026);
  assert.equal(named.status,'needs_review');
  assert.ok(named.positions.some(item=>item.group===1));
  assert.equal(classify({type:'eaeu',name:'Упаковка',code:'PP / 05'},2026).positions[0].group,38);
  assert.equal(classify({type:'production',name:'Неопознанная позиция',code:'99.99.99.999'},2026).status,'needs_review');
 });
