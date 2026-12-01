import {check742Act} from './pp742-rules.mjs';
import {massGrams} from './mass-rounding.mjs';

const validText=value=>typeof value==='string'&&value.trim().length>0;
const kg=grams=>{
 const whole=grams/1000n;
 const fraction=(grams%1000n).toString().padStart(3,'0').replace(/0+$/,'');
 return fraction?whole+'.'+fraction:whole.toString();
};

// All records are supplied by the existing authenticated report context loader.
export function pp742AccountingInput(scope,input){
 const {recyclingAccounting,...context}=input;
 const {operations,documents,priorBalances}=recyclingAccounting??{};
 if(![context.rows,operations,documents,priorBalances].every(Array.isArray))
  throw Error('PP742_ACCOUNTING_REQUIRED');
 const scopedIds=new Set(scope.sourceIds);
 const matchingScope=item=>item?.organizationId===scope.organizationId&&item.year===scope.year;
 const rows=new Map(context.rows.map(row=>[row?.id,row]));
 if(rows.size!==context.rows.length||context.rows.some(row=>!matchingScope(row)||!validText(row.id)))
  throw Error('PP742_ACCOUNTING_SCOPE');
 const documentById=new Map();
 for(const document of documents){
  if(!matchingScope(document)||document.verified!==true||!scopedIds.has(document.documentId)||
   !validText(document.name)||documentById.has(document.documentId))throw Error('PP742_DOCUMENT_SCOPE');
  documentById.set(document.documentId,document);
 }
 const usedDocuments=new Map();
 const resolveDocument=(id,kind)=>{
  const document=documentById.get(id);
  if(document?.kind!==kind)throw Error('PP742_SUPPORTING_DOCUMENT_REQUIRED');
  usedDocuments.set(id,{documentId:id,name:document.name,verified:true});
  return document.name;
 };

 const byRow=new Map();
 for(const operation of operations){
  const row=rows.get(operation?.rowId);
  if(!row||!matchingScope(operation)||operation.verified!==true||
   operation.registryVerified!==true||operation.allocationVerified!==true||
   operation.group!==row.group||operation.obligationId!==(row.calculationRowId||row.massRowId))
   throw Error('PP742_OPERATION_SCOPE');
  const actRefs=resolveDocument(operation.actDocumentId,'recycling_act');
  const contractRefs=operation.mode==='contract'?resolveDocument(operation.contractDocumentId,'recycling_contract'):null;
  if(operation.mode==='self'&&operation.contractDocumentId!=null)throw Error('PP742_OPERATION_SCOPE');
  const dateCheck=check742Act({
   periodStart:scope.year+'-01-01',periodEnd:scope.year+'-12-31',submissionDate:context.submissionDate,
   actDate:operation.actDate,recyclingDate:operation.recyclingDate,external:operation.mode==='contract',
   actPresent:true,contractPresent:contractRefs!==null,recyclerExcludedOn:operation.recyclerExcludedOn
  });
  if(dateCheck.status!=='PRELIMINARY_PASS'||operation.actDate<operation.recyclingDate)
   throw Error('PP742_ACT_DATE_OR_PERIOD');
  const entries=byRow.get(row.id)??[];
  entries.push({...operation,actRefs,contractRefs});
  byRow.set(row.id,entries);
 }
 const creditByRow=new Map(),usedPriorSources=new Set();
 for(const credit of priorBalances){
  const row=rows.get(credit?.rowId);
  if(!row||!matchingScope(credit)||credit.verified!==true||credit.reservationVerified!==true||
   credit.sourceYear!==scope.year-1||!['PP742_APP1','PP742_APP2'].includes(credit.sourceFormId)||
   (credit.sourceFormId==='PP742_APP2'&&credit.sourceYear<2028)||credit.group!==row.group||credit.identityVerified!==true||
   !validText(credit.sourceRowId)||!scopedIds.has(credit.sourceReportId)||creditByRow.has(row.id))
   throw Error('PP742_PRIOR_BALANCE_SCOPE');
  const sourceKey=JSON.stringify([credit.sourceReportId,credit.sourceRowId]);
  if(usedPriorSources.has(sourceKey))throw Error('PP742_PRIOR_BALANCE_REUSED');
  usedPriorSources.add(sourceKey);
  const grams=massGrams(credit.creditedKg,'kg');
  if(grams>massGrams(credit.certifiedExcessKg,'kg'))throw Error('PP742_PRIOR_BALANCE_EXCEEDED');
  creditByRow.set(row.id,grams);
 }

 const resultingRows=context.rows.map(row=>{
  const recyclerLines=byRow.get(row.id)??[];
  let self=0n,contract=0n;
  for(const operation of recyclerLines){
   self+=massGrams(operation.selfRecycledKg,'kg');
   contract+=massGrams(operation.contractRecycledKg,'kg');
  }
  const prior=creditByRow.get(row.id)??0n;
  const values={selfRecycledKg:self,contractRecycledKg:contract,currentKg:self+contract,priorKg:prior};
  for(const [field,value] of Object.entries(values)){
   if(row[field]!=null&&massGrams(row[field],'kg')!==value)throw Error('PP742_ACCOUNTING_MASS_CONFLICT');
  }
  return {...row,...Object.fromEntries(Object.entries(values).map(([field,value])=>[field,kg(value)])),
   recyclerLines:recyclerLines.length?recyclerLines:undefined,priorReportVerified:creditByRow.has(row.id)};
 });
 for(const attachment of context.attachments??[]){
  if(!matchingScope(attachment)||attachment.verified!==true||!scopedIds.has(attachment.documentId)||
   !validText(attachment.name))throw Error('PP742_DOCUMENT_SCOPE');
  const old=usedDocuments.get(attachment.documentId);
  if(old&&old.name!==attachment.name)throw Error('PP742_DOCUMENT_SCOPE');
  usedDocuments.set(attachment.documentId,{documentId:attachment.documentId,name:attachment.name,verified:true});
 }
 return {...context,rows:resultingRows,attachments:[...usedDocuments.values()]};
}
