import {workingJournalBinding} from './pp1990-working-documents.mjs';

// The existing publisher may attach a coherent calculation input to one
// verified snapshot. The SQL view validates ownership and source versions.
export async function loadWorkingEvidence({pool,organizationId,year,operations}){
 const {rows}=await pool.query(
  `select source_ids, input->'workingEvidence' as evidence, input->'journalBindings' as bindings
     from mirlex2_pp1990_750_accounting
    where organization_id=$1 and report_year=$2
      and form_id in ('PP1990_APP1','PP1990_APP3')
      and jsonb_typeof(input->'workingEvidence')='object' limit 2`,
  [organizationId,year]);
 if(!rows.length)return {};
 if(rows.length!==1)return {reason:'VERIFIED_JOURNAL_EVIDENCE_AMBIGUOUS'};
 const snapshot=rows[0],journal=new Map(operations.map(r=>[r.id,r]));
 const sourceIds=new Set(snapshot.source_ids);
 const bindings=snapshot.bindings;
 if(!bindings||typeof bindings!=='object'||Array.isArray(bindings))
  return {reason:'VERIFIED_JOURNAL_EVIDENCE_OUTDATED'};
 const bound=new Set([...snapshot.source_ids.filter(id=>journal.has(id)),...Object.keys(bindings)]);
 if(!bound.size||[...bound].some(id=>{
  const operation=journal.get(id);
  return !sourceIds.has(id)||!operation||operation.archived||bindings[id]!==workingJournalBinding(operation);
 }))
  return {reason:'VERIFIED_JOURNAL_EVIDENCE_OUTDATED'};
 return {evidence:{...snapshot.evidence,sourceIds:snapshot.source_ids,organizationId,year,verified:true}};
}
