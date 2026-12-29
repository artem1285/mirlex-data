import stimulated from '../data/2094r-products.staging.json' with {type:'json'};
import mandatory from '../data/2330r-products.staging.json' with {type:'json'};
import {shareCandidates} from './mandatory-share.mjs';
// PP1991, edition 02.06.2026 effective 01.09.2026. Separate procedures.
// Registry extracts are issued by the authority, never synthesized here.
import {reportOrganization} from './report-organization.mjs';
import {exactKgUnits,roundedKg,decimalUnits} from './journal-mass.mjs';
// The separate SHARE procedure covers several legal lists. Code hits
// are merely candidates until physical scope, basis and effective date are verified.
export const procurement1224=Object.freeze({
 source:'https://www.consultant.ru/document/cons_doc_LAW_421799/ffa842e3f95b838a36bb0e567e472aa23da315/',
 effectiveFrom:'2023-01-01',types:[
 'Бумажные бытовые и санитарно-гигиенические изделия (туалетная бумага, полотенца, платки, скатерти, салфетки)',
 'Твёрдые поверхностные покрытия и благоустройство (переработанные материалы, тротуарная плитка, бордюры, ограждения)',
 'Мягкие покрытия (резиновая плитка, резиновая крошка, мягкая кровля и прочие гидроизоляционные материалы)',
 'Контейнеры и урны для мусора','Органические удобрения, почвогрунт и грунт технического назначения']
});
export function shareScopeCandidates(okpd2,year){
 const known=(data,act,kind)=>shareCandidates(data,okpd2).map(row=>({act,kind,position:row.id,name:row.name,minPercent:row.minPercent,basis:row.basis??'all_raw_materials',requiresScopeVerification:true,dateVerified:!row.amendment,dateReview:row.amendment??null}));
 return [...(year>=2024?known(stimulated,'2094-р','stimulated'):[]),...(year>=2025?known(mandatory,'2330-р','mandatory'):[])];
}
const source={edition:'2026-06-02',effectiveFrom:'2026-09-01',url:'https://www.consultant.ru/document/cons_doc_LAW_495351/',amendment:'https://base.garant.ru/414326567/'};
const keys={ROP:['productName','productOkpd2','ropBaseMassKg','totalRawMassKg','secondaryName','secondaryOkpd2','grade','qualityCharacteristics','totalUsedSecondaryKg','eligibleUsedSecondaryKg','openingStockKg','suppliers','receiptDocumentsAndUpstreamConfirmation','closingStockKg','secondaryShareRatio','note'],SHARE:['productName','productOkpd2','totalRawMassKg','secondaryName','secondaryOkpd2','grade','qualityCharacteristics','usedEligibleSecondaryKg','openingStockKg','suppliers','receiptDocumentsAndUpstreamRegistry','closingStockKg','secondaryShare','note']};
const labels={productName:'Наименование продукции',productOkpd2:'Код ОКПД 2 продукции',ropBaseMassKg:'Масса товаров, отходы от использования которых подлежат утилизации, кг (без норматива)',totalRawMassKg:'Общая масса сырья, кг',secondaryName:'Наименование вторичного сырья',secondaryOkpd2:'Код ОКПД 2 вторичного сырья',grade:'Марка, сорт',qualityCharacteristics:'Характеристики качества',totalUsedSecondaryKg:'Использовано вторичного сырья всего, кг',eligibleUsedSecondaryKg:'Масса учитываемого вторичного сырья, кг',usedEligibleSecondaryKg:'Масса учитываемого вторичного сырья, кг',openingStockKg:'Остаток на начало периода, кг',suppliers:'Поставщики',receiptDocumentsAndUpstreamConfirmation:'Документы о поступлении и подтверждении',receiptDocumentsAndUpstreamRegistry:'Документы о поступлении и реестровых записях',closingStockKg:'Остаток на конец периода, кг',secondaryShareRatio:'Доля вторичного сырья',secondaryShare:'Доля вторичного сырья',note:'Примечание'};
const str=x=>typeof x==='string'&&x.trim().length>0;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const code=x=>typeof x==='string'&&/^\d{2}(?:\.\d{2}){2}(?:\.\d{3})?$/.test(x);
const bad=(reason,rowId=null)=>({status:'BLOCKED',reason,rowId,officialReportAllowed:false,canFileWithAuthority:false});
const gram=exactKgUnits; // exact nanokilograms internally; exported *Grams fields remain in grams.
// PP1991 first rules, App. 1 sec. II note 4: round column 3 only in the application, not the material balance.
const applicationMass=roundedKg;
const applicationTables=(tables,procedure)=>procedure==='ROP'?tables.map(t=>({...t,rows:t.rows.map(r=>({...r,cells:r.cells.map(c=>c.key==='ropBaseMassKg'?{...c,value:applicationMass(c.value)}:c)}))})):tables;
const fraction=(n,d)=>{let a=n,b=d;while(b)[a,b]=[b,a%b];const g=a||1n;return {numerator:(n/g).toString(),denominator:(d/g).toString()};};
const attachmentsOk=(a,org)=>Array.isArray(a)&&a.every(x=>x&&x.organizationId===org&&x.verified===true&&str(x.name)&&str(x.documentId)&&str(x.kind))&&new Set(a.map(x=>x.documentId)).size===a.length;
export function build1991ProductionDraft({procedure,organizationId,year,organization,applicationDate,technicalConfirmation,rows,attachments,serverEvidenceVerified}={}){
 const profile=reportOrganization(organization,organizationId);
 if(!profile||!profile.roles.includes('producer')||!Object.hasOwn(keys,procedure)||!Number.isInteger(year)||year<2025||year>2030||!date(applicationDate)||applicationDate<'2026-09-01'||Number(applicationDate.slice(0,4))<year||serverEvidenceVerified!==true||!Array.isArray(rows)||!rows.length||!attachmentsOk(attachments,organizationId))return bad('APPLICATION_CONTEXT_REQUIRED');
 if(technicalConfirmation?.verified!==true||technicalConfirmation.organizationId!==organizationId||technicalConfirmation.procedure!==procedure||!str(technicalConfirmation.registryNumber)||!str(technicalConfirmation.reference))return bad('TECHNICAL_CONFIRMATION_REQUIRED');
 const columns=keys[procedure].map((key,i)=>({number:i+1,key,label:labels[key]})),groups=new Map(),ids=new Set(),sourceIds=new Set(),result=[];
 try{
 for(const r of rows){
  if(!r||!str(r.id)||ids.has(r.id)||!str(r.sourceLineId)||sourceIds.has(r.sourceLineId)||r.organizationId!==organizationId||r.year!==year||r.procedure!==procedure||r.sourceVerified!==true||r.domesticProductionVerified!==true||r.domesticSecondaryVerified!==true||r.productScopeVerified!==true||r.stockBalanceVerified!==true||!str(r.productName)||!code(r.productOkpd2)||!str(r.secondaryName)||!code(r.secondaryOkpd2)||!str(r.productKey))return bad('PRODUCT_OR_MATERIAL_SCOPE_REQUIRED',r?.id);
  ids.add(r.id);sourceIds.add(r.sourceLineId);
  const raw=gram(r.totalRawMassKg),opening=gram(r.openingStockKg),closing=gram(r.closingStockKg),used=gram(procedure==='ROP'?r.totalUsedSecondaryKg:r.usedEligibleSecondaryKg),eligible=procedure==='ROP'?gram(r.eligibleUsedSecondaryKg):used;
  if(raw===0n||eligible>used||used>raw||r.upstreamProduct===true&&r.upstreamConfirmationVerified!==true)return bad('SECONDARY_MASS_OR_UPSTREAM_CONFLICT',r.id);
  if(r.acquired===true&&(!str(r.suppliers)||!str(procedure==='ROP'?r.receiptDocumentsAndUpstreamConfirmation:r.receiptDocumentsAndUpstreamRegistry)))return bad('RECEIPT_DOCUMENT_REQUIRED',r.id);
  if(r.stockMovements){const received=gram(r.stockMovements.receivedKg),otherIn=gram(r.stockMovements.otherInKg),otherOut=gram(r.stockMovements.otherOutKg);if(opening+received+otherIn!==used+closing+otherOut)return bad('STOCK_BALANCE_CONFLICT',r.id);}
  if(procedure==='ROP'&&gram(r.ropBaseMassKg)===0n)return bad('ROP_BASE_REQUIRED',r.id);
  const old=groups.get(r.productKey)||{raw,used:0n,eligible:0n,name:r.productName,code:r.productOkpd2,base:procedure==='ROP'?r.ropBaseMassKg:null};
  if(old.raw!==raw||old.name!==r.productName||old.code!==r.productOkpd2||old.base!==(procedure==='ROP'?r.ropBaseMassKg:null))return bad('PRODUCT_TOTAL_CONFLICT',r.id);
  old.used+=used;old.eligible+=eligible;if(old.used>raw)return bad('SECONDARY_MASS_EXCEEDS_RAW',r.id);groups.set(r.productKey,old);
 }
 for(const r of rows){const g=groups.get(r.productKey),ratio=fraction(g.eligible,g.raw),field=procedure==='ROP'?'secondaryShareRatio':'secondaryShare';result.push({id:r.id,sourceRefs:[r.sourceLineId],productKey:r.productKey,cells:columns.map(c=>({...c,value:c.key===field?ratio:r[c.key]??null}))});}
 }catch{return bad('INVALID_MATERIAL_MASS');}
 return {status:'STAGING_APPLICATION_DRAFT',formId:'PP1991_'+procedure+'_PRODUCTION',organizationId,year,applicationDate,organization:profile,technicalConfirmation:{registryNumber:technicalConfirmation.registryNumber,reference:technicalConfirmation.reference},tables:applicationTables([{table:1,columns,rows:result}],procedure),attachments,source,officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
}
export function build1991TechnicalDraft({procedure,organizationId,organization,applicationDate,sites,assessmentMode,remoteAssessmentCapability,attachments,registryExemption,serverEvidenceVerified}={}){
 const profile=reportOrganization(organization,organizationId);
 if(!profile||!profile.roles.includes('producer')||!Object.hasOwn(keys,procedure)||!date(applicationDate)||applicationDate<'2026-09-01'||serverEvidenceVerified!==true||!Array.isArray(sites)||!sites.length||!['onsite','remote'].includes(assessmentMode)||assessmentMode==='remote'&&remoteAssessmentCapability!==true||!attachmentsOk(attachments,organizationId))return bad('TECHNICAL_APPLICATION_CONTEXT');
 const seen=new Set(),equipment=new Set();
 for(const s of sites){
  if(!s||!str(s.id)||seen.has(s.id)||s.organizationId!==organizationId||s.verified!==true||!str(s.address)||!/^\d{8}(?:\d{3})?$/.test(s.oktmo||'')||!Array.isArray(s.equipment)||!s.equipment.length||!Array.isArray(s.materials)||!s.materials.length||!Array.isArray(s.products)||!s.products.length||[...s.materials,...s.products].some(x=>!x||!str(x.name)||!code(x.okpd2))||typeof s.licenseRequired!=='boolean'||s.licenseRequired&&!Array.isArray(s.licenseRegistryNumbers))return bad('SITE_SCOPE_REQUIRED');
  seen.add(s.id);
  for(const e of s.equipment){if(!e||!str(e.id)||equipment.has(e.id)||!str(e.name)||!str(e.operation)||!str(e.capacity)||!str(e.capacityUnit)||!date(e.commissioningDate)||e.commissioningDate>applicationDate)return bad('EQUIPMENT_FIELDS_REQUIRED');equipment.add(e.id);}
 }
 // No automatic registry exemption; apply only if independently confirmed for this procedure and every site.
 const exempt=registryExemption?.verified===true&&registryExemption.procedure===procedure&&registryExemption.organizationId===organizationId&&registryExemption.equipmentCapacityMatched===true&&str(registryExemption.registryNumber)&&Array.isArray(registryExemption.siteIds)&&registryExemption.siteIds.length===seen.size&&new Set(registryExemption.siteIds).size===seen.size&&registryExemption.siteIds.every(id=>seen.has(id));
 const required=['equipmentTechnicalDocuments','processDocumentation','secondaryMaterialCharacteristics','operatingModesHoursAndStaff','productSpecifications','staffList','premisesRightsOrEgrnReferences'];
 if(!exempt&&required.some(k=>!attachments.some(a=>a.kind===k)))return bad('TECHNICAL_ATTACHMENTS_REQUIRED');
 return {status:'STAGING_APPLICATION_DRAFT',formId:'PP1991_'+procedure+'_TECHNICAL',organizationId,applicationDate,organization:profile,fields:{sites,assessmentMode,remoteAssessmentCapability:assessmentMode==='remote'?true:null,registryExemption:exempt?registryExemption.registryNumber:null},attachments,source,officialReportAllowed:false,canFileWithAuthority:false,requiresOfficialLayoutReview:true};
}

 // A declared annual material balance is a draft, not proof of eligibility.
 // Keep it independent of the verified production builder and credit publisher.
export function build1991DeclaredBalance({procedure,organizationId,year,organization,rows}={}){
 const profile=reportOrganization(organization,organizationId);
 if(!profile||!profile.roles.includes('producer')||!Object.hasOwn(keys,procedure)||!Number.isInteger(year)||year<2026||year>2030||!Array.isArray(rows)||!rows.length)return bad('APPLICATION_CONTEXT_REQUIRED');
 const columns=keys[procedure].map((key,i)=>({number:i+1,key,label:labels[key]}));
 const groups=new Map(),ids=new Set(),sources=new Set();
 try{
  for(const r of rows){
   if(!r||!str(r.id)||ids.has(r.id)||!str(r.sourceLineId)||sources.has(r.sourceLineId)||r.organizationId!==organizationId||r.year!==year||r.procedure!==procedure||!str(r.productKey)||!str(r.productName)||!code(r.productOkpd2)||!str(r.secondaryName)||!code(r.secondaryOkpd2))return bad('PRODUCT_OR_MATERIAL_SCOPE_REQUIRED',r?.id);
   ids.add(r.id);sources.add(r.sourceLineId);
   const raw=gram(r.totalRawMassKg),opening=gram(r.openingStockKg),closing=gram(r.closingStockKg);
   const used=gram(procedure==='ROP'?r.totalUsedSecondaryKg:r.usedEligibleSecondaryKg);
   const eligible=procedure==='ROP'?gram(r.eligibleUsedSecondaryKg):used;
   const received=gram(r.receivedKg),otherIn=gram(r.otherInKg),otherOut=gram(r.otherOutKg);
   if(raw===0n||eligible>used||used>raw||opening+received+otherIn!==used+closing+otherOut)return bad('STOCK_BALANCE_CONFLICT',r.id);
   if(procedure==='ROP'&&gram(r.ropBaseMassKg)===0n)return bad('ROP_BASE_REQUIRED',r.id);
   const g=groups.get(r.productKey)||{raw,used:0n,eligible:0n,opening:0n,received:0n,otherIn:0n,otherOut:0n,closing:0n,name:r.productName,code:r.productOkpd2,base:procedure==='ROP'?r.ropBaseMassKg:null};
   if(g.raw!==raw||g.name!==r.productName||g.code!==r.productOkpd2||g.base!==(procedure==='ROP'?r.ropBaseMassKg:null))return bad('PRODUCT_TOTAL_CONFLICT',r.id);
   g.used+=used;g.eligible+=eligible;g.opening+=opening;g.received+=received;g.otherIn+=otherIn;g.otherOut+=otherOut;g.closing+=closing;if(g.used>raw)return bad('SECONDARY_MASS_EXCEEDS_RAW',r.id);
   groups.set(r.productKey,g);
  }
  const field=procedure==='ROP'?'secondaryShareRatio':'secondaryShare';
  const output=rows.map(r=>({id:r.id,sourceRefs:[r.sourceLineId],productKey:r.productKey,cells:columns.map(c=>({...c,value:c.key===field?fraction(groups.get(r.productKey).eligible,groups.get(r.productKey).raw):r[c.key]??null}))}));
  const productBalances=[...groups.entries()].map(([productKey,g])=>({productKey,productName:g.name,productOkpd2:g.code,...(procedure==='SHARE'?{scopeCandidates:shareScopeCandidates(g.code,year),scopeReviewRequired:true}:{}),totalRawGrams:decimalUnits(g.raw,6),usedSecondaryGrams:decimalUnits(g.used,6),eligibleSecondaryGrams:decimalUnits(g.eligible,6),openingStockGrams:decimalUnits(g.opening,6),receivedGrams:decimalUnits(g.received,6),otherInflowGrams:decimalUnits(g.otherIn,6),otherOutflowGrams:decimalUnits(g.otherOut,6),closingStockGrams:decimalUnits(g.closing,6),secondaryShare:fraction(g.eligible,g.raw),sourceRefs:rows.filter(r=>r.productKey===productKey).map(r=>r.sourceLineId)}));
  return {status:'STAGING_DECLARED_MATERIAL_BALANCE',productBalances,formId:'PP1991_'+procedure+'_APP1',organizationId,year,organization:profile,tables:[{table:1,columns,rows:output}],source,officialReportAllowed:false,canFileWithAuthority:false,publicationAllowed:false,requiresTechnicalConfirmation:true,requiresOfficialLayoutReview:true,...(procedure==='SHARE'?{procurement1224}: {})};
 }catch{return bad('INVALID_MATERIAL_MASS');}
}

 // Applicant-declared technical dossier. No registry exemption or verified
 // authority decision is inferred from a number or an uploaded document.
export function build1991DeclaredTechnical({procedure,organizationId,year,organization,applicationDate,sites,assessmentMode,remoteAssessmentCapability,attachments=[]}={}){
 const profile=reportOrganization(organization,organizationId);
 if(!profile||!profile.roles.includes('producer')||!Object.hasOwn(keys,procedure)||!Number.isInteger(year)||year<2026||year>2030||!date(applicationDate)||applicationDate<'2026-09-01'||Number(applicationDate.slice(0,4))!==year||!Array.isArray(sites)||!sites.length||sites.length>100||!['onsite','remote'].includes(assessmentMode)||assessmentMode==='remote'&&remoteAssessmentCapability!==true||!Array.isArray(attachments))return bad('TECHNICAL_APPLICATION_CONTEXT');
 const seen=new Set(),equipment=new Set(),cleanSites=[];
 const kinds=['equipmentTechnicalDocuments','equipmentRightsIfAvailable','processDocumentation','licensesIfRequiredAndNotInRegistry','chemicalSafetySheetsIfApplicable','secondaryMaterialCharacteristics','operatingModesHoursAndStaff','productSpecifications','energyMeterDocumentsIfInstalled','staffList','premisesRightsOrEgrnReferences','additional'];
 const refs=new Set(),copies=[];
 for(const a of attachments){
  if(!a||a.organizationId!==organizationId||!str(a.documentId)||!Number.isSafeInteger(a.version)||a.version<1||!str(a.name)||!/^\w{64}$/.test(a.sha256||'')||!/^[a-f0-9]{64}$/.test(a.sha256)||!kinds.includes(a.kind))return bad('TECHNICAL_ATTACHMENT_SCOPE');
  const ref=JSON.stringify([a.documentId,a.version]);if(refs.has(ref))return bad('DUPLICATE_TECHNICAL_ATTACHMENT');refs.add(ref);
  copies.push({documentId:a.documentId,version:a.version,name:a.name,sha256:a.sha256,kind:a.kind});
 }
 for(const s of sites){
  if(!s||!str(s.id)||seen.has(s.id)||s.organizationId!==organizationId||!str(s.address)||!/^\d{8}(?:\d{3})?$/.test(s.oktmo||'')||!Array.isArray(s.equipment)||!s.equipment.length||!Array.isArray(s.materials)||!s.materials.length||!Array.isArray(s.products)||!s.products.length||[...s.materials,...s.products].some(x=>!x||!str(x.name)||!code(x.okpd2))||typeof s.licenseRequired!=='boolean'||s.licenseRequired&&(!Array.isArray(s.licenseRegistryNumbers)||!s.licenseRegistryNumbers.every(str)))return bad('SITE_SCOPE_REQUIRED');
  seen.add(s.id);
  const items=[];
  for(const e of s.equipment){
   if(!e||!str(e.id)||equipment.has(e.id)||!str(e.name)||!str(e.operation)||!str(e.capacity)||!/^\d{1,15}(?:[.,]\d{1,6})?$/.test(e.capacity)||Number(e.capacity.replace(',','.'))<=0||!str(e.capacityUnit)||!date(e.commissioningDate)||e.commissioningDate>applicationDate)return bad('EQUIPMENT_FIELDS_REQUIRED');
   equipment.add(e.id);items.push({id:e.id,name:e.name,operation:e.operation,capacity:e.capacity,capacityUnit:e.capacityUnit,commissioningDate:e.commissioningDate});
  }
  cleanSites.push({id:s.id,address:s.address,oktmo:s.oktmo,cadastralNumber:s.cadastralNumber??null,equipment:items,materials:s.materials.map(x=>({name:x.name,okpd2:x.okpd2})),products:s.products.map(x=>({name:x.name,okpd2:x.okpd2})),licenseRequired:s.licenseRequired,licenseRegistryNumbers:s.licenseRequired?s.licenseRegistryNumbers:[],recyclerRegistryNumber:s.recyclerRegistryNumber??null});
 }
 const required=['equipmentTechnicalDocuments','processDocumentation','secondaryMaterialCharacteristics','operatingModesHoursAndStaff','productSpecifications','staffList','premisesRightsOrEgrnReferences'];
 const missingAttachments=required.filter(k=>!copies.some(a=>a.kind===k));
 // An applicant may save an incomplete draft without a registry number. This is not a licence verification.
 // A required licence cannot be silently omitted from the applicant's dossier.
 // Registry numbers are applicant declarations, not independently verified evidence.
 if(cleanSites.some(s=>s.licenseRequired)&&!copies.some(a=>a.kind==='licensesIfRequiredAndNotInRegistry'))missingAttachments.push('licensesIfRequiredAndNotInRegistry');
 const missingLicenseRegistrySiteIds=cleanSites.filter(s=>s.licenseRequired&&!s.licenseRegistryNumbers.length).map(s=>s.id);
 return {status:'STAGING_DECLARED_TECHNICAL_DRAFT',formId:'PP1991_'+procedure+'_TECHNICAL',organizationId,year,organization:profile,applicationDate,fields:{sites:cleanSites,assessmentMode,remoteAssessmentCapability:assessmentMode==='remote'?true:null,missingAttachments,missingLicenseRegistrySiteIds,registryExemption:null},attachments:copies,source,officialReportAllowed:false,canFileWithAuthority:false,publicationAllowed:false,requiresOfficialLayoutReview:true,requiresTechnicalConfirmation:true};
}


/**
 * Applicant's production statement assembled only from a separately validated
 * declared balance. Neither a technical dossier nor a registry number is
 * treated as an authority decision or permission to apply a coefficient.
 */
export function build1991DeclaredProduction({procedure,organizationId,year,organization,applicationDate,balance,technicalRevision,attachments=[]}={}){
 const profile=reportOrganization(organization,organizationId);
 const formId='PP1991_'+procedure+'_PRODUCTION';
 if(!profile||!profile.roles.includes('producer')||!Object.hasOwn(keys,procedure)||
    !Number.isInteger(year)||year<2026||year>2030||!date(applicationDate)||
    applicationDate<'2026-09-01'||(procedure==='ROP'?Number(applicationDate.slice(0,4))<year:Number(applicationDate.slice(0,4))!==year)||
    balance?.status!=='STAGING_DECLARED_MATERIAL_BALANCE'||
    balance.formId!=='PP1991_'+procedure+'_APP1'||balance.organizationId!==organizationId||
    balance.year!==year||!Array.isArray(balance.productBalances)||!balance.productBalances.length||
    !Array.isArray(balance.tables?.[0]?.rows)||!balance.tables[0].rows.length||
    !technicalRevision||technicalRevision.formId!=='PP1991_'+procedure+'_TECHNICAL'||
    !Number.isSafeInteger(technicalRevision.version)||technicalRevision.version<1||
    !/^[a-f0-9]{64}$/.test(technicalRevision.digest??'')||
    !Array.isArray(attachments)||attachments.length>100)
   return bad('PRODUCTION_DECLARATION_CONTEXT');
 const refs=new Set(),copies=[];
 for(const a of attachments){
  if(!a||a.organizationId!==organizationId||!str(a.documentId)||!Number.isSafeInteger(a.version)||a.version<1||
     !str(a.name)||!str(a.kind)||!(/^[a-f0-9]{64}$/.test(a.sha256||'')))return bad('PRODUCTION_ATTACHMENT_SCOPE');
  const key=a.documentId+':'+a.version;
  if(refs.has(key))return bad('DUPLICATE_PRODUCTION_ATTACHMENT');
  refs.add(key);copies.push({documentId:a.documentId,version:a.version,name:a.name,kind:a.kind,sha256:a.sha256});
 }
 return {status:'STAGING_DECLARED_PRODUCTION_DRAFT',formId,organizationId,year,organization:profile,
  applicationDate,technicalDossier:{formId:technicalRevision.formId,version:technicalRevision.version,digest:technicalRevision.digest},
  materialBalanceFormId:balance.formId,productBalances:balance.productBalances,
  tables:applicationTables(balance.tables,procedure),attachments:copies,source,
  officialReportAllowed:false,canFileWithAuthority:false,publicationAllowed:false,
  requiresTechnicalConfirmation:true,requiresOfficialLayoutReview:true,
  warning:'Заявление заявителя: сведения и право на коэффициент ведомством не подтверждены'};
}
