import {calculateBlock2Bundle} from './block2-bundle.mjs';
import {historic2024Rate} from './pp2406-legacy-rates.mjs';

const deny=reason=>({status:'BLOCKED',reason});

// Only the tariff lookup sees these temporary keys. Position IDs, source
// provenance, legal table, actual commodity group and adjustments are retained
// outside the calculation call. Block 2 aggregates the whole filing once.
export function calculateHistoricalImport2024({calculationInput,rows}={}){
 if(calculationInput?.year!==2024||calculationInput.serverEvidenceVerified!==true||
    !Array.isArray(calculationInput.rows)||!Array.isArray(rows)||
    rows.length!==calculationInput.rows.length||calculationInput.costQuotes?.length)
  return deny('HISTORICAL_CALCULATION_CONTEXT');
 const byId=new Map(rows.map(row=>[row?.calculationRowId,row]));
 if(byId.size!==rows.length)return deny('HISTORICAL_POSITION_MAPPING');
 const groups={},rateByPosition={};
 const positions=[];
 for(const [index,row] of calculationInput.rows.entries()){
  const source=byId.get(row?.id);
  if(!source||typeof row.id!=='string'||Object.hasOwn(rateByPosition,row.id)||source.group!==row.group||row.route!=='PP750'||row.formId!=='APP3_T'+source.table)
   return deny('HISTORICAL_POSITION_MAPPING');
  const rate=historic2024Rate({...source.historicalClassification,group:row.group,table:source.table});
  if(rate.status==='BLOCKED')return rate;
  const tariffKey=index+1000;
  groups[tariffKey]={base:{2024:rate.baseRubPerTonne},table_coefficient:{2024:rate.coefficient}};
  Object.defineProperty(rateByPosition,row.id,{value:rate,enumerable:true});
  positions.push({...row,group:tariffKey});
 }
 const result=calculateBlock2Bundle({...calculationInput,rows:positions},
  {years:[2024],groups,revision:'2406-284-2024'});
 return result.status==='STAGING_BLOCK2_BUNDLE'?{...result,historicalRates:rateByPosition}:result;
}
