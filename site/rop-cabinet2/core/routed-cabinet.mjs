import {route742} from './pp742-rules.mjs';
import {experiment750} from './experiment-core.mjs';
import {calculateCabinetPreview} from './cabinet-preview.mjs';
// Staging route integration. Verified classification and event evidence must come from protected server.
export function calculateRoutedCabinet(input,rateData){
 const deny=reason=>({status:"BLOCKED",reason,publicationAllowed:false,officialReportAllowed:false});
 if(!input||!Array.isArray(input.rows)||!input.rows.length||input.serverEvidenceVerified!==true)return deny("CONTEXT_REQUIRED");
 const rows=[];
 for(const row of input.rows){
  const e=row?.originEvidence;
  if(!e||e.verified!==true||e.organizationId!==input.organizationId||e.productKey!==row.productKey||e.year!==input.year||typeof e.eventDate!=="string"||e.eventDate.slice(0,4)!==String(input.year))return deny("ORIGIN_EVIDENCE_REQUIRED");
  let experimentStatus="not_applicable";
  if(e.origin==="import_non_eaeu"){
   if(!e.shipment||e.shipment.origin!==e.origin||e.shipment.releaseDate!==e.eventDate)return deny("SHIPMENT_SCOPE_CONFLICT");
   const s=experiment750(e.shipment);
   if(s.status==="APPLICABLE")experimentStatus="applicable";
   else if(s.status!=="NOT_APPLICABLE")return deny("EXPERIMENT_SCOPE_REVIEW");
   if(experimentStatus==="applicable"){
    if(row.route!=="PP750"||row.shipment?.releaseDate!==e.eventDate||JSON.stringify(row.shipment)!==JSON.stringify(e.shipment))return deny("EXPERIMENT_ROUTE_CONFLICT");
    rows.push(row);continue;
   }
   if(s.annualPackagingAggregationReview&&e.packagingAggregationVerified!==true)return deny("PACKAGING_AGGREGATION_REQUIRED");
  }
  const route=route742({origin:e.origin,eventDate:e.eventDate,reportingYear:input.year,legacyTransitionConfirmed:e.transitionVerified===true,experimentStatus});
  if(route.status!=="ROUTE"||route.form!=="PP742_APPENDIX_1"||row.route!=="PP742_APP1")return deny("ANNUAL_ROUTE_CONFLICT");
  if(row.massInput?.secondaryMode==="confirmed"&&e.origin!=="production_rf")return deny("SECONDARY_ORIGIN_CONFLICT");
  rows.push(row);
 }
 return calculateCabinetPreview({...input,rows},rateData);
}
