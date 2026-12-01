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
