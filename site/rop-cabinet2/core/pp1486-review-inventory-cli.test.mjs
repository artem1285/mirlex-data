import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {render1486Inventory} from './pp1486-review-inventory-cli.mjs';
const fixture=readFileSync(new URL('../data/pp1486-forms.staging.json',import.meta.url),'utf8');
test('offline CLI prints deterministic non-authoritative inventory from actual fixture',()=>{
 const cli=new URL('./pp1486-review-inventory-cli.mjs',import.meta.url);
 const r=spawnSync(process.execPath,[cli.pathname],{encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
 assert.equal(r.stdout,render1486Inventory(fixture));
 const out=JSON.parse(r.stdout);
 assert.equal(out.items.length,20);
 assert.equal(out.releaseAllowed,false);
 assert.equal(out.legalVerification,'NOT_VERIFIED');
});
test('offline CLI rejects arguments without exporting a misleading inventory',()=>{
 const cli=new URL('./pp1486-review-inventory-cli.mjs',import.meta.url);
 const r=spawnSync(process.execPath,[cli.pathname,'unexpected'],{encoding:'utf8'});
 assert.equal(r.status,2);
 assert.equal(r.stdout,'');
});
test('invalid JSON cannot be exported as a verified inventory',()=>{
 assert.throws(()=>render1486Inventory('{broken'));
});
