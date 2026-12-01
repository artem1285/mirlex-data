import test from 'node:test';
import assert from 'node:assert/strict';
import {aggregateImportSourceLines} from './import-source-aggregation.mjs';
const a={organizationId:'org',year:2028,documentId:'doc1',lineId:'line1',rowId:'r1',massKg:'1.125',ownershipVerified:true,sourceVerified:true};
test('exact source mass aggregation and document provenance',()=>{
 const x=aggregateImportSourceLines({organizationId:'org',year:2028,lines:[a,{...a,lineId:'line2',massKg:'2.875'},{...a,documentId:'doc2',lineId:'line3',rowId:'r2',massKg:'0.001'}]});
 assert.deepEqual(x.map(v=>v.grossKg),['4','0.001']);
 assert.deepEqual(x[0].documentIds,['doc1']);
 assert.equal(x[0].officialEvidenceVerified,false);
});
test('reject duplicate line, foreign organization, unverified ownership and excess precision',()=>{
 const run=lines=>aggregateImportSourceLines({organizationId:'org',year:2028,lines});
 assert.throws(()=>run([a,a]),/DUPLICATE_SOURCE_LINE/);
 assert.throws(()=>run([{...a,organizationId:'other'}]),/UNVERIFIED_SOURCE_LINE/);
 assert.throws(()=>run([{...a,ownershipVerified:false}]),/UNVERIFIED_SOURCE_LINE/);
 assert.throws(()=>run([{...a,massKg:'1.0001'}]),/INVALID_SOURCE_MASS/);
 assert.throws(()=>run([{...a,massKg:'-1'}]),/INVALID_SOURCE_MASS/);
 assert.throws(()=>aggregateImportSourceLines({organizationId:'org',year:2027,lines:[a]}),/INVALID_SOURCE_CONTEXT/);
});

test('composite document and line IDs cannot collide at delimiter boundaries',()=>{
 const lines=[
  {...a,documentId:'doc:part',lineId:'line',rowId:'r1',massKg:'1'},
  {...a,documentId:'doc',lineId:'part:line',rowId:'r2',massKg:'2'}
 ];
 const x=aggregateImportSourceLines({organizationId:'org',year:2028,lines});
 assert.deepEqual(x.map(v=>v.grossKg),['1','2']);
 assert.deepEqual(x.map(v=>v.documentIds),[['doc:part'],['doc']]);
 assert.throws(()=>aggregateImportSourceLines({organizationId:'org',year:2028,lines:[lines[0],lines[0]]}),/DUPLICATE_SOURCE_LINE/);
});

test('decimal mass parser accepts kilograms with up to three decimals and rejects literal regex escapes',()=>{
 const run=massKg=>aggregateImportSourceLines({organizationId:'org',year:2028,lines:[{...a,massKg}]});
 assert.equal(run('0')[0].grossKg,'0');
 assert.equal(run('12.3')[0].grossKg,'12.3');
 assert.equal(run('12.030')[0].grossKg,'12.03');
 assert.throws(()=>run('12\\d3'),/INVALID_SOURCE_MASS/);
 assert.throws(()=>run('12,3'),/INVALID_SOURCE_MASS/);
 assert.throws(()=>run('12x3'),/INVALID_SOURCE_MASS/);
});

test('reject excessively long source masses before BigInt aggregation',()=>{
 const run=massKg=>aggregateImportSourceLines({organizationId:'org',year:2028,lines:[{...a,massKg}]});
 assert.equal(run('99999999999999999999')[0].grossKg,'99999999999999999999');
 assert.throws(()=>run('100000000000000000000'),/INVALID_SOURCE_MASS/);
 assert.throws(()=>run('0.'+'1'.repeat(10000)),/INVALID_SOURCE_MASS/);
});
