import test from 'node:test';
import assert from 'node:assert/strict';
import {auditFormColumns} from './form-column-audit.mjs';
const valid = {status:'VERIFIED',legallyVerified:true,expectedColumnCount:2,sourceEditionVerified:true,allAppendicesVerified:true,columns:[{number:1,id:'a',officialHeading:'Графа 1',footnoteIds:['n1']},{number:2,id:'b',officialHeading:'Графа 2',footnoteIds:[]}],officialFootnotes:[{id:'n1',officialText:'Текст сноски'}]};
test('synthetic complete structure passes structural audit only',()=>assert.equal(auditFormColumns(valid).ready,true));
test('staging cannot pass',()=>assert.ok(auditFormColumns({...valid,status:'STAGING'}).issues.includes('NOT_VERIFIED')));
test('missing official column blocks',()=>assert.ok(auditFormColumns({...valid,columns:valid.columns.slice(0,1)}).issues.includes('COLUMN_COUNT_MISMATCH')));
test('misordered official column blocks',()=>assert.ok(auditFormColumns({...valid,columns:[valid.columns[1],valid.columns[0]]}).issues.includes('COLUMN_ORDER')));
test('duplicate machine field blocks',()=>assert.ok(auditFormColumns({...valid,columns:[valid.columns[0],{...valid.columns[1],id:'a'}]}).issues.includes('COLUMN_ID')));
test('missing official heading blocks',()=>assert.ok(auditFormColumns({...valid,columns:[{...valid.columns[0],officialHeading:''},valid.columns[1]]}).issues.includes('MISSING_HEADING')));
test('unmapped source footnote blocks',()=>assert.ok(auditFormColumns({...valid,officialFootnotes:[...valid.officialFootnotes,{id:'n2',officialText:'Other'}]}).issues.includes('UNMAPPED_FOOTNOTE')));
test('unknown footnote reference blocks',()=>assert.ok(auditFormColumns({...valid,columns:[{...valid.columns[0],footnoteIds:['n9']},valid.columns[1]]}).issues.includes('UNKNOWN_FOOTNOTE')));
test('missing edition verification blocks',()=>assert.ok(auditFormColumns({...valid,sourceEditionVerified:false}).issues.includes('INCOMPLETE_SOURCE_REVIEW')));
test('no footnote inventory blocks',()=>assert.ok(auditFormColumns({...valid,officialFootnotes:undefined}).issues.includes('MISSING_FOOTNOTE_INVENTORY')));

test('duplicate official footnote identifiers block',()=>assert.ok(auditFormColumns({...valid,officialFootnotes:[...valid.officialFootnotes,{id:'n1',officialText:'Другой текст'}]}).issues.includes('DUPLICATE_FOOTNOTE_ID')));
test('repeated column footnote reference blocks',()=>assert.ok(auditFormColumns({...valid,columns:[{...valid.columns[0],footnoteIds:['n1','n1']},valid.columns[1]]}).issues.includes('DUPLICATE_COLUMN_FOOTNOTE')));
