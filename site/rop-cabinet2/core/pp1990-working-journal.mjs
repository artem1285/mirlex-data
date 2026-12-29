import {active2414Row} from './pp2414-edition.mjs';
import {exactKgUnits,decimalUnits,sumKg,roundedKg,validJournalKg,exactRequiredKg} from './journal-mass.mjs';
import {workingRopClassification} from './working-rop-classification.mjs';
import catalog from '../../../rop-2414.json' with {type:'json'};
import rates from '../data/pp1041.v2026-03-11.json' with {type:'json'};
import experimentList from '../data/pp750-list.staging.json' with {type:'json'};
import {build1990App2Draft} from './pp1990-report.mjs';
import {attachWorkingEvidence} from './pp1990-journal-evidence.mjs';
import {addMoney,readMoney,subtractMoney} from './exact-money.mjs';
import {build742Draft} from './pp742-report.mjs';
import {build741Draft} from './pp741-report.mjs';
import {build750Draft} from './pp750-report.mjs';
import {calculateBlock2Bundle} from './block2-bundle.mjs';
import {reportOrganization} from './report-organization.mjs';
import {match750} from './experiment-scope.mjs';
import {experiment750} from './experiment-core.mjs';
import {reconcile1990Payments} from './pp1990-payment-balance.mjs';
import {lookupRate} from './rate-core.mjs';

const origin={production:'production_rf',packaging:'production_rf',eaeu:'import_eaeu',nonEaeu:'import_non_eaeu'};
const packagingNorm={2026:75,2027:100};
export function workingNormPercent(groupId,year){
 const group=catalog.groups[groupId];
 return group?.type==='product'?group.norms?.[year]:group?packagingNorm[year]:undefined;
}
const normName=name=>name.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
const byCode=new Map();
for(const row of catalog.data.filter(r=>r.section!==3&&r.okpd)){
 const key=row.section+':'+row.okpd;
 byCode.set(key,[...(byCode.get(key)??[]),row]);
}
function select(rows,name){
 if(!rows.length)return null;
 const matches=rows.filter(r=>normName(r.name)===normName(name));
 if(matches.length===1)return matches[0];
 return rows.length===1?rows[0]:null;
}
const tnCandidates=code=>catalog.data.filter(r=>r.section!==3&&r.tnRules?.some(rule=>code.startsWith(rule.codeDigits)));
// The former catalog omitted these codes. A new classification is used
// only after the operation is saved with a listed result.
export function needsGroup40Reclassification(entry){
 return ['eaeu','nonEaeu'].includes(entry.type)&&entry.ropStatus!=='listed'&&
  /^(?:O|OTHER|-)\s*\/\s*(?:0?[89]|1[0-9])$/i.test((entry.packagingMark??entry.code??'').trim());
}
export function classifyWorkingOperation(entry,review=entry.ropStatus?workingRopClassification(entry,entry.reportYear??Number(entry.date?.slice(0,4))):null){
 const reportYear=entry.reportYear??Number(entry.date?.slice(0,4));
 if(needsGroup40Reclassification(entry))return null;
 if(review?.reason==='EXCLUDED_BY_1782')return null;
 if(entry.ropStatus){
  if(review?.status!=='listed')return null;
  const match=review.positions[0];
  const row=catalog.data.find(candidate=>candidate.section===match.section&&candidate.group===match.group&&
   candidate.name===match.name&&(candidate.okpd??null)===match.okpd);
  if(match.section===3){
   const [letter,number]=match.code.split('/');
   return {...row,table:2,code:match.code,materialLetter:letter==='-'?null:letter,materialCode:String(Number(number))};
  }
  return origin[entry.type]==='production_rf'?{...row,table:1,code:match.code}:
   {...row,table:1,code:match.code,tnved:match.code,tnName:match.name,legalOkpd:row.okpd,okpd:null};
 }
 if(origin[entry.type]==='production_rf'){
  const section=entry.type==='production'?1:2;
  const row=select((byCode.get(section+':'+entry.code)??[]).filter(row=>active2414Row(row,reportYear)),entry.name);
  return row?{...row,table:1,code:row.okpd}:null;
 }
 const mark=(entry.packagingMark??entry.code).toUpperCase().match(/^([A-Z-]{1,10})\s*\/\s*(\d{1,2})$/);
 if(mark){
  const [,letter,number]=mark,code=String(Number(number));
  const rows=catalog.data.filter(r=>r.section===3&&
   (r.markings?.includes(letter)||letter==='-')&&
   (r.packagingCodes?.some(n=>Number(n)===Number(code))||
    r.packagingRanges?.some(([lo,hi])=>Number(code)>=Number(lo)&&Number(code)<=Number(hi))));
  const legalGroups=new Set(rows.map(r=>r.group));
  const named=rows.filter(r=>normName(r.name)===normName(entry.name)||normName(catalog.groups[r.group].name)===normName(entry.name));
  const row=entry.packagingGroup?rows.find(row=>row.group===entry.packagingGroup):legalGroups.size===1?rows[0]:named.length===1?named[0]:null;
  return row?{...row,table:2,code:letter+'/'+code,materialLetter:letter==='-'?null:letter,materialCode:code}:null;
 }
 if(!/^\d{10}$/.test(entry.code))return null;
 const candidates=tnCandidates(entry.code).filter(row=>active2414Row(row,reportYear));
 // A code of the form "из" and a shared code require identity beyond its prefix.
 const confirmed=candidates.filter(r=>normName(r.name)===normName(entry.name));
 const groupsForName=new Set(confirmed.map(r=>r.group));
 const direct=candidates.filter(r=>r.tnRules.some(rule=>rule.codeDigits===entry.code&&!rule.isFrom));
 const row=groupsForName.size===1?confirmed[0]:direct.length===1&&candidates.length===1?direct[0]:null;
 return row?{...row,table:1,code:entry.code,tnved:entry.code,tnName:row.name,legalOkpd:row.okpd,okpd:null}:null;
}
function workingSourceIndex(){
 const references=new Map(),documents=new Map(),explicitLines=new Set();
 return (entry,legal=Object.hasOwn(origin,entry.type)?classifyWorkingOperation(entry):null)=>{
  if(!legal||entry.archived)return false;
  const classification=[origin[entry.type],legal.table,legal.group,legal.code,legal.name];
  const reference=JSON.stringify([normName(entry.reference),...classification]);
  const position=entry.sourceLine??null;
  const positions=references.get(reference)??new Set();
  const line=position===null?null:JSON.stringify([origin[entry.type],normName(entry.reference),entry.date,position]);
  const document=entry.documentId&&!entry.importedFromWorkbook?
   JSON.stringify([entry.documentId,entry.date,...classification]):null;
  const documentLines=document?(documents.get(document)??new Set()):null;
  const overlaps=seen=>seen.has(null)||seen.has(position)||(position===null&&seen.size>0);
  const duplicate=overlaps(positions)||Boolean(documentLines&&overlaps(documentLines)||line&&explicitLines.has(line));
  positions.add(position);
  references.set(reference,positions);
  if(documentLines){
   documentLines.add(position);
   documents.set(document,documentLines);
  }
  if(line)explicitLines.add(line);
  return duplicate;
 };
}

export function workingSourceGuard(operations,exceptId){
 const record=workingSourceIndex();
 for(const entry of operations)if(entry.id!==exceptId)record(entry);
 return entry=>record(entry);
}
export function duplicatesWorkingSource(entry,operations){
 return workingSourceGuard(operations,entry.id)(entry);
}
const zeroMass={exportKg:'0',priorExportKg:'0',componentsKg:'0',defectiveKg:'0',secondaryProductKg:'0',
 selfComponentsKg:'0',transferredComponentsKg:'0',inputKg:'0',ownInputKg:'0',receivedInputKg:'0'};
const requiredText=exactRequiredKg;

export function prepareWorkingFee({organizationId,year,profile,operations,confirmedPayments=[],verifiedEvidence,asOf=new Date().toISOString().slice(0,10)}){
 const issues=[],plannedIssues=[],records=[],reports={},reportSources={},releaseQuotes={},releaseReports={},releaseChoices=[],massReleaseReports={},massReleaseChoices=[];
 const planned=entry=>typeof entry.date==='string'&&entry.date.startsWith(year+'-')&&/^\d{4}-\d{2}-\d{2}$/.test(entry.date)&&
  Number.isFinite(Date.parse(entry.date))&&new Date(entry.date).toISOString().slice(0,10)===entry.date&&entry.date>asOf;
 const actualIds=new Set(Array.isArray(operations)?operations.filter(entry=>!planned(entry)).map(entry=>entry.id):[]);
 const plannedIds=new Set(Array.isArray(operations)?operations.filter(entry=>Object.hasOwn(origin,entry.type)&&planned(entry)&&!actualIds.has(entry.id)).map(entry=>entry.id):[]);
 const fail=(reason,operationId=null)=>(plannedIds.has(operationId)?plannedIssues:issues).push({reason,operationId});
 const operationScope={},massByKind={producedGoodsKg:'0',importedGoodsKg:'0',packagingKg:'0'};
 const empty={profile,records,operationScope,massByKind,record:{grossKg:'0',exportKg:'0'},
  calculation:{asOf,requiredKg:0,requiredKgExact:'0',feeKopecks:null,recycledKg:'0',sourceRevision:rates.revision,issues,plannedIssues},
  reports,reportSources,releaseQuotes,releaseReports,releaseChoices,massReleaseReports,massReleaseChoices};
 if(!Object.hasOwn(packagingNorm,year)||!Array.isArray(operations))return empty;
 const classificationById=new Map();
 if(verifiedEvidence?.classifications!==undefined){
  if(verifiedEvidence.verified!==true||verifiedEvidence.organizationId!==organizationId||
     verifiedEvidence.year!==year||!Array.isArray(verifiedEvidence.classifications)||!Array.isArray(verifiedEvidence.sourceIds)){
   fail('VERIFIED_CLASSIFICATION_SCOPE');return empty;
  }
  for(const entry of verifiedEvidence.classifications){
   if(!entry||classificationById.has(entry.operationId)||!verifiedEvidence.sourceIds.includes(entry.operationId)||
      !verifiedEvidence.sourceIds.includes(entry.documentId)||entry.verified!==true){
    fail('VERIFIED_CLASSIFICATION_SCOPE',entry?.operationId);return empty;
   }
   classificationById.set(entry.operationId,entry);
  }
 }
 const seenIds=new Set(),recordSource=workingSourceIndex(),lines=[];
 const attachedParents=new Set(operations.map(entry=>entry.packagingParentId).filter(Boolean));
 const goodsScope=new Map();
 // Reserve actual journal references before planned ones. Planned duplicates
 // remain visible for correction, but must not suppress a valid annual row.
 for(const entry of [...operations].sort((a,b)=>Number(plannedIds.has(a.id))-Number(plannedIds.has(b.id)))){
  if(!Object.hasOwn(origin,entry.type))continue;
  const amended=year>=2027?workingRopClassification(entry,year):null;
  const review=amended?.reason==='EXCLUDED_BY_1782'?amended:needsGroup40Reclassification(entry)?
   (entry.ropStatus?{status:entry.packagingGroup?'needs_review':'not_listed'}:null):
   entry.ropStatus?workingRopClassification(entry,year):null;
  const eventOrigin=origin[entry.type];
  const legal=classifyWorkingOperation(entry,review);
  if(!legal){
   const codeOutsideExperiment=eventOrigin!=='import_non_eaeu'||
    match750(experimentList.rows,{tnved:entry.code,group:0,identityVerified:true}).status==='NO_CODE_MATCH';
   if(review?.status==='not_listed'&&(entry.packagingMark||codeOutsideExperiment)){
    goodsScope.set(entry.id,false);
    continue;
   }
   // The PP750 route of independently classified packaging is known even if
   // the parent goods still require ROP clarification. Do not waive that issue.
   if(attachedParents.has(entry.id)&&eventOrigin!=='production_rf'&&/^\d{10}$/.test(entry.code)&&
      !tnCandidates(entry.code).length&&codeOutsideExperiment){
    goodsScope.set(entry.id,false);
    if(!review)continue;
   }
   fail('CLASSIFICATION_REQUIRED',entry.id);continue;
  }
  const date=new Date(entry.date);
  if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==entry.date||
     !entry.date.startsWith(year+'-')||!validJournalKg(entry.quantity)){
   fail('INVALID_OPERATION_MASS_OR_PERIOD',entry.id);continue;
  }
  if(seenIds.has(entry.id)||recordSource(entry,legal)){fail('DUPLICATE_OPERATION_LINE',entry.id);continue;}
  seenIds.add(entry.id);
  const confirmed=classificationById.get(entry.id);
  if(confirmed&&(confirmed.group!==legal.group||confirmed.code!==(entry.packagingMark??entry.code))){
   fail('VERIFIED_CLASSIFICATION_SCOPE',entry.id);continue;
  }
  const scope=eventOrigin==='import_non_eaeu'&&legal.table===1?
   match750(experimentList.rows,{tnved:legal.tnved,group:legal.group,identityVerified:true,laundryMachine:confirmed?.laundryMachine}):null;
  if(scope?.status==='BLOCKED'){fail(scope.reason,entry.id);continue;}
  if(legal.section===1)goodsScope.set(entry.id,scope?.status==='CANDIDATE');
  lines.push({entry,legal,confirmed,origin:eventOrigin,listed:scope?.status==='CANDIDATE'});
 }
 const shipments=new Map();
 for(const line of lines){
  if(line.origin!=='import_non_eaeu'||line.legal.table!==1)continue;
  const key=JSON.stringify([line.entry.reference,line.entry.date]);
  const values=shipments.get(key)??[];
  values.push(line.listed);shipments.set(key,values);
 }
 const aggregates=new Map(),releases=new Map();
 const byOperation=new Map(operations.map(entry=>[entry.id,entry]));
 for(const line of lines){
  const {entry,legal}=line;
  if(line.origin==='import_non_eaeu'&&legal.table===2){
   const goods=entry.packagingParentId?(goodsScope.has(entry.packagingParentId)?[goodsScope.get(entry.packagingParentId)]:null):
    shipments.get(JSON.stringify([entry.reference,entry.date]));
   if(!goods||new Set(goods).size!==1){fail('PACKAGING_SHIPMENT_LINK_REQUIRED',entry.id);continue;}
   line.listed=goods[0];
  }
  const group=catalog.groups[legal.group];
  const normPercent=workingNormPercent(legal.group,year);
  const legalOkpd=legal.legalOkpd??legal.okpd;
  const tyreEvidence=legal.group===5&&legalOkpd&&!rates.group_5_special.okpd2.includes(legalOkpd)?
   {verified:true,specialRuleApplies:false}:legal.group===5?line.confirmed?.tyreEvidence:undefined;
  const rate=lookupRate(rates,year,legal.group,tyreEvidence);
  if(rate.status!=='STAGING_RATE'||!Number.isInteger(normPercent)){fail(rate.reason??'NORM_REQUIRED',entry.id);continue;}
  const fields={...zeroMass,id:entry.id,organizationId,year,table:legal.table,group:legal.group,origin:line.origin,
   name:legal.table===2?group.name:legal.name,code:legal.code,okpd:legal.okpd??null,tnved:legal.tnved??null,
   tnName:legal.tnName,materialLetter:legal.materialLetter,materialCode:legal.materialCode,materialName:legal.table===2?legal.name:undefined,
   normPercent,tyreEvidence,grossKg:'0',sourceRefs:[],shipments:[],releaseDate:entry.date,
   sourceVerified:true,classificationVerified:true,annual741RouteVerified:true};
  const shipment=line.origin==='import_non_eaeu'?{
   id:entry.id,organizationId,verified:true,kg:entry.quantity,origin:line.origin,releaseDate:entry.date,
   classificationVerified:true,kind:legal.table===2?'packaging_of_goods':legal.section===2?'packaging_as_goods':'goods',
   productListed:line.listed,packagingRopListed:legal.table===2
  }:null;
  const assessment=shipment?experiment750(shipment):null;
  if(assessment)operationScope[entry.id]={status:assessment.status,beforeRelease:assessment.beforeRelease===true,
   planned:entry.date>asOf};
  if(entry.date>asOf){
   if(assessment?.beforeRelease){
    const key=JSON.stringify([entry.reference,entry.date]);
    const release=releases.get(key)??[];
    release.push({...fields,grossKg:entry.quantity,sourceRefs:[entry.id],shipment,releaseReference:entry.reference,importDate:(entry.packagingParentId?byOperation.get(entry.packagingParentId)?.importDate:entry.importDate),preRelease741RouteVerified:true});
    releases.set(key,release);
   }
   continue;
  }
  const massKind=legal.section!==1?'packagingKg':shipment||line.origin==='import_eaeu'?'importedGoodsKg':'producedGoodsKg';
  massByKind[massKind]=sumKg([massByKind[massKind],entry.quantity]);
  const key=JSON.stringify([line.origin,legal.table,legal.group,legal.code,legal.name,rate.coefficient,assessment?.status]);
  const row=aggregates.get(key)??fields;
  aggregates.set(key,row);
  row.grossKg=sumKg([row.grossKg,entry.quantity]);
  row.sourceRefs.push(entry.id);
  if(shipment)row.shipments.push({...shipment,annualRowId:row.id});
 }
 let totalGross=0n,requiredHundredths=0n;
 const annual=[],experiment=[],calculationRows=[];
 for(const row of aggregates.values()){
  const experimentShipment=row.shipments.find(s=>experiment750(s).status==='APPLICABLE');
  const shipment=experimentShipment??row.shipments[0];
  const eventDate=shipment?.releaseDate??row.releaseDate;
  const formId=experimentShipment?'APP3_T'+row.table:row.table===2?'APP1_T3':'APP1_T1';
  const base={id:row.id,organizationId,year,group:row.group,productKey:row.id,formId,tyreEvidence:row.tyreEvidence,formRouteVerified:true,
   originEvidence:{verified:true,organizationId,year,productKey:row.id,origin:row.origin,eventDate,
    shipment,transitionVerified:row.origin==='import_non_eaeu',packagingAggregationVerified:true}};
  totalGross+=exactKgUnits(row.grossKg);requiredHundredths+=exactKgUnits(row.grossKg)*BigInt(row.normPercent);
  records.push({...row,okpd:row.okpd??row.code});
  if(experimentShipment){
   experiment.push({...row,experimentAnnualRouteVerified:true,normVerified:true,sourceRowId:row.id,
    prepaidKg:'0'});
   calculationRows.push({...base,route:'PP750',shipment,annualAggregationVerified:true,
    shipmentScopeVerified:true,massEvidenceVerified:true,experimentAmounts:{
     requiredKg:requiredText(row.grossKg,row.normPercent),prepaidKg:'0',creditedKg:'0'}});
  }else{
   annual.push({...row,experimentAnnualRoute:false});
   calculationRows.push({...base,route:'PP742_APP1',priorYear:year-1,currentKg:'0',priorKg:'0',
    identityVerified:true,currentMassVerified:true,evidenceVerified:true,allocationVerified:true,
    groupScopeVerified:true,massInput:{organizationId,year,productKey:row.id,table:'T'+row.table,
     grossKg:row.grossKg,exportKg:'0',componentsKg:'0',normPercent:row.normPercent,secondaryMode:'none',
     scopeVerified:true,massEvidenceVerified:true,normVerified:true}});
  }
 }
 const requiredKgExact=decimalUnits(requiredHundredths,11);
 const calculation={...empty.calculation,requiredKg:Number(requiredKgExact),requiredKgExact,analyticalRequiredKgExact:requiredKgExact};
 const result={...empty,record:{grossKg:decimalUnits(totalGross),exportKg:'0'},calculation};
 if(issues.length)return result;
 const profileReady=!!reportOrganization(profile,organizationId);
 const context={organizationId,year,organization:profile,serverEvidenceVerified:true,attachments:[]};
 const approved=attachWorkingEvidence({evidence:verifiedEvidence,organizationId,year,annual,experiment,calculationRows});
 if(approved.status==='BLOCKED'){fail(approved.reason,approved.rowId);return result;}
 const exactExportTotal=sumKg([...annual,...experiment].map(r=>r.exportKg));
 // PP 741: round each aggregate, not each underlying operation. Preserve exact
 // record and source journal values for analytics. All supplied evidence has
 // already been checked against exact original mass above.
 for(const row of annual){
  const c=calculationRows.find(c=>c.id===row.id);
  for(const key of ['grossKg','exportKg','priorExportKg','componentsKg','defectiveKg','secondaryProductKg','selfComponentsKg','transferredComponentsKg','inputKg','ownInputKg','receivedInputKg']){
   if(row[key]!=null)row[key]=roundedKg(row[key]);
  }
  for(const key of ['grossKg','exportKg','componentsKg'])c.massInput[key]=row[key];
 }
 const verifiedContext={...context,attachments:approved.attachments};
 const submissionDate=(year+1)+'-04-15';
 function add(form,input,rows){
  reports[form]=input;
  reportSources[form]=[...new Set([...rows.flatMap(r=>r.sourceRefs),
   ...(form==='PP1990_APP2'?[]:approved.sourceIds)])];
 }
 if(profileReady)for(const rows of releases.values()){
  const releaseDate=rows[0].releaseDate;
  const actualDates=new Set(rows.map(r=>r.importDate??null));
  // One factual date for the selected release; missing/conflicting dates remain missing.
  const importDate=actualDates.size===1?[...actualDates][0]:null;
  const byPosition=new Map();
  for(const row of rows){
   const key=JSON.stringify([row.table,row.group,row.code,row.name]);
   const old=byPosition.get(key);
   if(old){old.grossKg=sumKg([old.grossKg,row.grossKg]);old.sourceRefs.push(...row.sourceRefs);}
   else byPosition.set(key,{...row,sourceRefs:[...row.sourceRefs]});
  }
  const combined=[...byPosition.values()];
  const massInput={...context,appendix:2,rows:combined.map(r=>({...r,grossKg:roundedKg(r.grossKg)})),releaseDate,...(importDate?{importDate}:{})};
  const massReport=build741Draft(massInput);
  if(massReport.status==='BLOCKED'){for(const row of rows)fail(massReport.reason,row.id);continue;}
  const releaseId=rows[0].id;
  const choice={id:releaseId,reference:rows[0].releaseReference,date:releaseDate};
  const sourceIds=[...new Set(rows.flatMap(row=>row.sourceRefs))];
  massReleaseChoices.push(choice);
  massReleaseReports[releaseId]={input:massInput,sourceIds};
  const input={...context,submissionDate:asOf,massReport,rateData:rates,
   rows:combined.map(row=>({massRowId:row.id,table:row.table,group:row.group,tyreEvidence:row.tyreEvidence,preReleasePaymentRouteVerified:true}))};
  const quote=build1990App2Draft(input);
  if(quote.status==='BLOCKED'){for(const row of rows)fail(quote.reason,row.id);continue;}
  const kopecks=quote.tables.reduce((sum,t)=>{
   const [rubles,fraction='']=t.summary.payableRub.split('.');
   return sum+BigInt(rubles)*100n+BigInt(fraction.padEnd(2,'0'));
  },0n).toString();
  for(const row of rows)releaseQuotes[row.id]=kopecks;
  releaseChoices.push(choice);
  releaseReports[releaseId]={input,sourceIds};

 }
 if(releaseChoices.length===1){
  const selected=releaseReports[releaseChoices[0].id];
  reports.PP1990_APP2=selected.input;
  reportSources.PP1990_APP2=selected.sourceIds;
 }
 if(massReleaseChoices.length===1){
  const selected=massReleaseReports[massReleaseChoices[0].id];
  reports.PP741_APP2=selected.input;
  reportSources.PP741_APP2=selected.sourceIds;
 }
 if(!calculationRows.length)return result;
 let experimentMassReport,experimentRecyclingReport;
 if(profileReady&&experiment.length){
  experimentMassReport=build750Draft({...verifiedContext,appendix:2,rows:experiment});
  if(experimentMassReport.status==='BLOCKED'){fail(experimentMassReport.reason,experimentMassReport.rowId);return result;}
  const rows=experiment.map(r=>approved.recycling.get(r.id)).filter(Boolean);
  if(rows.length){
   experimentRecyclingReport=build750Draft({...verifiedContext,appendix:3,rows,massReport:experimentMassReport});
   if(experimentRecyclingReport.status==='BLOCKED'){fail(experimentRecyclingReport.reason,experimentRecyclingReport.rowId);return result;}
   for(const table of experimentRecyclingReport.tables)for(const r of table.rows){
    const row=calculationRows.find(c=>c.id===r.sourceRefs[0]);
    row.experimentAmounts.creditedKg=r.cells.find(cell=>cell.key==='creditedKg').value;
   }
  }
 }else if(experiment.some(r=>approved.recycling.has(r.id))){
  fail('REPORT_ORGANIZATION_REQUIRED');return result;
 }
 const bundle=calculateBlock2Bundle({organizationId,year,rows:calculationRows,
  serverEvidenceVerified:true,decisions:approved.decisions,priorExports:approved.priorExports??[],
  allocationControl:approved.allocationControl,guaranteeClaims:approved.guaranteeClaims??[]},rates);
 if(bundle.status==='BLOCKED'){fail(bundle.reason,bundle.rowId);return result;}
 const settlement=bundle.results.settlement;
 calculation.feeKopecks=settlement.totalPayableKopecks;
 calculation.moneyRoundingReviewRequired=settlement.moneyRoundingReviewRequired;
 let required=[0n,1n],credited=[0n,1n],prepaid=[0n,1n];
 const decimal=value=>{
  const [whole,fraction='']=value.split('.');
  return readMoney({numerator:whole+fraction,denominator:String(10n**BigInt(fraction.length))});
 };
 calculation.positions=settlement.details.map(detail=>{
  const row=calculationRows.find(r=>r.id===detail.id);
  const position=records.find(r=>r.id===detail.id);
  const actual=[...annual,...experiment].find(r=>r.id===detail.id);
  const exp=row.experimentAmounts;
  const norm=exp?decimal(exp.requiredKg):readMoney(detail.requiredKgExact);
  const credit=exp?decimal(exp.creditedKg):readMoney(detail.creditedKgExact);
  const payment=exp?decimal(exp.prepaidKg):[0n,1n];
  required=addMoney(required,norm);credited=addMoney(credited,credit);prepaid=addMoney(prepaid,payment);
  const rate=lookupRate(rates,year,row.group,row.tyreEvidence);
  const mass=fraction=>({numerator:String(fraction[0]),denominator:String(fraction[1])});
  const group=catalog.groups[row.group];
  const massDetail=settlement.massDetails?.find(item=>item.id===row.id);
  const secondary=massDetail?.secondaryFields;
  return {id:position.id,name:position.name,group:row.group,groupName:group.name,groupType:group.type,
   code:position.code,materialName:position.materialName??null,
   origin:position.origin,formId:row.formId,
   normBasis:group.type==='product'?{label:'ПП № 2414',url:catalog.meta.official_source}:year===2026?
    {label:'Часть 5 статьи 7 Федерального закона № 451-ФЗ',url:'https://www.consultant.ru/document/cons_doc_LAW_453992/6a73a7e61adc45fc3dd224c0e7194a1392c8b071/'}:
    {label:'Пункт 4 статьи 24.2 Федерального закона № 89-ФЗ',url:'https://www.consultant.ru/document/cons_doc_LAW_19109/5becb664d19d0c893e59dc3501754b0f828ed269/'},
   rateBasis:{label:'ПП № 1041',url:rates.source.base},
   coefficientBasis:{label:'ПП № 1041',url:year===2027?rates.source.coeff_2027:rates.source.coeff_2025_2026},
   coefficientRule:row.group===5?{label:'Пункт 8 ПП № 2392',url:rates.source.method,
    explanation:!row.tyreEvidence.specialRuleApplies?'Специальное правило для шин не применяется':
     row.tyreEvidence.officialCertificateData==='present'?'Сведения о сертификате подтверждены':'Подтверждено отсутствие сведений о сертификате'}:null,
   secondary:secondary?{coefficient:secondary.coefficient,baseKg:secondary.baseKg,share:actual.secondaryShare,
    confirmation:actual.secondaryDocs}:null,
   sourceIds:position.sourceRefs,evidenceIds:approved.sourceIds,year,normPercent:position.normPercent,
   grossKg:position.grossKg,analyticalRequiredKg:exactRequiredKg(position.grossKg,position.normPercent),exportKg:actual.exportKg,normBaseKg:massDetail?.baseKg??(exp?position.grossKg:null),
   priorExportReductionGrams:massDetail?.priorExportReductionGrams??null,feeMassKg:detail.feeBasisKgExact??detail.remainingKgExact??null,
   requiredKg:mass(norm),creditedKg:mass(credit),
   prepaidKg:mass(payment),remainingKg:mass(subtractMoney(subtractMoney(norm,credit),payment)),
   baseRubPerTonne:rate.baseRubPerTonne,coefficient:rate.coefficient,rateRevision:rate.revision,
   accrued:detail.grossFeeKopecks??detail.gross,deduction:detail.deduction??null,feeAfterDeduction:detail.feeAfterDeduction??null,nextYearCandidateKg:detail.nextYearCandidateKgExact??null};
 });
 const display=([n,d])=>Number(n)/Number(d);
 const finiteDecimal=([n,d])=>{
  const negative=n<0n;if(negative)n=-n;
  let value=String(n/d),rest=n%d,decimal='';
  while(rest&&decimal.length<24){rest*=10n;decimal+=String(rest/d);rest%=d;}
  return rest?String(Number(negative?-n:n)/Number(d)):(negative?'-':'')+value+(decimal?'.'+decimal:'');
 };
 calculation.requiredKg=display(required);
 calculation.requiredKgExact=finiteDecimal(required);
 calculation.requiredMass={numerator:String(required[0]),denominator:String(required[1])};
 calculation.recycledKg=finiteDecimal(credited);
 calculation.remainingKg=finiteDecimal(subtractMoney(subtractMoney(required,credited),prepaid));
 calculation.settlementForms=settlement.forms;
 result.record.exportKg=exactExportTotal;
 if(confirmedPayments.some(p=>approved.prepaymentKeys?.has(p.transactionId)||approved.prepaymentKeys?.has(p.documentId))){
  fail('PREPAYMENT_REUSED_AS_ANNUAL');return result;
 }
 calculation.paymentBalance=reconcile1990Payments({organizationId,year,settlement,payments:confirmedPayments});
 if(calculation.paymentBalance.status==='BLOCKED')fail(calculation.paymentBalance.reason);
 if(!profileReady){calculation.reportWarning='REPORT_ORGANIZATION_REQUIRED';return result;}
 if(annual.length){
  const source={...verifiedContext,rows:annual};
  const massReport=build741Draft({...source,appendix:1});
  if(massReport.status==='BLOCKED')fail(massReport.reason,massReport.rowId);
  else{
   add('PP741_APP1',source,annual);
   const mapping=annual.map(r=>({massRowId:r.id,calculationRowId:r.id,
    table:Number(calculationRows.find(c=>c.id===r.id).formId.at(-1))}));
   let recyclingReport;
   if(annual.some(r=>approved.recycling.has(r.id))){
    const recyclingInput={...verifiedContext,appendix:1,massReport,calculation:bundle,
     rows:annual.map((r,index)=>({id:'recycle:'+r.id,organizationId,year,group:r.group,...mapping[index],
      sourceVerified:true,recyclingEvidenceVerified:true,currentKg:'0',priorKg:'0',selfRecycledKg:'0',contractRecycledKg:'0',
      ...approved.recycling.get(r.id)}))};
    recyclingReport=build742Draft(recyclingInput);
    if(recyclingReport.status==='BLOCKED'){fail(recyclingReport.reason,recyclingReport.rowId);return result;}
    add('PP742_APP1',recyclingInput,annual);
   }
   add('PP1990_APP1',{...verifiedContext,submissionDate,massReport,recyclingReport,calculation:bundle,rows:mapping},annual);
  }
 }
 if(experimentMassReport){
  add('PP750_APP2',{...verifiedContext,rows:experiment},experiment);
  if(experimentRecyclingReport){
   add('PP750_APP3',{...verifiedContext,massReport:experimentMassReport,
    rows:experiment.map(r=>approved.recycling.get(r.id)).filter(Boolean)},experiment);
  }
  add('PP1990_APP3',{...verifiedContext,submissionDate,rateData:rates,massReport:experimentMassReport,
   recyclingReport:experimentRecyclingReport,calculation:bundle,guaranteeReportDocuments:approved.guaranteeReportDocuments??[],
   rows:experiment.map(r=>({sourceRowId:r.id,calculationRowId:r.id,table:r.table,group:r.group,tyreEvidence:r.tyreEvidence,
    securityDocument:approved.security.get(r.id)}))},experiment);
 }
 return result;
}
