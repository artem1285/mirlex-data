import {experimentScenario} from './experiment.mjs';
import rates from '../data/pp1041.v2026-03-11.json' with {type:'json'};
import catalog from '../../../rop-2414.json' with {type:'json'};
import {block2Fixture} from '../server/block2-integration-fixture.mjs';
import {calculateBlock2Bundle} from '../core/block2-bundle.mjs';
import {build742Draft} from '../core/pp742-report.mjs';
import {build741Draft} from '../core/pp741-report.mjs';

export const year=2026;
export const availableForms={
 PP741_APP1:['doc1'], PP742_APP1:['doc1','act-1','contract-1'], PP1990_APP1:['doc1','act-1','contract-1'],
 PP750_APP2:['doc1'], PP750_APP3:['doc1','act-1','contract-1']
};
export const productName='Одеяла (кроме электрических одеял)';
const product=catalog.data.find(row=>row.okpd==='13.92.11.110'&&row.group===1);
const normPercent=catalog.groups[product.group].norms[year];
export const scenarios={
 producer:{name:'ООО «Демо Производитель»',grossKg:'1200',role:'producer',origin:'production_rf'},
 importer:{name:'ООО «Демо Импортёр»',grossKg:'800',role:'importer',origin:'import_eaeu'},
 experiment:{name:'ООО «Демо Эксперимент»',grossKg:'1000',role:'importer',origin:'import_non_eaeu'}
};

export function scenarioContext(organizationId,kind,state){
 const example=scenarios[kind],{name,grossKg}=state;
 const organization={id:organizationId,type:'legal',name,legalForm:'ООО',
  inn:'1234567890',kpp:'123456789',ogrn:'1234567890123',address:'Тестовый адрес',
  registrationDocument:'Учебный пример',okved:'13.92',okato:'12345678',oktmo:'12345678',
  phone:'0000000000',preparerName:'Тестовый составитель',preparerPosition:'Эколог',roles:[example.role],...state.profileDetails};
 const norm={group:product.group,normPercent};
 const row={id:'r1',organizationId,year,table:1,origin:example.origin,name:productName,
  ...(kind==='producer'?{okpd:product.okpd}:{tnName:productName,tnved:'6301'}),
  ...norm,grossKg,sourceVerified:true,classificationVerified:true,annual741RouteVerified:true,exportKg:'0',priorExportKg:'0',
  componentsKg:'0',defectiveKg:'0',secondaryProductKg:'0',selfComponentsKg:'0',transferredComponentsKg:'0',
  inputKg:'0',ownInputKg:'0',receivedInputKg:'0',sourceRefs:['doc1']};
 const scope={organizationId,year,organization,attachments:[],serverEvidenceVerified:true};
 const currentKg='100';
 const recyclingInput={...scope,rows:[{
  id:'recycling-1',organizationId,year,group:product.group,table:1,massRowId:row.id,calculationRowId:row.id,
  sourceVerified:true,recyclingEvidenceVerified:true,currentKg,priorKg:'0',selfRecycledKg:'0',contractRecycledKg:currentKg,
  registryNumber:'Учебный реестр',actRefs:'Учебный акт',contractRefs:'Учебный договор',outputName:'Тестовая продукция',
  outputOkpd:product.okpd,outputKg:'90'
 }],attachments:[{documentId:'act-1',name:'Учебный акт',verified:true},
  {documentId:'contract-1',name:'Учебный договор',verified:true}]};
 if(kind==='experiment')return experimentScenario({scope,row,normPercent,rates,recyclingInput});
 const massInput={...scope,rows:[row]};
 const massReport=build741Draft({...massInput,appendix:1});
 const fixture=block2Fixture(organizationId).trusted, demo=fixture.rows[0];
 const allocationControl={...fixture.allocationControl,serverReservationVerified:true,
  evidence:fixture.allocationControl.evidence.map(item=>({...item,maximumKg:currentKg})),
  allocations:fixture.allocationControl.allocations.map(item=>({...item,kg:currentKg}))};
 const calculation=calculateBlock2Bundle({...fixture,serverEvidenceVerified:true,decisions:[],priorExports:[],
  allocationControl,rows:[{...demo,currentKg,priorKg:'0',
   originEvidence:{...demo.originEvidence,origin:example.origin},massInput:{...demo.massInput,grossKg,normPercent}}]},rates);
 if(massReport.status==='BLOCKED'||calculation.status==='BLOCKED')throw Error(massReport.reason??calculation.reason);
 const details=calculation.results.settlement.details[0];
 const fullRecyclingInput={...recyclingInput,massReport,calculation};
 const recyclingReport=build742Draft({...fullRecyclingInput,appendix:1});
 if(recyclingReport.status==='BLOCKED')throw Error(recyclingReport.reason);
 const feeInput={...scope,massReport,recyclingReport,calculation,submissionDate:'2027-04-15',
  rows:[{massRowId:'r1',calculationRowId:'r1',table:1}]};
 return {profile:organization,record:row,calculation:{
  requiredKg:details.requiredKg,feeKopecks:calculation.results.settlement.totalPayableKopecks,
  normPercent,recycledKg:currentKg,sourceRevision:rates.revision
 },reports:{PP741_APP1:massInput,PP742_APP1:fullRecyclingInput,PP1990_APP1:feeInput}};
}
