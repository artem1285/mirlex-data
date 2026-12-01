import test from 'node:test';
import assert from 'node:assert/strict';
import {compareReportRevisions} from './report-revision-diff.mjs';
const make=(version,value,extra=false)=>({revision:{persisted:true,reportId:'annual',organizationId:'org',year:2026,version,digest:(version===1?'a':'b').repeat(64)},prepared:{status:'STAGING_PREPARED_REPORT',organizationId:'org',year:2026,formId:'PP741_APP1',draft:{formId:'PP741_APP1',tables:[{id:'741:1:1',columns:[{key:'name',number:1},{key:'mass',number:2}],rows:[{id:'r1',cells:[{key:'name',number:1,value:'Товар'},{key:'mass',number:2,value}]},...(extra?[{id:'r2',cells:[{key:'name',number:1,value:'Упаковка'},{key:'mass',number:2,value:'3'}]}]:[])]}]}}});
test('saved revision comparison tracks changed cells and new rows',()=>{const r=compareReportRevisions({before:make(1,'100'),after:make(2,'110',true)});assert.equal(r.status,'STAGING_REVISION_DIFF');assert.deepEqual(r.changes,[{tableId:'741:1:1',rowId:'r1',kind:'cell',field:'mass',before:'100',after:'110'},{tableId:'741:1:1',rowId:'r2',kind:'added'}]);assert.equal(r.canFileWithAuthority,false);});
test('cross-organization and reverse version are rejected',()=>{const b=make(2,'110');b.prepared.organizationId='other';assert.equal(compareReportRevisions({before:make(1,'100'),after:b}).reason,'REVISION_SCOPE_OR_ORDER');assert.equal(compareReportRevisions({before:make(2,'100'),after:make(1,'110')}).reason,'REVISION_SCOPE_OR_ORDER');});
test('duplicate row identities are rejected',()=>{const b=make(2,'110');b.prepared.draft.tables[0].rows.push({...b.prepared.draft.tables[0].rows[0]});assert.equal(compareReportRevisions({before:make(1,'100'),after:b}).reason,'UNSUPPORTED_OR_INVALID_DRAFT_LAYOUT');});
test('unsaved draft cannot be compared',()=>{const b=make(2,'110');b.revision.persisted=false;assert.equal(compareReportRevisions({before:make(1,'100'),after:b}).reason,'SAVED_REVISIONS_REQUIRED');});
test('schema-only changes are visible even when tables have no rows',()=>{const a=make(1,'100'),b=make(2,'100');a.prepared.draft.tables[0].rows=[];b.prepared.draft.tables[0].rows=[];b.prepared.draft.tables[0].columns.push({key:'newField',number:3});const r=compareReportRevisions({before:a,after:b});assert.equal(r.status,'STAGING_REVISION_DIFF');assert.deepEqual(r.changes,[{tableId:'741:1:1',kind:'tableSchema',before:[{key:'name',number:1},{key:'mass',number:2}],after:[{key:'name',number:1},{key:'mass',number:2},{key:'newField',number:3}]},{tableId:'741:1:1',kind:'tableMetadata'}]);});
test('duplicate table ids and duplicate column numbers fail closed',()=>{const a=make(1,'100'),b=make(2,'100');b.prepared.draft.tables.push({...b.prepared.draft.tables[0],rows:[]});assert.equal(compareReportRevisions({before:a,after:b}).reason,'UNSUPPORTED_OR_INVALID_DRAFT_LAYOUT');const c=make(2,'100');c.prepared.draft.tables[0].columns[1].number=1;assert.equal(compareReportRevisions({before:a,after:c}).reason,'UNSUPPORTED_OR_INVALID_DRAFT_LAYOUT');});

test('organization and attachment-only corrections are visible without exposing personal data',()=>{
 const a=make(1,'100'),b=make(2,'100');
 a.prepared.draft.organization={name:'Прежнее наименование',inn:'1234567890'};
 b.prepared.draft.organization={name:'Новое наименование',inn:'1234567890'};
 a.prepared.draft.attachments=[{documentId:'a'}];
 b.prepared.draft.attachments=[{documentId:'b'}];
 const r=compareReportRevisions({before:a,after:b});
 assert.equal(r.status,'STAGING_REVISION_DIFF');
 assert.deepEqual(r.changes,[{kind:'documentMetadata',field:'organization'},{kind:'documentMetadata',field:'attachments'}]);
 assert.equal(JSON.stringify(r).includes('1234567890'),false);
});
test('unchanged document metadata produces no false differences',()=>{
 const a=make(1,'100'),b=make(2,'100');
 a.prepared.draft.attachments=[{documentId:'same'}];
 b.prepared.draft.attachments=[{documentId:'same'}];
 assert.deepEqual(compareReportRevisions({before:a,after:b}).changes,[]);
});

test('form-specific header correction is visible without leaking signer details',()=>{
 const a=make(1,'100'),b=make(2,'100');
 a.prepared.draft.forms=[{formId:'form1',signer:'Старый подписант',table:a.prepared.draft.tables[0]}];
 b.prepared.draft.forms=[{formId:'form1',signer:'Новый подписант',table:b.prepared.draft.tables[0]}];
 const r=compareReportRevisions({before:a,after:b});
 assert.equal(r.status,'STAGING_REVISION_DIFF');
 assert.deepEqual(r.changes,[{kind:'documentMetadata',field:'forms'}]);
 assert.equal(JSON.stringify(r).includes('подписант'),false);
});
test('site-specific metadata correction is visible without leaking addresses',()=>{
 const a=make(1,'100'),b=make(2,'100');
 a.prepared.draft.sites=[{id:'site1',address:'Адрес А',columns:a.prepared.draft.tables[0].columns,rows:a.prepared.draft.tables[0].rows}];
 b.prepared.draft.sites=[{id:'site1',address:'Адрес Б',columns:b.prepared.draft.tables[0].columns,rows:b.prepared.draft.tables[0].rows}];
 const r=compareReportRevisions({before:a,after:b});
 assert.equal(r.status,'STAGING_REVISION_DIFF');
 assert.deepEqual(r.changes,[{kind:'documentMetadata',field:'sites'}]);
 assert.equal(JSON.stringify(r).includes('Адрес'),false);
});

test('table summary, statutory captions and footnotes changes are visible without leaking metadata',()=>{
 const a=make(1,'100'),b=make(2,'100');
 a.prepared.draft.tables[0].summary={payableRub:'100',privateNote:'Секрет А'};
 b.prepared.draft.tables[0].summary={payableRub:'200',privateNote:'Секрет Б'};
 a.prepared.draft.tables[0].columns[1].label='Старая графа';
 b.prepared.draft.tables[0].columns[1].label='Новая графа';
 b.prepared.draft.tables[0].columns[1].footnote='Сноска № 2';
 const r=compareReportRevisions({before:a,after:b});
 assert.equal(r.status,'STAGING_REVISION_DIFF');
 assert.deepEqual(r.changes,[{kind:'tableMetadata',tableId:'741:1:1'}]);
 assert.equal(JSON.stringify(r).includes('Секрет'),false);
 assert.equal(JSON.stringify(r).includes('Сноска'),false);
});
test('unchanged table totals and captions do not create spurious changes',()=>{
 const a=make(1,'100'),b=make(2,'100');
 for(const v of [a,b]){v.prepared.draft.tables[0].summary={payableRub:'100'};v.prepared.draft.tables[0].columns[1].label='Масса';}
 assert.deepEqual(compareReportRevisions({before:a,after:b}).changes,[]);
});

test('recycler continuation and evidence allocation corrections are visible without exposing identifiers',()=>{
 const a=make(1,'100'),b=make(2,'100');
 a.prepared.draft.tables[0].rows[0].continuationRows=[{actRefs:'old private act'}];
 b.prepared.draft.tables[0].rows[0].continuationRows=[{actRefs:'new private act'}];
 a.prepared.draft.tables[0].rows[0].allocationIds=['allocation-old'];
 b.prepared.draft.tables[0].rows[0].allocationIds=['allocation-new'];
 const r=compareReportRevisions({before:a,after:b});
 assert.deepEqual(r.changes,[{tableId:'741:1:1',rowId:'r1',kind:'rowMetadata'}]);
 assert.equal(JSON.stringify(r).includes('private act'),false);
 assert.equal(JSON.stringify(r).includes('allocation-new'),false);
});
test('unchanged recycler continuation and source pointers produce no correction',()=>{
 const a=make(1,'100'),b=make(2,'100');
 for(const x of [a,b]){x.prepared.draft.tables[0].rows[0].sourceRefs=['document-1'];x.prepared.draft.tables[0].rows[0].continuationRows=[{actRefs:'act-1'}];}
 assert.deepEqual(compareReportRevisions({before:a,after:b}).changes,[]);
});
