import experimentList from '../data/pp750-list.staging.json' with {type:'json'};
import {match750} from '../core/experiment-scope.mjs';
import {experiment750,experimentFee1990} from '../core/experiment-core.mjs';
import {build750Draft} from '../core/pp750-report.mjs';
import {lookupRate} from '../core/rate-core.mjs';
import {displayMoney,readMoney} from '../core/exact-money.mjs';

export function experimentScenario({scope,row,normPercent,rates,recyclingInput}){
 const tnved='6103490001', name='Товар экспериментальной поставки';
 const match=match750(experimentList.rows,{tnved,group:row.group,identityVerified:true});
 if(match.status!=='CANDIDATE')throw Error('DEMO_EXPERIMENT_SCOPE');
 const route=experiment750({origin:'import_non_eaeu',releaseDate:'2026-09-10',kind:'goods',
  productListed:true,classificationVerified:true});
 if(route.status!=='APPLICABLE')throw Error('DEMO_EXPERIMENT_ROUTE');
 const record={...row,origin:'import_non_eaeu',name,tnName:name,tnved};
 const annual={...scope,rows:[{...record,sourceRowId:'doc1',periodSplitVerified:true,normVerified:true,
  experimentAnnualRouteVerified:true,experimentKg:row.grossKg,outsideExperimentKg:'0',prepaidKg:'0'}]};
 const massReport=build750Draft({...annual,appendix:2});
 if(massReport.status==='BLOCKED')throw Error(massReport.reason);
 const recycling={...scope,massReport,attachments:recyclingInput.attachments.map(item=>({...item,organizationId:scope.organizationId})),
  rows:recyclingInput.rows.map(item=>({...item,sourceRowId:record.id}))};
 const recyclingReport=build750Draft({...recycling,appendix:3});
 if(recyclingReport.status==='BLOCKED')throw Error(recyclingReport.reason);
 const cell=(doc,key)=>doc.tables[0].rows[0].cells.find(item=>item.key===key).value;
 const requiredKg=cell(massReport,'requiredKg'),creditedKg=cell(recyclingReport,'creditedKg');
 const rate=lookupRate(rates,scope.year,row.group);
 if(rate.status!=='STAGING_RATE')throw Error(rate.reason);
 const numerator=BigInt(rate.baseRubPerTonne);
 const [whole,fraction='']=String(rate.coefficient).split('.');
 const rateKopecksPerTonne=displayMoney([numerator*BigInt(whole+fraction)*100n,10n**BigInt(fraction.length)]);
 const fee=experimentFee1990({requiredKg,creditedKg,prepaidKg:'0',rateKopecksPerTonne,verified:true});
 if(fee.status==='BLOCKED')throw Error(fee.reason);
 return {profile:scope.organization,record,calculation:{requiredKg,
  feeKopecks:String(displayMoney(readMoney(fee.feeAfterDeduction))),recycledKg:'100',normPercent,
  sourceRevision:rates.revision,experiment:true},reports:{PP750_APP2:annual,PP750_APP3:recycling}};
}
