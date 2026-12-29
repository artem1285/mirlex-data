import {exactKgUnits} from '../core/journal-mass.mjs';
import {randomUUID} from 'node:crypto';
import {workingJournalBinding} from './pp1990-working-documents.mjs';
import {reserveExportEvidence} from '../core/export1486-evidence.mjs';
import {validate1991ClaimBatch} from '../core/pp1991-claim-batch.mjs';
import {workContext,workingPeriod} from '../staging/work-account.mjs';

const publisher='PP1486_PP1991';
const sourceId=value=>typeof value==='string'&&/^[A-Za-z0-9._:-]{1,160}$/.test(value);
const fail=reason=>{throw Object.assign(new Error(reason),{reason});};
const grams=kg=>{
 if(typeof kg!=='string'||!/^\d{1,20}$/.test(kg)||BigInt(kg)<=0n)fail('INVALID_REVIEWED_MASS');
 return 1000n*BigInt(kg);
};

function checkedSources({organizationId,year,operations,positions,versions,reviewedBindings}){
 const journal=new Map(operations.filter(op=>!op.archived).map(op=>[op.id,op]));
 const sources=new Map(),bindings={},reservations=[],claims=[];
 const bind=id=>{
  const op=journal.get(id);
  if(!op||!sourceId(id))fail('REVIEWED_OPERATION_REQUIRED');
  bindings[id]=workingJournalBinding(op);
  if(!Object.hasOwn(reviewedBindings,id)||reviewedBindings[id]!==bindings[id])fail('REVIEWED_OPERATION_CHANGED');
  sources.set(id,bindings[id]);
  return op;
 };
 const document=id=>{
  if(!sourceId(id)||journal.has(id)||!Object.hasOwn(versions,id)||!sourceId(versions[id]))
   fail('REVIEWED_DOCUMENT_VERSION_REQUIRED');
  sources.set(id,versions[id]);
 };
 const usage=new Map();
 function movement(id,type,position,kg){
  const op=bind(id);
  if(op.type!==type||op.sourceOperationId!==position.rowId)fail('REVIEWED_MOVEMENT_MISMATCH');
  const used=(usage.get(id)??0n)+grams(kg);
  if(used*1000000n>exactKgUnits(op.quantity))fail('REVIEWED_MOVEMENT_CAPACITY');
  usage.set(id,used);
 }
 const entries=positions.map(({rowId,group,grossKg,exportReview,secondaryReview})=>{
  bind(rowId);
  const position={rowId,group,grossKg};
  if(!exportReview&&!secondaryReview)fail('REVIEWED_MOVEMENT_REQUIRED');
  if(exportReview){
   const {operationId,documentId,kg,reference,exporter,lines}=exportReview;
   movement(operationId,'export',position,kg);
   document(documentId);
   if(!Array.isArray(lines)||!lines.length)fail('EXPORT_DOCUMENT_LINES_REQUIRED');
   const allocated=reserveExportEvidence({organizationId,allocations:lines,previouslyReserved:reservations});
   if(allocated.status!=='STAGING')fail(allocated.reason);
   if(lines.some(line=>line.lotId!==rowId||line.year!==year)||
      lines.reduce((sum,line)=>sum+BigInt(line.grams),0n)!==grams(kg))
    fail('EXPORT_DOCUMENT_MASS_MISMATCH');
   reservations.push(...lines);
   position.export={documentId,kg,reference,exporter,verified:true};
  }
  if(secondaryReview){
   const {operationId,decision,lineSources,newClaims,mapping}=secondaryReview;
   movement(operationId,'secondary',position,mapping.kg);
   document(mapping.documentId);
   if(versions[mapping.documentId]!==decision.revisionId)fail('SECONDARY_DECISION_VERSION_MISMATCH');
   for(const material of mapping.input.materials)document(material.id);
   for(const line of lineSources)document(line.sourceId);
   const result=validate1991ClaimBatch({organizationId,year,procedure:'ROP_SECONDARY',
    decisions:[decision],selectedRevision:decision.revisionId,sourceLines:lineSources,priorClaims:claims,newClaims});
   if(result.status!=='STAGING')fail(result.reason);
   if(decision.decisionId!==mapping.documentId||result.newGrams!==grams(mapping.kg).toString())
    fail('SECONDARY_DECISION_MASS_MISMATCH');
   claims.push(...newClaims);
   position.secondary=mapping;
  }
  return position;
 });
 const keys=[...reservations.map(row=>JSON.stringify(['export',row.documentType,row.documentNumber.trim(),row.documentLine.trim()])),
  ...claims.map(row=>JSON.stringify(['secondary',row.sourceId.trim(),row.lineId.trim()]))];
 return {evidence:{positions:entries,attachments:[]},bindings,sources,keys:[...new Set(keys)]};
}

// Server-only boundary. loadReview must fetch authenticated immutable review records and
// evidence versions. It must never derive approval from journal uploads or HTTP request fields.
export async function publishVerifiedExportSecondary({pool,session,organizationId,year,reviewId,expectedRevision,authorize,loadReview}){
 if(!sourceId(organizationId)||!sourceId(reviewId)||!Number.isInteger(year)||year<2025||year>2030||
    !(expectedRevision===null||sourceId(expectedRevision)))fail('INVALID_REVIEW_SCOPE');
 const scope={session,organizationId,year,reviewId};
 if(session?.authenticated!==true||(await authorize(scope))!==true)fail('FORBIDDEN');
 const client=await pool.connect();
 try{
  await client.query('begin');
  await client.query('select pg_advisory_xact_lock(hashtext($1),hashtext($2))',[publisher,organizationId]);
  const {rows:[state]}=await client.query(`select operations,name, profile_details as "profileDetails"
   from mirlex2_demo_scenario where organization_id=$1 for update`,[organizationId]);
  if(!state)fail('WORKING_ORGANIZATION_REQUIRED');
  const {rows:history}=await client.query(`select report_year,verified,input
   from mirlex2_pp1990_750_snapshot where organization_id=$1
   and (input->>'publisher'=$2 or report_year=$3 and verified and input ? 'workingEvidence')
   for update`,[organizationId,publisher,year]);
  if(history.some(row=>row.report_year===year&&row.verified&&row.input.publisher!==publisher))
   fail('EXISTING_ACCOUNTING_PROJECTION');
  const current=history.find(row=>row.report_year===year&&row.verified);
  if((current?.input.revision??null)!==expectedRevision)fail('REVIEW_REVISION_CONFLICT');
  if(history.some(row=>row.input.reviewId===reviewId))fail('REVIEW_ALREADY_PUBLISHED');
  const review=await loadReview(client,scope);
  if(!review||review.organizationId!==organizationId||review.year!==year||
     !['CONFIRMED','REVOKED'].includes(review.status))fail('AUTHENTIC_REVIEW_REQUIRED');
  if(review.status==='REVOKED'&&current?.input.status!=='CONFIRMED')fail('ACTIVE_REVIEW_REQUIRED');
  const revision=randomUUID(),marker='review:'+revision;
  const input={publisher,revision,reviewId,status:review.status};
  const sources=new Map([[marker,revision]]);
  if(review.status==='CONFIRMED'){
   if(!Array.isArray(review.positions)||!review.positions.length||!review.versions||!review.journalBindings)fail('INVALID_REVIEW');
   const projection=checkedSources({organizationId,year,operations:workingPeriod(state,year),
    positions:review.positions,versions:review.versions,reviewedBindings:review.journalBindings});
   const historical=new Set(history.filter(row=>row.report_year!==year&&row.input.publisher===publisher)
    .flatMap(row=>row.input.reservationKeys??[]));
   if(projection.keys.some(key=>historical.has(key)))fail('REVIEWED_DOCUMENT_PERIOD_REUSE');
   for(const [id,version] of projection.sources)sources.set(id,version);
   Object.assign(input,{workingEvidence:projection.evidence,journalBindings:projection.bindings,reservationKeys:projection.keys});
   const evidence={...input.workingEvidence,organizationId,year,sourceIds:[...sources.keys()],verified:true};
   const calculated=workContext(organizationId,state,[],{evidence},year);
   if(calculated.calculation.issues.length)fail(calculated.calculation.issues[0].reason??'REVIEW_CALCULATION_CONFLICT');
  }
  await client.query(`update mirlex2_pp1990_750_snapshot set verified=false where organization_id=$1
   and report_year=$2 and input->>'publisher'=$3 and verified`,[organizationId,year,publisher]);
  await client.query(`insert into mirlex2_pp1990_750_source(organization_id,report_year,source_id,source_version,verified)
   select $1,$2,key,value,true from jsonb_each_text($3::jsonb) on conflict do nothing`,[organizationId,year,Object.fromEntries(sources)]);
  await client.query(`insert into mirlex2_pp1990_750_snapshot(organization_id,report_year,form_id,sources,input,verified)
   values ($1,$2,'PP1990_APP1',$3,$4,true)`,[organizationId,year,Object.fromEntries(sources),input]);
  if(review.status==='CONFIRMED'){
   const {rowCount}=await client.query(`select 1 from mirlex2_pp1990_750_accounting
    where organization_id=$1 and report_year=$2 and input->>'revision'=$3`,[organizationId,year,revision]);
   if(rowCount!==1)fail('SOURCE_VERSION_REVOKED');
  }
  await client.query('commit');
  return {revision,status:review.status};
 }catch(error){
  await client.query('rollback');
  throw error;
 }finally{client.release();}
}
