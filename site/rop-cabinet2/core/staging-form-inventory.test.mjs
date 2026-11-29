import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectStagingFormInventory} from './staging-form-inventory.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../data/'+p,import.meta.url),'utf8'));
const docs=[
{id:'PP1486',data:read('pp1486-forms.staging.json')},
{id:'PP1991_ROP',data:read('pp1991-rop-form.staging.json')},
{id:'PP1991_SHARE',data:read('pp1991-share-form.v2026-09-01.json')}
];
test('real tracked staging form inventory cannot authorize release',()=>{
 const result=inspectStagingFormInventory(docs);
 assert.equal(result.ready,false);
 assert.equal(result.forms.length,7);
 assert.deepEqual(result.forms.filter(f=>f.id==='PP1486').map(f=>f.fieldCount),[7,7,6]);
 assert.equal(result.forms.find(f=>f.id==='PP1991_ROP'&&f.part==='sectionII').fieldCount,16);
 assert.equal(result.forms.find(f=>f.id==='PP1991_SHARE'&&f.part==='sectionII').fieldCount,14);
 assert.equal(result.issues.length,0);
 assert.ok(result.releaseBlockers.includes('OFFICIAL_FOOTNOTES_NOT_RECONCILED'));
});
test('duplicate machine field in tracked appendix is detected',()=>{
 const copy=structuredClone(docs);
 copy[0].data.forms[0].fields[1]=copy[0].data.forms[0].fields[0];
 assert.ok(inspectStagingFormInventory(copy).issues.some(x=>x.includes('DUPLICATE_FIELDS')));
});
test('missing section column is detected without claiming legal completeness',()=>{
 const copy=structuredClone(docs);
 copy[1].data.sectionII[1].column=5;
 assert.ok(inspectStagingFormInventory(copy).issues.some(x=>x.includes('COLUMN_ORDER')));
});
test('duplicate document identity and missing inventory fail closed',()=>{
 assert.ok(inspectStagingFormInventory([...docs,docs[0]]).issues.includes('DUPLICATE_OR_INVALID_DOCUMENT_ID'));
 assert.equal(inspectStagingFormInventory([]).ready,false);
});
test('invalid document and absent sections fail closed',()=>{
 const result=inspectStagingFormInventory([{id:'broken',data:{status:'STAGING'}}]);
 assert.ok(result.issues.includes('broken:MISSING_PARTS'));
});

test('duplicate appendix identifiers cannot silently masquerade as complete forms',()=>{
 const copy=structuredClone(docs);
 copy[0].data.forms[1].appendix=copy[0].data.forms[0].appendix;
 assert.ok(inspectStagingFormInventory(copy).issues.includes('PP1486:DUPLICATE_OR_INVALID_PART'));
});
test('invalid appendix identifiers are rejected',()=>{
 const copy=structuredClone(docs);
 copy[0].data.forms[0].appendix='../../unexpected';
 assert.ok(inspectStagingFormInventory(copy).issues.includes('PP1486:INVALID_APPENDIX_ID'));
});

test('malformed appendix rows fail closed without throwing',()=>{
 const copy=structuredClone(docs);
 copy[0].data.forms[0].fields=null;
 const result=inspectStagingFormInventory(copy);
 assert.equal(result.ready,false);
 assert.ok(result.issues.some(x=>x.includes('INVALID_PART_ROWS')));
});
test('malformed section rows fail closed without throwing',()=>{
 const copy=structuredClone(docs);
 copy[1].data.sectionII=[null];
 const result=inspectStagingFormInventory(copy);
 assert.equal(result.ready,false);
 assert.ok(result.issues.some(x=>x.includes('INVALID_FIELDS')));
});

test('null and primitive appendix entries produce diagnostics, never exceptions',()=>{
 for (const invalid of [null, 7, 'bad', []]) {
  const copy=structuredClone(docs);
  copy[0].data.forms[0]=invalid;
  const result=inspectStagingFormInventory(copy);
  assert.equal(result.ready,false);
  assert.ok(result.issues.includes('PP1486:INVALID_APPENDIX_ID'));
  assert.ok(result.issues.some(x=>x.includes('INVALID_PART_ROWS')));
 }
});

test('tracked appendix omission is diagnosed even when other appendices remain',()=>{
 const copy=structuredClone(docs);
 copy[0].data.forms=copy[0].data.forms.filter(f=>f.appendix!==2);
 const result=inspectStagingFormInventory(copy);
 assert.ok(result.issues.includes('PP1486:MISSING_EXPECTED_PART:appendix_2'));
 assert.equal(result.ready,false);
});
test('tracked separate share procedure omission is diagnosed',()=>{
 const copy=structuredClone(docs);
 delete copy[2].data.extractAppendix2;
 const result=inspectStagingFormInventory(copy);
 assert.ok(result.issues.includes('PP1991_SHARE:MISSING_EXPECTED_PART:extractAppendix2'));
 assert.equal(result.ready,false);
});


test('present but malformed share section is reported rather than silently omitted',()=>{
 for (const invalid of [null, 17, {}, 'bad']) {
  const copy=structuredClone(docs);
  copy[2].data.extractAppendix2=invalid;
  const result=inspectStagingFormInventory(copy);
  assert.equal(result.ready,false);
  assert.ok(result.issues.some(x=>x.includes('PP1991_SHARE:extractAppendix2:INVALID_PART_ROWS')));
  assert.ok(!result.issues.includes('PP1991_SHARE:MISSING_EXPECTED_PART:extractAppendix2'));
 }
});
