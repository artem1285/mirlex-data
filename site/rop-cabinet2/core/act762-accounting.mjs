const text=value=>typeof value==='string'&&value.trim().length>0;
const microKg=value=>{
 if(typeof value!=='string'||!/^\d{1,15}(?:[.,]\d{1,6})?$/.test(value))throw Error('INVALID_ACCOUNTING_MASS');
 const [whole,fraction='']=value.split(/[.,]/);
 return BigInt(whole)*1000000n+BigInt(fraction.padEnd(6,'0'));
};
export function checkAct762Accounting({act,accounting,sourceIds}){
 if(!accounting||!Array.isArray(accounting.rows)||!Array.isArray(sourceIds))throw Error('ACT_ACCOUNTING_REQUIRED');
 const allowed=new Set(sourceIds);
 const inScope=item=>item?.organizationId===act.organizationId&&item.year===act.reportingYear&&item.verified===true;
 if(!act.ownInfrastructure){
  const contract=accounting.contract;
  if(!inScope(contract)||!allowed.has(contract.documentId)||contract.number!==act.contractNumber||
     contract.date!==act.contractDate||contract.executorInn!==act.executorInn||contract.customerInn!==act.customerInn||
     contract.periodCovered!==true)throw Error('ACT_CONTRACT_EVIDENCE');
 }
 const allRows=act.sites.flatMap(site=>site.rows.map(row=>[row.id,{row,site}]));
 // This exported check must reject ambiguous IDs even if structural validation was bypassed.
 if(allRows.some(([id])=>!text(id))||new Set(allRows.map(([id])=>id)).size!==allRows.length)
  throw Error('ACT_ACCOUNTING_DUPLICATE_ROW_ID');
 const expected=new Map(allRows);
 if(accounting.rows.length!==expected.size)throw Error('ACT_ACCOUNTING_COVERAGE');
 const used=new Set();
 const consumed=new Map();
 const rows=[];
 for(const item of accounting.rows){
  const entry=expected.get(item?.rowId);
  if(!entry||!inScope(item)||!allowed.has(item.documentId)||!text(item.operationId)||!text(item.reservationSourceId)||
     used.has(item.operationId))throw Error('ACT_ACCOUNTING_ROW_SCOPE');
  const {row,site}=entry;
  if(item.registrySiteId!==site.registrySiteId||item.group!==row.ropGroup||
     item.inputKind!==row.inputKind||item.inputCode!==row.inputCode||item.productCode!==row.productOkpd2||
     (item.secondaryCode??'')!==(row.secondaryOkpd2??'')||item.converterVerified!==true||!text(item.converterEdition))
   throw Error('ACT_CONVERTER_MAPPING');
  const accepted=microKg(row.acceptedKg), product=microKg(row.productKg);
  if(accepted!==microKg(item.acceptedKg)||product!==microKg(item.productKg)||
     microKg(row.secondaryUsedKg||'0')!==microKg(item.secondaryUsedKg||'0'))
   throw Error('ACT_ACCOUNTING_MASS_CONFLICT');
  const capacity=microKg(item.sourceAvailableKg);
  const old=consumed.get(item.reservationSourceId)??{capacity,mass:0n};
  if(old.capacity!==capacity||old.mass+accepted>capacity)throw Error('ACT_SOURCE_AVAILABLE_MASS');
  consumed.set(item.reservationSourceId,{capacity,mass:old.mass+accepted});
  expected.delete(item.rowId);
  used.add(item.operationId);
  rows.push({rowId:item.rowId,documentId:item.documentId,operationId:item.operationId,
   reservationSourceId:item.reservationSourceId,converterEdition:item.converterEdition,
   acceptedKg:row.acceptedKg,productKg:row.productKg,secondaryUsedKg:row.secondaryUsedKg||null});
 }
 return rows;
}
