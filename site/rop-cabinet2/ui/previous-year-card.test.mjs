import test from 'node:test';
import assert from 'node:assert/strict';
import {PREVIOUS_YEAR_OPTIONS,renderPreviousYearCard,validatePreviousYearAnswers,bindPreviousYearCard} from './previous-year-card.mjs';
test('exact approved Russian wording and six choices',()=>{
 assert.equal(PREVIOUS_YEAR_OPTIONS.length,6);
 const html=renderPreviousYearCard({rowId:'r1'});
 assert.match(html,/Как выполняли РОП в прошлом году\?/);
 for(const o of PREVIOUS_YEAR_OPTIONS) assert.ok(html.includes(o.label));
 assert.equal((html.match(/type="radio"/g)||[]).length,6);
 assert.ok(html.includes('name="rop-previous-r1"'));
});
test('selection is scoped to report row and unknown is not zero',()=>{
 const html=renderPreviousYearCard({rowId:'r_2',answer:'unknown'});
 assert.match(html,/value="unknown" checked/);
 assert.equal((html.match(/ checked/g)||[]).length,1);
 assert.deepEqual(validatePreviousYearAnswers([{rowId:'r_2',answer:'unknown'}]),[{rowId:'r_2',answer:'unknown'}]);
});
test('rejects invalid and duplicate answers',()=>{
 for(const a of [[{rowId:'x',answer:'paid'}],[{rowId:'x',answer:'unknown'},{rowId:'x',answer:'neither'}],[{rowId:'<x',answer:'mixed'}]]) assert.throws(()=>validatePreviousYearAnswers(a));
 assert.throws(()=>renderPreviousYearCard({rowId:'<img>'}));
 assert.throws(()=>renderPreviousYearCard({rowId:'x',answer:'invalid'}));
});
test('event binding emits row-scoped choice and supports cleanup',()=>{
 let handler,removed,received;
 const container={addEventListener:(name,fn)=>{assert.equal(name,'change');handler=fn;},removeEventListener:(name,fn)=>{removed=fn;},contains:()=>true};
 const dispose=bindPreviousYearCard(container,x=>{received=x});
 handler({target:{type:'radio',value:'mixed',closest:()=>({getAttribute:()=> 'row7'})}});
 assert.deepEqual(received,{rowId:'row7',answer:'mixed'});
 handler({target:{type:'radio',value:'forged',closest:()=>({getAttribute:()=> 'row7'})}});
 assert.equal(received.answer,'mixed');
 dispose();assert.equal(removed,handler);
});
