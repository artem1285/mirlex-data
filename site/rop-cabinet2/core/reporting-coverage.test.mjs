import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareWorkingFee} from './pp1990-working-journal.mjs';
import {prepareProtectedReport} from './protected-report-preparation.mjs';
import {roles,row,expected,profile} from '../staging/stress-fixtures.mjs';

const subsets=values=>Array.from({length:2**values.length},(_,mask)=>values.filter((_,index)=>mask&(1<<index)));
const roundedRub=value=>{
 const [w,f='']=value.split('.');
 return BigInt(w)*100000n+BigInt(f.padEnd(5,'0'));
};
const saved=(context,formId,year,selected)=>prepareProtectedReport({
 session:{authenticated:true,subjectId:'reporting-test'},
 request:{organizationId:profile.id,year,formId,sourceIds:selected?.sourceIds??context.reportSources[formId]},
 authorize:()=>true,loadReportContext:scope=>({...scope,authenticated:true,serverEvidenceVerified:true,input:selected?.input??context.reports[formId]})
});
test('all 120 profiles in both annual periods select forms and reconcile mass and fees',async()=>{
 let checked=0;
 for(const year of [2026,2027])for(const kinds of subsets(roles).slice(1))for(const flags of subsets(['export','secondary','recycling'])){
  // Report source rows are annual in this scenario. Manual operation flags alone grant no credit.
  const entries=kinds.map((kind,index)=>row('source-'+index,kind,1000,year));
  entries.push(...flags.map((flag,index)=>row('flag-'+index,flag,100,year)),row('payment','payment','5.25',year));
  const result=prepareWorkingFee({organizationId:profile.id,year,profile:{...profile,activities:kinds,flags},operations:entries,asOf:year+'-12-31'});
  const check=expected(entries,year);
  assert.deepEqual(result.calculation.issues,[]);
  assert.equal(result.calculation.feeKopecks,check.fee);
  assert.equal(result.record.exportKg,'0');
  assert.equal(result.calculation.recycledKg,'0');
  const expectedForms=[
   ...(kinds.some(k=>k!=='nonEaeu')?['PP741_APP1','PP1990_APP1']:[]),
   ...(kinds.includes('nonEaeu')?['PP750_APP2','PP1990_APP3']:[])
  ];
  assert.deepEqual(Object.keys(result.reports).sort(),expectedForms.sort());
  for(const form of expectedForms){
   const report=await saved(result,form,year);
   assert.equal(report.status,'STAGING_PREPARED_REPORT',form+' '+report.reason);
   assert.equal(report.canFileWithAuthority,false);
   const draft=report.draft;
   if(form==='PP741_APP1'||form==='PP750_APP2'){
    const total=draft.tables.flatMap(table=>table.rows).reduce((sum,r)=>
     sum+BigInt(r.cells.find(c=>c.key==='grossKg').value),0n);
    assert.equal(total,BigInt((form==='PP741_APP1'?kinds.filter(k=>k!=='nonEaeu').length:1)*1000));
   }else{
    const payable=draft.tables.reduce((sum,t)=>sum+roundedRub(t.summary?.payableRub??'0'),0n);
    assert.equal(payable,form==='PP1990_APP1'?check.general:check.experimental);
   }
  }
  checked++;
 }
 assert.equal(checked,240);
});

test('each planned release provides a separate mass report before release',async()=>{
 for(const [year,asOf,date] of [[2026,'2026-09-01','2026-09-02'],[2027,'2027-08-29','2027-08-30']]){
  const operations=[2,3].map(q=>({...row('shipment-'+q,'nonEaeu',q*1000,year),date}));
  const context=prepareWorkingFee({organizationId:profile.id,year,profile,operations,asOf});
  assert.equal(context.record.grossKg,'0');
  assert.equal(context.massReleaseChoices.length,2);
  assert.equal(context.reports.PP741_APP2,undefined);
  for(const [i,choice] of context.massReleaseChoices.entries()){
   const selected=context.massReleaseReports[choice.id];
   assert.deepEqual(selected.sourceIds,[operations[i].id]);
   const report=await saved(context,'PP741_APP2',year,selected);
   assert.equal(report.status,'STAGING_PREPARED_REPORT',report.reason);
   assert.equal(report.draft.tables[0].rows[0].cells.find(cell=>cell.key==='grossKg').value,operations[i].quantity);
  }
  const ordinary=prepareWorkingFee({organizationId:profile.id,year,profile,operations,asOf:date});
  assert.deepEqual(ordinary.massReleaseChoices,[]);
 }
});

test('protected PP742 appendix 2 remains unavailable during the suspension',async()=>{
 for(const year of [2026,2027]){
  const result=await saved({reports:{PP742_APP2:{x:1}},reportSources:{PP742_APP2:['shipment']}},'PP742_APP2',year);
  assert.equal(result.reason,'APPENDIX2_SUSPENDED_UNTIL_2028');
 }
});

test('mass declaration survives a separately blocked fractional fee quote',async()=>{
 const operation={...row('fractional-fee','nonEaeu',1,2026),date:'2026-09-10'};
 const context=prepareWorkingFee({organizationId:profile.id,year:2026,profile,
  operations:[operation],asOf:'2026-09-09'});
 assert.equal(context.calculation.issues[0]?.reason,'MONEY_ROUNDING_REVIEW');
 assert.equal(context.reports.PP1990_APP2,undefined);
 assert.deepEqual(context.reportSources.PP741_APP2,[operation.id]);
 const report=await saved(context,'PP741_APP2',2026);
 assert.equal(report.status,'STAGING_PREPARED_REPORT',report.reason);
});

const exportDocument=(type)=>({
 id:'document-'+type,organizationId:'org',sourceLineKey:'row-'+type,
 type,destination:type==='STAT'?'EAEU':'NON_EAEU',actualExportDate:'2026-03-01',
 tnved:'3923210000',tnvedName:'Упаковка',description:'Пакеты',
 declarationNumber:'DT-test',cn23RegistrationNumber:'CN23-test',
 postalTrackingNumber:'AB123456789RU',statFormRegistrationNumber:'STAT-test',
 netKg:'40.125',grossKg:'41.250',additionalUnitApplicable:false,thirdParty:false
});
test('PP1486 prepares three unconfirmed attachments without granting deductions',async()=>{
 const {build1486UnconfirmedDrafts}=await import('./pp1486-report.mjs');
 const documents=['DT','CN23','STAT'].map(exportDocument);
 const result=build1486UnconfirmedDrafts({organizationId:'org',year:2026,documents});
 assert.equal(result.status,'STAGING_UNCONFIRMED_EXPORT_DRAFTS',result.reason);
 assert.deepEqual(result.forms.map(f=>f.formId),['PP1486_APP1','PP1486_APP2','PP1486_APP3']);
 for(const form of result.forms){
  assert.equal(form.table.rows.length,1);
  assert.equal(form.table.rows[0].cells.find(c=>c.key==='netKg').value,'40.125');
 }
 assert.equal(result.publicationAllowed,false);
 assert.equal(result.officialReportAllowed,false);
 assert.equal(result.canFileWithAuthority,false);
 assert.equal(result.allocation,undefined);
});
test('PP1486 unconfirmed draft rejects invalid scopes and document rows',async()=>{
 const {build1486UnconfirmedDrafts}=await import('./pp1486-report.mjs');
 const doc=exportDocument('DT');
 const cases=[
  [{...doc,organizationId:'other'},'DOCUMENT_SCOPE_OR_MAPPING'],
  [{...doc,actualExportDate:'2027-01-01'},'EXPORT_PERIOD_MISMATCH'],
  [{...doc,actualExportDate:'2026-02-30'},'EXPORT_PERIOD_MISMATCH'],
  [{...doc,destination:'EAEU'},'DOCUMENT_ROUTE_CONFLICT'],
  [{...doc,thirdParty:true},'TRANSFER_EVIDENCE_REQUIRED'],
  [{...doc,declarationNumber:''},'DOCUMENT_REQUIRED_FIELDS'],
  [{...doc,netKg:'42'},'DOCUMENT_MASS_OR_UNIT'],
  [{...doc,additionalUnitApplicable:true},'DOCUMENT_MASS_OR_UNIT']
 ];
 for(const [input,reason] of cases){
  const result=build1486UnconfirmedDrafts({organizationId:'org',year:2026,documents:[input]});
  assert.equal(result.reason,reason);
  assert.equal(result.canFileWithAuthority,false);
 }
 const duplicate=build1486UnconfirmedDrafts({organizationId:'org',year:2026,documents:[doc,{...doc,id:'other'}]});
 assert.equal(duplicate.reason,'DUPLICATE_DOCUMENT_LINE');
});
