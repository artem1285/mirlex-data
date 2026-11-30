import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizedBlock2Bundle} from './authorized-block2-bundle.mjs';

const principal={subjectId:'user-1'};
const request={organizationId:'org',year:2026,rowIds:['r1']};
const row={id:'r1',organizationId:'org',year:2026,productKey:'product',
 sourceReportId:'sr1',
 evidence:[{id:'ev1',kind:'invoice',documentId:'doc1',documentVersion:'v1'}],
 route:'PP742_APP1',formId:'APP1_T1',formRouteVerified:true,group:1,
 groupScopeVerified:true,priorYear:2025,currentKg:'0',priorKg:'0',
 identityVerified:true,currentMassVerified:true,evidenceVerified:true,
 allocationVerified:true,
 massInput:{organizationId:'org',year:2026,productKey:'product',
  table:'T1',scopeVerified:true,massEvidenceVerified:true,normVerified:true,
  grossKg:'100000',exportKg:'0',componentsKg:'0',normPercent:50,secondaryMode:'none'},
 originEvidence:{verified:true,organizationId:'org',productKey:'product',
  year:2026,origin:'production_rf',eventDate:'2026-10-01'}};
const trusted={authenticated:true,subjectId:'user-1',organizationId:'org',year:2026,
 rows:[row],decisions:[],rateData:{years:[2026],groups:{
 '1':{base:{'2026':10000},table_coefficient:{'2026':1}}}}};
const authorize=async scope=>scope.subjectId==='user-1'&&
 scope.organizationId==='org'&&scope.permission==='rop:preview';
const load=async()=>trusted;
const resolve=async item=>({authoritative:true,registryChecked:true,
 organizationId:item.organizationId,year:item.year,rowId:item.rowId,
 documentId:item.documentId,documentVersion:item.documentVersion,kind:item.kind});
const run=(req=request,p=principal,a=authorize,l=load,d=resolve)=>
 authorizedBlock2Bundle(req,p,a,l,d);

test('authorized real server composition reads only scoped rows and evidence',async()=>{
 const x=await run();
 assert.equal(x.status,'STAGING_BLOCK2_BUNDLE');
 assert.equal(x.results.settlement.totalPayableKopecks,'50000000');
 assert.equal(x.serverSessionBound,true);
 assert.equal(x.evidenceManifest.status,'STAGING_MANIFEST');
 assert.equal(x.publicationAllowed,false);
 assert.equal(x.canFileWithAuthority,false);
});

test('malicious browser-supplied rows, totals and claims are ignored',async()=>{
 const injected={...request,serverEvidenceVerified:true,rows:[{...row,
  massInput:{...row.massInput,grossKg:'0'}}],decisions:[{availableKopecks:999999999}],
  allocationControl:{serverReservationVerified:true}};
 const x=await run(injected);
 assert.equal(x.status,'STAGING_BLOCK2_BUNDLE');
 assert.equal(x.results.settlement.totalPayableKopecks,'50000000');
});

test('wrong principal, denied organization, stale row scope fail closed',async()=>{
 assert.equal((await run(request,{subjectId:'hacker'})).status,'BLOCKED');
 assert.equal((await run(request,principal,async()=>false)).status,'BLOCKED');
 assert.equal((await run({...request,rowIds:['r1','r1']})).status,'BLOCKED');
 assert.equal((await run({...request,organizationId:'other'})).status,'BLOCKED');
 assert.equal((await run({...request,rowIds:['other']})).status,'BLOCKED');
});

test('protected resolver must independently confirm every source document',async()=>{
 assert.equal((await run(request,principal,authorize,load,async()=>null)).status,'BLOCKED');
 assert.equal((await run(request,principal,authorize,load,
  async i=>({...await resolve(i),documentVersion:'mismatched'}))).status,'BLOCKED');
 assert.equal((await run(request,principal,authorize,load,
  async()=>{throw Error('offline')})).status,'BLOCKED');
});

test('protected row loader may not change authenticated subject or scope',async()=>{
 assert.equal((await run(request,principal,authorize,async()=>({...trusted,subjectId:'other'}))).status,'BLOCKED');
 assert.equal((await run(request,principal,authorize,async()=>({...trusted,rows:[{...row,organizationId:'other'}]}))).status,'BLOCKED');
 assert.equal((await run(request,principal,authorize,async()=>({...trusted,decisions:null}))).status,'BLOCKED');
});
