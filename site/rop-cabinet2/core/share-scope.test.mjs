import test from 'node:test';
import assert from 'node:assert/strict';
import stimulated from '../data/2094r-products.staging.json' with {type:'json'};
import {shareScopeCandidates,procurement1224} from './pp1991-report.mjs';
test('Manual 29.12 item 3.8 2094-r separate from mandatory share and procurement types',()=>{
 assert.equal(stimulated.rows.length,38);
 assert.deepEqual(stimulated.rows.map(r=>r.id),Array.from({length:38},(_,i)=>i+1));
 assert.equal(stimulated.rows[25].minPercent,2.5);
 assert.equal(shareScopeCandidates('17.12',2026).find(r=>r.act==='2094-р').minPercent,15);
 assert.ok(shareScopeCandidates('23.63.1',2026).some(r=>r.act==='2094-р'&&r.basis==='binder_mass'));
 assert.ok(shareScopeCandidates('23.51',2026).some(r=>r.act==='2094-р'&&r.minPercent===2.5));
 const glass=shareScopeCandidates('23.13.11',2026).find(r=>r.act==='2330-р');
 assert.equal(glass.minPercent,15);assert.equal(glass.dateVerified,false);
 assert.equal(shareScopeCandidates('26.20.17.110',2026).length,0);
 assert.equal(procurement1224.types.length,5);assert.equal(shareScopeCandidates('23.51',2023).length,0);
});
