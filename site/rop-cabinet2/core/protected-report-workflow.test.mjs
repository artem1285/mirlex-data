import test from 'node:test';
import assert from 'node:assert/strict';
import {draftXlsx} from './draft-xlsx.mjs';
import {prepareProtectedReport,REPORT_TYPES} from './protected-report-preparation.mjs';
test('native workbook contains correct literal text, no active formula or external links',()=>{
 const b=draftXlsx([{name:'Черновик',rows:[['=1+1','001234','<test>']]}]);
 const files=new Map();let i=0;
 while(b.readUInt32LE(i)===0x04034b50){const size=b.readUInt32LE(i+18),n=b.readUInt16LE(i+26),e=b.readUInt16LE(i+28),name=b.subarray(i+30,i+30+n).toString();const start=i+30+n+e;files.set(name,b.subarray(start,start+size).toString());i=start+size;}
 assert.equal(files.size,5);assert.ok(files.has('[Content_Types].xml'));assert.equal(b.readUInt32LE(i),0x02014b50);
 const sheet=files.get('xl/worksheets/sheet1.xml');
 assert.match(sheet,/t="inlineStr"/);assert.match(sheet,/>=1\+1</);assert.match(sheet,/>001234</);assert.match(sheet,/&lt;test&gt;/);assert.ok(!sheet.includes('<f>'));
});
test('all 18 report preparation routes require authenticated scoped source data',async()=>{
 assert.equal(REPORT_TYPES.length,18);
 for(const formId of REPORT_TYPES){
  const session={authenticated:true,subjectId:'u'},request={organizationId:'o',year:2026,formId,sourceIds:['source']};
  let loads=0;const args={session,request,authorize:async()=>false,loadReportContext:async()=>{loads++;}};
  assert.equal((await prepareProtectedReport(args)).reason,'FORBIDDEN');assert.equal(loads,0);
  assert.equal((await prepareProtectedReport({...args,authorize:async()=>true,loadReportContext:async()=>({authenticated:true,subjectId:'u',organizationId:'other',year:2026,formId,sourceIds:['source'],serverEvidenceVerified:true,input:{}})})).reason,'SOURCE_CONTEXT_UNVERIFIED');
 }
});
