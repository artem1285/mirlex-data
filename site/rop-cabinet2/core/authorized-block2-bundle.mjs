import {attachCalculationReview} from './block2-exceptions.mjs';
// Protected server adapter for Cabinet 2 block 2. Not an HTTP route.
// The transport authenticates the session; browser supplies only opaque row IDs.
import {principalContextLoader} from './principal-context-loader.mjs';
import {resolveEvidenceManifest} from './evidence-resolver.mjs';
import {calculateBlock2Bundle} from './block2-bundle.mjs';
const safe=x=>typeof x==='string' && /^[a-zA-Z0-9._:-]{1,160}$/.test(x);
const deny=(reason)=>({status:'BLOCKED',reason,publicationAllowed:false,
 officialReportAllowed:false,canFileWithAuthority:false});
export async function authorizedBlock2Bundle(request,principal,authorize,loadRows,resolveDocument){
 if(!safe(principal?.subjectId)||!safe(request?.organizationId)||
  !Number.isInteger(request.year)||!Array.isArray(request.rowIds)||
  request.rowIds.length===0||request.rowIds.length>1000||
  request.rowIds.some(x=>!safe(x))||
  new Set(request.rowIds).size!==request.rowIds.length||
  typeof authorize!=='function'||typeof loadRows!=='function'||
  typeof resolveDocument!=='function')return deny('AUTHENTICATED_SERVER_REQUEST_REQUIRED');
 let trusted;
 try{
  const loader=await principalContextLoader(principal,authorize,loadRows);
  trusted=await loader({organizationId:request.organizationId,year:request.year,
   rowIds:[...request.rowIds]});
 }catch{return deny('AUTHORIZATION_OR_CONTEXT_LOAD_REJECTED');}
 if(!trusted||trusted.authenticated!==true||
   trusted.subjectId!==principal.subjectId||
   trusted.organizationId!==request.organizationId||trusted.year!==request.year||
   !Array.isArray(trusted.rows)||trusted.rows.length!==request.rowIds.length||
   !Array.isArray(trusted.decisions)||!trusted.rateData)return deny('SERVER_CONTEXT_REJECTED');
 const ids=new Set(request.rowIds);
 if(trusted.rows.some(x=>!x||!ids.has(x.id)||!safe(x.productKey)||
     !safe(x.sourceReportId))||new Set(trusted.rows.map(x=>x.id)).size!==ids.size)
   return deny('SERVER_ROW_SCOPE_REJECTED');
 const manifest=await resolveEvidenceManifest({
  organizationId:request.organizationId,year:request.year,
  rows:trusted.rows.map(r=>({
   id:r.id,organizationId:r.organizationId,year:r.year,
   productKey:r.productKey,sourceReportId:r.sourceReportId,evidence:r.evidence
  }))
 },resolveDocument);
 if(manifest.status!=='STAGING_MANIFEST')return deny(manifest.reason);
 const source={
  organizationId:trusted.organizationId,year:trusted.year,
  rows:trusted.rows,decisions:trusted.decisions,serverEvidenceVerified:true,
  priorExports:trusted.priorExports,actChecks:trusted.actChecks,
  allocationControl:trusted.allocationControl,
  guaranteeClaims:trusted.guaranteeClaims,massEntries:trusted.massEntries,
  shareChecks:trusted.shareChecks,costQuotes:trusted.costQuotes
 };
 const result=calculateBlock2Bundle(source,trusted.rateData,trusted.shareCatalog);
 if(result.status!=='STAGING_BLOCK2_BUNDLE')return attachCalculationReview(deny(result.reason));
 return {...result,evidenceManifest:manifest,publicationAllowed:false,
  officialReportAllowed:false,canFileWithAuthority:false,
  serverSessionBound:true,requiresPersistentClaimReservation:true};
}
