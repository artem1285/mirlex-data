import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileFormSource } from './form-source-reconciliation.mjs';
const src = { columns: [{number:1,heading:'Fixture A'},{number:2,heading:'Fixture B'}], footnotes:[{id:'1',text:'Fixture note'}] };
const clone = x => structuredClone(x);
test('synthetic exact match never grants legal release',()=>{ const r=reconcileFormSource(src,clone(src));assert.equal(r.matched,true);assert.equal(r.legallyVerified,false);assert.equal(r.releaseAllowed,false); });
test('different heading fails',()=>{const m=clone(src);m.columns[0].heading='Other';assert.ok(reconcileFormSource(src,m).errors.includes('COLUMN_MISMATCH'));});
test('missing column fails',()=>{const m=clone(src);m.columns.pop();assert.ok(reconcileFormSource(src,m).errors.includes('COLUMN_COUNT_MISMATCH'));});
test('different footnote fails',()=>{const m=clone(src);m.footnotes[0].text='Other';assert.ok(reconcileFormSource(src,m).errors.includes('FOOTNOTE_MISMATCH'));});
test('duplicate source footnote fails',()=>{const s=clone(src);s.footnotes.push(clone(s.footnotes[0]));assert.ok(reconcileFormSource(s,src).errors.includes('DUPLICATE_SOURCE_FOOTNOTE'));});
test('invalid source fails closed',()=>assert.deepEqual(reconcileFormSource(null,src).errors,['INVALID_SOURCE']));
test('invalid matrix fails closed',()=>assert.deepEqual(reconcileFormSource(src,null).errors,['INVALID_MATRIX']));
test('out of order source fails',()=>{const s=clone(src);s.columns.reverse();assert.ok(reconcileFormSource(s,src).errors.includes('INVALID_SOURCE_COLUMN'));});

test('empty source and matrix columns never match',()=>{const s={columns:[],footnotes:[]};assert.ok(reconcileFormSource(s,s).errors.includes('EMPTY_COLUMNS'));});
test('duplicate matrix footnote IDs are rejected',()=>{const s=clone(src);s.footnotes.push({id:'2',text:'Another'});const m=clone(s);m.footnotes[1]={id:'1',text:'Fixture note'};assert.ok(reconcileFormSource(s,m).errors.includes('DUPLICATE_MATRIX_FOOTNOTE'));});
test('malformed matrix footnote fails closed',()=>{const m=clone(src);m.footnotes[0]=null;assert.ok(reconcileFormSource(src,m).errors.includes('INVALID_MATRIX_FOOTNOTE'));});

test('malformed candidate columns fail closed',()=>{for(const bad of [null,{}, {number:1,heading:''},{number:1,heading:'Duplicate'}]){const m=clone(src);m.columns[1]=bad;assert.ok(reconcileFormSource(src,m).errors.includes('INVALID_MATRIX_COLUMN'));}});
test('candidate column number cannot be a numeric string',()=>{const m=clone(src);m.columns[0].number='1';assert.ok(reconcileFormSource(src,m).errors.includes('INVALID_MATRIX_COLUMN'));});

test('reordered footnotes cannot pass an exact transcription check',()=>{const s=clone(src);s.footnotes.push({id:'2',text:'Second fixture note'});const m=clone(s);m.footnotes.reverse();const r=reconcileFormSource(s,m);assert.equal(r.matched,false);assert.ok(r.errors.includes('FOOTNOTE_ORDER_MISMATCH'));});
test('matching ordered footnotes remain a structural match only',()=>{const s=clone(src);s.footnotes.push({id:'2',text:'Second fixture note'});const r=reconcileFormSource(s,clone(s));assert.equal(r.matched,true);assert.equal(r.legallyVerified,false);assert.equal(r.releaseAllowed,false);});
