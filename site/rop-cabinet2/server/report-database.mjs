// Test database only. Authorization and source ownership are supplied by a
// trusted server resolver, within the same SQL transaction. No public grants.
import {auditDraftHistory} from '../core/draft-history-audit.mjs';
const params=s=>[s.organizationId,s.year,s.reportId];
export function createReportDatabase({pool,authorize,verifySourceOwnership}={}){
 if(typeof pool?.connect!=='function'||typeof authorize!=='function'||typeof verifySourceOwnership!=='function')throw Error('DATABASE_CONTEXT_REQUIRED');
 async function transaction(fn){
  const c=await pool.connect();
  try{
   await c.query('BEGIN');
   if((await c.query('select current_database() as name')).rows[0].name!=='mirlex_cabinet2_test')throw Error('TEST_DATABASE_REQUIRED');
   const tx={
    authorize:s=>authorize(c,s),
    verifySourceOwnership:q=>verifySourceOwnership(c,q),
    readHead:async s=>{
     const h=await c.query('select version,digest from mirlex2_report_head where organization_id=$1 and report_year=$2 and report_id=$3 for update',params(s));
     if(!h.rowCount||h.rows[0].version===0)return null;
     const r=await c.query('select revision from mirlex2_report_revision where organization_id=$1 and report_year=$2 and report_id=$3 and version=$4 and digest=$5',[...params(s),h.rows[0].version,h.rows[0].digest]);
     if(r.rowCount!==1)throw Error('INVALID_STORED_HEAD');
     return r.rows[0].revision;
    },
    compareAndAppend:async e=>{
     const p=params(e.scope),form=e.body.formId;
     await c.query('insert into mirlex2_report_head(organization_id,report_year,report_id,form_id) values($1,$2,$3,$4) on conflict do nothing',[...p,form]);
     const h=await c.query('update mirlex2_report_head set version=$4,digest=$5 where organization_id=$1 and report_year=$2 and report_id=$3 and version=$6 and digest is not distinct from $7 and form_id=$8',[...p,e.revision.version,e.revision.digest,e.expectedVersion,e.expectedDigest,form]);
     if(h.rowCount!==1)return {accepted:false};
     await c.query('insert into mirlex2_report_revision(organization_id,report_year,report_id,version,digest,previous_digest,revision,body,source_ids,created_by) values($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10)',[...p,e.revision.version,e.revision.digest,e.revision.previousDigest,JSON.stringify(e.revision),JSON.stringify(e.body),JSON.stringify(e.sourceIds),e.scope.subjectId]);
     return {accepted:true,version:e.revision.version,digest:e.revision.digest};
    }
   };
   const value=await fn(tx,c);
   await c.query('COMMIT');return value;
  }catch(e){try{await c.query('ROLLBACK');}catch{}throw e;}finally{c.release();}
 }
 async function readSavedRevision(s){
  return transaction(async(tx,c)=>{
   if(await tx.authorize(s)!==true)throw Error('FORBIDDEN');
   const h=await c.query('select version,digest from mirlex2_report_head where organization_id=$1 and report_year=$2 and report_id=$3 for share',params(s));
   if(h.rowCount!==1||h.rows[0].version<1)return null;
   const q=await c.query('select revision,body,source_ids from mirlex2_report_revision where organization_id=$1 and report_year=$2 and report_id=$3 order by version',params(s));
   const snapshots=q.rows.map(r=>({revision:r.revision,payload:{organizationId:s.organizationId,year:s.year,reportId:s.reportId,version:r.revision.version,previousDigest:r.revision.previousDigest,body:r.body,sourceIds:r.source_ids}}));
   auditDraftHistory({organizationId:s.organizationId,year:s.year,reportId:s.reportId,snapshots,expectedHeadDigest:h.rows[0].digest});
   const r=q.rows.find(r=>r.revision.version===s.version);
   if(!r||await tx.verifySourceOwnership({scope:s,sourceIds:r.source_ids})!==true||await tx.authorize(s)!==true)return null;
   return {prepared:r.body,revision:{...r.revision,persisted:true}};
  });
 }
 return {transaction,readSavedRevision};
}
