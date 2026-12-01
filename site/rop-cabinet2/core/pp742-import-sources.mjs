import {aggregateImportSourceLines} from './import-source-aggregation.mjs';
import {build742Draft} from './pp742-report.mjs';

// Trusted server boundary: the caller must load and verify source records
// against the authenticated organization's protected accounting store.
const blocked=(reason,rowId=null)=>({status:'BLOCKED',reason,rowId,officialReportAllowed:false,canFileWithAuthority:false});
// Compare mass values by exact grams, not textual decimal formatting.
// This accepts 4, 4.0 and 4.000 as the same amount without floating point.
const grams=x=>{
 if(typeof x!=='string'||!/^\d{1,20}(?:\.\d{1,3})?$/.test(x))return null;
 const [whole,fraction='']=x.split('.');
 return BigInt(whole)*1000n+BigInt(fraction.padEnd(3,'0'));
};
const sameMass=(a,b)=>{const x=grams(a),y=grams(b);return x!==null&&y!==null&&x===y;};
const idsEqual=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&[...a].sort().every((v,i)=>v===[...b].sort()[i]);
export function build742DraftFromImportSources(args={},sourceLines=[]){
 if(args.appendix!==2||!Number.isInteger(args.year)||args.year<2028)return blocked('PROSPECTIVE_IMPORT_ROUTE_REQUIRED');
 let aggregates;
 try{aggregates=aggregateImportSourceLines({organizationId:args.organizationId,year:args.year,lines:sourceLines});}
 catch(e){return blocked(e.message||'IMPORT_SOURCE_AGGREGATION_FAILED');}
 if(!Array.isArray(args.rows)||args.rows.length!==aggregates.length)return blocked('IMPORT_ROW_COVERAGE_CONFLICT');
 const byRow=new Map(aggregates.map(a=>[a.rowId,a]));
 const usedDocs=new Set();
 const usedRows=new Set();
 const rows=[];
 for(const row of args.rows){
  if(typeof row?.id!=='string'||usedRows.has(row.id))return blocked('IMPORT_REPORT_ROW_DUPLICATE',row?.id??null);
  usedRows.add(row.id);
  const a=byRow.get(row.id);
  if(!a||row.massRowId!==a.rowId||!sameMass(row.importMassFields?.grossKg,a.grossKg)||!idsEqual(row.importSourceDocumentIds,a.documentIds))return blocked('IMPORT_SOURCE_RECONCILIATION_CONFLICT',row?.id);
  if(a.documentIds.some(d=>usedDocs.has(d)))return blocked('IMPORT_DOCUMENT_SHARED_ACROSS_ROWS',row.id);
  a.documentIds.forEach(d=>usedDocs.add(d));
  rows.push({...row,annualImportAggregationVerified:true,sourceDocumentOwnershipVerified:true,importSourceDocumentIds:a.documentIds});
 }
 return build742Draft({...args,rows});
}
