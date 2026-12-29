import {snapshotDigest} from '../core/draft-revisions.mjs';
import {create1990Or750Accounting} from './pp1990-750-accounting.mjs';

const forms=['PP1990_APP4','PP1990_APP6','PP1990_APP8','PP750_APP3','PP750_INTENT_NOTICE','SURETY_299'];
export const isReviewedWorkingForm=form=>forms.includes(form);
export const workingJournalBinding=entry=>snapshotDigest(Object.fromEntries(
 ['id','type','date','code','name','reference','quantity','documentId',...(entry.documentVersion>1?['documentVersion']:[]),...(entry.importDate?['importDate']:[]),'contract','archived','reportYear',...(entry.sourceLine&&!entry.importedFromWorkbook?['sourceLine']:[]),...(entry.packagingMark?['packagingMark']:[]),...(entry.packagingGroup?['packagingGroup']:[]),...(entry.packagingParentId?['packagingParentId']:[]),...(entry.sourceOperationId?['sourceOperationId']:[]),...(entry.exportDetails?['exportDetails']:[]),...(entry.secondaryDetails?['secondaryDetails']:[])].map(key=>[key,entry[key]??null])
));

// Accounting may publish one reviewed source set per form for the active
// organization and year. Multiple releases require selection by the host.
export function reviewedWorkingDocuments({pool,database,authorize,organizationId,year,session,operations,organization}){
 const journal=new Map(operations.map(entry=>[entry.id,entry]));
 const service=create1990Or750Accounting({pool,database,authorize,organization});
 const scope={organizationId,year,subjectId:session.subjectId,permission:'rop:draft:read'};
 async function available(releaseQuotes={}){
  const c=await pool.connect();
  try{
   if(await authorize(c,scope)!==true)return {sources:{},choices:{}};
   const {rows}=await c.query(
    "select form_id, source_ids, input->'journalBindings' as bindings, input->'organization' as profile, input#>>'{shipment,id}' as shipment_id, input#>>'{shipment,declarationReference}' as declaration, input#>>'{shipment,releaseDate}' as release_date, input#>>'{fee,kopecks}' as fee_kopecks from mirlex2_pp1990_750_accounting where organization_id=$1 and report_year=$2 and form_id=any($3)",
    [organizationId,year,forms]);
   const byForm=new Map(),blocked={};
   for(const row of rows){
    if(organization&&['id','type','inn','ogrn'].some(key=>row.profile?.[key]!==organization[key])){
     blocked[row.form_id]='REPORT_PROFILE_EVIDENCE_MISMATCH';continue;
    }
    if(row.source_ids.some(id=>journal.has(id)&&row.bindings?.[id]!==workingJournalBinding(journal.get(id)))){
     blocked[row.form_id]='VERIFIED_JOURNAL_EVIDENCE_OUTDATED';continue;
    }
    if(['PP750_INTENT_NOTICE','SURETY_299'].includes(row.form_id)&&journal.has(row.shipment_id)&&
       (!releaseQuotes[row.shipment_id]||releaseQuotes[row.shipment_id]!==row.fee_kopecks)){
     blocked[row.form_id]='VERIFIED_RELEASE_FEE_OUTDATED';continue;
    }
    const matches=byForm.get(row.form_id)??[];
    matches.push(row);byForm.set(row.form_id,matches);
   }
   const sources={},choices={};
   for(const [form,matches] of byForm){
    if(matches.length===1)sources[form]=matches[0].source_ids;
    if(!['PP750_INTENT_NOTICE','SURETY_299'].includes(form))continue;
    const options=new Map();
    for(const row of matches){
     if(!row.shipment_id||!journal.has(row.shipment_id))continue;
     options.set(row.shipment_id,options.has(row.shipment_id)?null:{
      id:row.shipment_id,date:row.release_date,reference:row.declaration,sourceIds:row.source_ids
     });
    }
    const selectable=[...options.values()].filter(Boolean);
    if(selectable.length)choices[form]=selectable;
    if(selectable.length===1&&matches.length>1)sources[form]=selectable[0].sourceIds;
   }
   return {sources,choices,blocked};
  }finally{c.release();}
 }
 return {available,prepare:request=>service.prepare({session,request}),save:request=>service.save({session,request}),download:request=>service.download({session,request})};
}
