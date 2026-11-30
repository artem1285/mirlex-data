// Isolated Block 3 document export: deterministic JSON package, never a government filing.
import {snapshotDigest} from './draft-revisions.mjs';
const id=s=>typeof s==='string'&&/^[A-Za-z0-9._:-]{1,160}$/.test(s);
const supported=new Set(['PP741_APP1','PP741_APP2','PP742_APP1','PP742_APP2','PP1990_APP1','PP1990_APP2','PP1990_APP3','PP750','PP1486','PP1991_ROP','PP1991_SHARE','ACT762']);
const fail=reason=>({status:'BLOCKED',reason,officialReportAllowed:false,canFileWithAuthority:false});
export function buildReportPackage({organizationId,year,report,revision,sourceIds=[]}={}){
 if(!id(organizationId)||!Number.isInteger(year)||year<2024||year>2100||!report||report.status!=='STAGING_REPORT_DRAFT'||!supported.has(report.formId)||report.organizationId!==organizationId||report.year!==year)return fail('REPORT_SCOPE_REQUIRED');
 if(!revision||revision.status!=='DRAFT'||revision.organizationId!==organizationId||revision.year!==year||!id(revision.reportId)||!Number.isSafeInteger(revision.version)||revision.version<1||!/^[a-f0-9]{64}$/.test(revision.digest))return fail('REVISION_REQUIRED');
 if(!Array.isArray(sourceIds)||sourceIds.some(s=>!id(s))||new Set(sourceIds).size!==sourceIds.length)return fail('SOURCE_IDS_INVALID');
 // Bind the export to the exact immutable revision body and its evidence identifiers.
 // A revision identifier alone must never authorize exporting a different report.
 const revisionPayload={organizationId,year,reportId:revision.reportId,version:revision.version,previousDigest:revision.previousDigest??null,sourceIds:[...sourceIds].sort(),body:report};
 try{if(snapshotDigest(revisionPayload)!==revision.digest)return fail('REVISION_CONTENT_MISMATCH');}
 catch{return fail('UNSAFE_REPORT_CONTENT');}
 if(!Array.isArray(report.tables)||!report.tables.length||report.tables.some(t=>!Array.isArray(t.columns)||!Array.isArray(t.rows)||t.rows.some(r=>!Array.isArray(r.cells)||r.cells.length!==t.columns.length||r.cells.some((c,i)=>c.key!==t.columns[i].key||c.number!==t.columns[i].number))))return fail('REPORT_TABLE_SHAPE_INVALID');
 try{
  const payload={schema:'mirlex.report-package.v1',organizationId,year,formId:report.formId,revision:{reportId:revision.reportId,version:revision.version,digest:revision.digest,previousDigest:revision.previousDigest},sourceIds:[...sourceIds].sort(),report};
  const digest=snapshotDigest(payload);
  return {status:'STAGING_EXPORT_PACKAGE',fileName:`${report.formId}-${year}-v${revision.version}-${digest.slice(0,12)}.json`,content:JSON.stringify({payload,digest},null,2)+'\n',digest,officialReportAllowed:false,canFileWithAuthority:false};
 }catch{return fail('UNSAFE_REPORT_CONTENT');}
}
export function verifyReportPackage(content){
 try{const parsed=JSON.parse(content);if(!parsed||!parsed.payload||typeof parsed.digest!=='string')return false;return snapshotDigest(parsed.payload)===parsed.digest&&parsed.payload.schema==='mirlex.report-package.v1';}catch{return false;}
}
