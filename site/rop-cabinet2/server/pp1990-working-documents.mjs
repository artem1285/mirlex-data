import {snapshotDigest} from '../core/draft-revisions.mjs';
import {create1990Or750Accounting} from './pp1990-750-accounting.mjs';

const forms=['PP1990_APP4','PP1990_APP6','PP1990_APP8','PP750_APP3','PP750_INTENT_NOTICE','SURETY_299'];
export const isReviewedWorkingForm=form=>forms.includes(form);
export const workingJournalBinding=entry=>snapshotDigest(Object.fromEntries(
 ['id','type','date','code','name','reference','quantity','documentId','archived'].map(key=>[key,entry[key]??null])
));

// Accounting may publish one reviewed source set per form for the active
// organization and year. Multiple releases require selection by the host.
export function reviewedWorkingDocuments({pool,database,authorize,organizationId,year,session,operations}){
 const journal=new Map(operations.map(entry=>[entry.id,entry]));
 const service=create1990Or750Accounting({pool,database,authorize});
 const scope={organizationId,year,subjectId:session.subjectId,permission:'rop:draft:read'};
 async function available(releaseQuotes={}){
  const c=await pool.connect();
  try{
   if(await authorize(c,scope)!==true)return {};
   const {rows}=await c.query(
    "select form_id, source_ids, input->'journalBindings' as bindings, input#>>'{shipment,id}' as shipment_id, input#>>'{fee,kopecks}' as fee_kopecks from mirlex2_pp1990_750_accounting where organization_id=$1 and report_year=$2 and form_id=any($3)",
    [organizationId,year,forms]);
   const choices={};
   for(const row of rows){
    if(row.source_ids.some(id=>journal.has(id)&&row.bindings?.[id]!==workingJournalBinding(journal.get(id))))continue;
    if(['PP750_INTENT_NOTICE','SURETY_299'].includes(row.form_id)&&journal.has(row.shipment_id)&&
       (!releaseQuotes[row.shipment_id]||releaseQuotes[row.shipment_id]!==row.fee_kopecks))continue;
    choices[row.form_id]=Object.hasOwn(choices,row.form_id)?null:row.source_ids;
   }
   return Object.fromEntries(Object.entries(choices).filter(([,sources])=>sources));
  }finally{c.release();}
 }
 return {available,save:request=>service.save({session,request}),download:request=>service.download({session,request})};
}
