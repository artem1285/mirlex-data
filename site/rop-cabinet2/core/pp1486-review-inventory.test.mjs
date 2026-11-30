import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {export1486ReviewInventory} from './pp1486-review-inventory.mjs';
const load=()=>JSON.parse(readFileSync(new URL('../data/pp1486-forms.staging.json',import.meta.url),'utf8'));

test('real PP1486 matrix exports 20 deterministic pending comparisons without legal approval',()=>{
 const a=export1486ReviewInventory(load());
 const b=export1486ReviewInventory(load());
 assert.deepEqual(a,b);
 assert.equal(a.items.length,20);
 assert.equal(new Set(a.items.map(x=>x.key)).size,20);
 assert.equal(a.legalVerification,'NOT_VERIFIED');
 assert.equal(a.releaseAllowed,false);
 assert.equal(a.awaitingReview,20);
});
test('malformed evidence fails closed in exported inventory',()=>{
 const r=export1486ReviewInventory(load(),[{appendix:1,field:'declarationNumber'}]);
 assert.ok(r.errors.includes('INCOMPLETE_EVIDENCE'));
 assert.equal(r.awaitingReview,20);
 assert.equal(r.releaseAllowed,false);
});
test('malformed matrix exports diagnostics without granting release',()=>{
 const r=export1486ReviewInventory({forms:'invalid'});
 assert.ok(r.errors.includes('INVALID_DATASET'));
 assert.equal(r.items.length,0);
 assert.equal(r.releaseAllowed,false);
});
