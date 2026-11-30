import test from 'node:test';
import assert from 'node:assert/strict';
import {buildReportPackage,verifyReportPackage} from './report-package.mjs';
import {buildDraftRevision} from './draft-revisions.mjs';
const report={status:'STAGING_REPORT_DRAFT',formId:'PP741_APP1',organizationId:'org',year:2026,tables:[{columns:[{key:'mass',number:1}],rows:[{cells:[{key:'mass',number:1,value:'1.234'}]}]}],officialReportAllowed:false};
const revision=buildDraftRevision({organizationId:'org',year:2026,reportId:'annual',body:report,sourceIds:['source2','source1']});
const args={organizationId:'org',year:2026,report,revision,sourceIds:['source2','source1']};
test('export stable, parseable, digest verified, never filing',()=>{const x=buildReportPackage(args);assert.equal(x.status,'STAGING_EXPORT_PACKAGE');assert.equal(verifyReportPackage(x.content),true);assert.equal(x.canFileWithAuthority,false);assert.equal(x.content,buildReportPackage({...args,sourceIds:['source1','source2']}).content);});
test('reject foreign organization and invalid revision',()=>{assert.equal(buildReportPackage({...args,organizationId:'foreign'}).status,'BLOCKED');assert.equal(buildReportPackage({...args,revision:{...revision,status:'SUBMITTED'}}).reason,'REVISION_REQUIRED');});
test('reject missing column and duplicate evidence',()=>{assert.equal(buildReportPackage({...args,report:{...report,tables:[{...report.tables[0],rows:[{cells:[]}]}]}}).reason,'REPORT_TABLE_SHAPE_INVALID');assert.equal(buildReportPackage({...args,sourceIds:['x','x']}).reason,'SOURCE_IDS_INVALID');});
test('reject tampered package and unsafe data',()=>{const x=buildReportPackage(args);const p=JSON.parse(x.content);p.payload.report.tables[0].rows[0].cells[0].value='999';assert.equal(verifyReportPackage(JSON.stringify(p)),false);assert.equal(buildReportPackage({...args,report:{...report,unsafe:undefined}}).reason,'UNSAFE_REPORT_CONTENT');});

test('export cannot substitute another report or source evidence under a valid revision',()=>{
 assert.equal(buildReportPackage({...args,report:{...report,tables:[{...report.tables[0],rows:[{cells:[{key:'mass',number:1,value:'999'}]}]}]}}).reason,'REVISION_CONTENT_MISMATCH');
 assert.equal(buildReportPackage({...args,sourceIds:['source1']}).reason,'REVISION_CONTENT_MISMATCH');
 assert.equal(buildReportPackage({...args,revision:{...revision,digest:'0'.repeat(64)}}).reason,'REVISION_CONTENT_MISMATCH');
});
