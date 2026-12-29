import test from 'node:test';
import assert from 'node:assert/strict';
import base from '../data/pp2394-original.staging.json' with {type:'json'};
import {amend2394Rows} from './pp2394-2027.mjs';
import {search2394} from './pp2394-search.mjs';
test('2394 statutory 2027 delta keeps previous edition and remains candidate-only',()=>{
 const rows=amend2394Rows(base.rows);
 assert.equal(rows.length,975);
 const q=(group,kind,code,date='2027-01-01')=>search2394(base,{group,kind,code,legalEventDate:date,legalEventVerified:true});
 assert.equal(q(7,'product','20.16.10.114').matches.filter(r=>r.match==='exact').length,1);
 assert.equal(q(7,'product','20.16.10.115').matches.filter(r=>r.match==='exact').length,0);
 assert.equal(q(7,'product','20.16.10.115','2026-12-31').matches.filter(r=>r.match==='exact').length,1);
 for(const g of [5,6])for(const [k,c] of [['secondary','19.20.23.130'],['product','19.20.21'],['product','19.20.25']])assert.equal(q(g,k,c).matches.length,1);
 for(const g of [7,20,21])assert.equal(q(g,'product','13.10.31.110').matches.length,1);
 for(const g of [17,22,23,24,25,26,27,32,35,36,37,38,39,40,41,42,43,44,48,52]){
  assert.equal(q(g,'product','22.23.19').matches.filter(r=>r.code==='22.23.19').length,1);
  assert.equal(q(g,'product','22.23.19.190').matches.filter(r=>r.code==='22.23.19').length,0);
 }
 for(const g of [7,16])for(const c of ['22.21.9.100','22.22.9','22.23.9','22.29.29.190','22.29.9'])assert.equal(q(g,'product',c).matches.filter(r=>r.code==='22.2').length,0);
 for(const [g,k] of [[10,'product'],[14,'product'],[15,'product'],[31,'secondary'],[47,'secondary']])assert.equal(q(g,k,'38.32.22.110').matches.length,1);
 assert.equal(q(11,'product','20.12.19.110').matches[0].scope,'Только оксид кадмия');
 assert.equal(q(10,'product','38.32.22.110').matches[0].headerFootnotes[0],'9');
 assert.equal(q(7,'product','20.16.10.114').publicationAllowed,false);
 assert.equal(q(7,'product','20.16.10.114').legalEligibility,null);
 assert.equal(q(7,'product','20.16.10.114','2030-01-01').status,'BLOCKED');
});
