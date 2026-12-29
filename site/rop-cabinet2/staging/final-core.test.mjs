import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import {workingJournalBinding} from '../server/pp1990-working-documents.mjs';
import {activities,flags} from './work-account.mjs';

const base=process.env.MIRLEX_STAGING_TEST_URL||'http://127.0.0.1:3000';
const profile={inn:'0199999992',kpp:'987654321',ogrn:'1260199999993',address:'Тестовый офис',
 preparerName:'Эколог',legalForm:'ООО',registrationDocument:'Лист записи',okved:'13.92',
 okato:'12345678',oktmo:'12345678',phone:'+70000000000',preparerPosition:'Эколог'};
const goods='Одеяла (кроме электрических одеял)';
const fixtures={
 production:['13.92.11.110',goods,300],packaging:['16.24.11.110','Поддоны деревянные',750],
 eaeu:['6301209000',goods,300],nonEaeu:['6103490001','Брюки мужские или для мальчиков трикотажные или вязаные',300]
};
const subsets=values=>Array.from({length:2**values.length},(_,mask)=>values.filter((_,index)=>mask&(1<<index)));
async function session(){
 const first=await fetch(base);
 assert.equal(first.status,200);
 const cookie=first.headers.get('set-cookie').split(';')[0];
 const send=(route,method='GET',data)=>fetch(base+'/api/'+route+(route.includes('?')?'&':'?')+'scenario=training',{
  method,headers:{cookie,'content-type':'application/json'},...(data?{body:JSON.stringify(data)}:{})
 });
 return Object.assign(send,{organizationId:cookie.split('=')[1]+':training'});
}
async function json(response,status){
 const result=await response.json();
 assert.equal(response.status,status,JSON.stringify(result).slice(0,600));
 return result;
}
const current=client=>client('state').then(response=>json(response,200));
const setup=(client,state,roles,selected)=>client('state','PUT',{name:'ООО Синтетическая матрица',
 grossKg:'0',version:state.state.version,profileDetails:{...profile,activities:roles,flags:selected}}).then(response=>json(response,200));
function operation(type,version,patch={}){
 const [code,name]=fixtures[type]??['',type];
 return {type,code,name,date:'2026-03-04',reference:'Матрица '+type,quantity:'1000',version,...patch};
}
const record=(client,type,state,patch)=>client('operation','PUT',operation(type,state.state.version,patch));
const draft=(client,form)=>client('report?form='+form,'POST').then(response=>json(response,201));
const mass=(saved,key)=>saved.prepared.draft.tables.flatMap(table=>table.rows)
 .reduce((sum,row)=>sum+Number(row.cells.find(cell=>cell.key===key)?.value||0),0);

test('PostgreSQL: all 120 organization profiles reconcile journal, calculation and draft reports',async t=>{
 let checked=0;
 for(const roles of subsets(activities).slice(1))for(const selected of subsets(flags)){
  await t.test(roles.join('+')+' / '+(selected.join('+')||'none'),async()=>{
   const client=await session();
   const initial=await current(client);
   if(selected.includes('secondary')&&!roles.some(role=>role==='production'||role==='packaging')){
    const denied=await json(await client('state','PUT',{name:'ООО Синтетическая матрица',
     grossKg:'0',version:initial.state.version,profileDetails:{...profile,activities:roles,flags:selected}}),422);
    assert.ok(denied.fields.flags);
    checked++;
    return;
   }
   let data=await setup(client,initial,roles,selected);
   assert.equal(data.calculation.feeKopecks,null);
   assert.deepEqual(data.forms,[]);
   for(const role of activities){
    const response=await record(client,role,data);
    if(roles.includes(role))data=await json(response,200);
    else assert.equal((await json(response,422)).reason,'INVALID_OPERATION');
   }
   const expected=roles.reduce((sum,role)=>sum+fixtures[role][2],0);
   assert.equal(data.calculation.requiredKg,expected);
   assert.equal(data.calculation.issues.length,0);
   const fee=data.calculation.feeKopecks;
   assert.ok(BigInt(fee)>0n);
   for(const flag of flags){
    const response=await record(client,flag,data,{quantity:'15'});
    if(selected.includes(flag))data=await json(response,200);
    else assert.equal((await json(response,422)).reason,'INVALID_OPERATION');
   }
   data=await json(await record(client,'payment',data,{quantity:'1.25'}),200);
   assert.equal(data.calculation.feeKopecks,fee);
   assert.equal(data.calculation.requiredKg,expected);
   assert.equal(data.calculation.recycledKg,'0');
   assert.equal(data.record.exportKg,'0');
   assert.equal(data.state.operations.length,roles.length+selected.length+1);
   const annual=roles.filter(role=>role!=='nonEaeu');
   assert.equal(data.forms.includes('PP741_APP1'),Boolean(annual.length));
   assert.equal(data.forms.includes('PP1990_APP1'),Boolean(annual.length));
   assert.equal(data.forms.includes('PP750_APP2'),roles.includes('nonEaeu'));
   assert.equal(data.forms.includes('PP1990_APP3'),roles.includes('nonEaeu'));
   assert.equal(data.forms.includes('PP742_APP1'),false);
   assert.equal(data.forms.includes('PP750_APP3'),false);
   const general=annual.length?await draft(client,'PP1990_APP1'):null;
   const experimental=roles.includes('nonEaeu')?await draft(client,'PP1990_APP3'):null;
   assert.equal(general?.canFileWithAuthority??false,false);
   assert.equal(experimental?.canFileWithAuthority??false,false);
   const generalSources=data.calculation.positions.filter(row=>row.formId.startsWith('APP1_')).flatMap(row=>row.sourceIds);
   const experimentalSources=data.calculation.positions.filter(row=>row.formId.startsWith('APP3_')).flatMap(row=>row.sourceIds);
   assert.equal(generalSources.length,annual.length);
   assert.equal(experimentalSources.length,roles.length-annual.length);
   assert.equal(new Set([...generalSources,...experimentalSources]).size,roles.length);
   if(general)assert.equal(mass(await draft(client,'PP741_APP1'),'grossKg'),annual.length*1000);
   const payable=[general,experimental].filter(Boolean).flatMap(saved=>saved.prepared.draft.tables)
    .reduce((sum,table)=>sum+Math.round(Number(table.summary?.payableRub??0)*100),0);
   assert.equal(String(payable),fee);
   if(experimental){
    assert.ok(experimental.prepared.draft.tables[0].rows.every(row=>row.cells.find(cell=>cell.key==='grossKg').value===null));
    assert.equal(mass(await draft(client,'PP750_APP2'),'grossKg'),1000);
   }
   checked++;
  });
 }
 assert.equal(checked,120);
});

test('PostgreSQL: duplicate corrections are rejected atomically and year, originals and revisions stay isolated',async()=>{
 const client=await session(),other=await session();
 let data=await setup(client,await current(client),['production'],[]);
 const original=await client('document','POST',{file:Buffer.from('%PDF-1.4\nSynthetic\n%%EOF','utf8').toString('base64'),
  fileName:'synthetic.pdf',mimeType:'application/pdf'});
 assert.equal(original.status,201);
 data=await current(client);
 const documentId=data.documents[0].id;
 for(const patch of [{quantity:'0'},{date:'2027-01-01'}])
  assert.equal((await json(await record(client,'production',data,patch),422)).reason,'INVALID_OPERATION');
 data=await json(await record(client,'production',data,{documentId}),200);
 const version=data.state.version,first=data.state.operations[0];
 for(const patch of [{reference:'  МАТРИЦА  production '},{reference:'Другой номер того же файла',documentId}]){
  assert.equal((await json(await record(client,'production',data,patch),422)).reason,'DUPLICATE_OPERATION_LINE');
  assert.equal((await current(client)).state.version,version);
 }
 const firstDraft=await draft(client,'PP1990_APP1');
 assert.equal(firstDraft.revision.version,1);
 data=await json(await record(client,'production',data,{id:first.id,quantity:'2000',documentId}),200);
 assert.equal(data.calculation.requiredKg,600);
 assert.equal(mass(firstDraft,'feeMassKg'),300);
 const updated=await draft(client,'PP1990_APP1');
 assert.equal(updated.revision.version,2);
 assert.equal(mass(updated,'feeMassKg'),600);
 assert.equal((await client('report?form=PP1990_APP1&version=1&format=xlsx')).status,200);
 assert.equal((await other('report?form=PP1990_APP1&version=1&format=xlsx')).status,422);
 assert.equal((await other('operation-history?id='+first.id)).status,404);
 assert.deepEqual((await json(await client('state?year=2027'),200)).state.operations,[]);
 assert.equal((await client('operation-history?year=2027&id='+first.id)).status,404);
 const concurrent=await Promise.all([record(client,'production',data,{reference:'Корректировка A'}),
  record(client,'production',data,{reference:'Корректировка B'})]);
 assert.deepEqual(concurrent.map(response=>response.status).sort(),[200,409]);
 assert.equal((await current(client)).state.operations.length,2);
});

test('PostgreSQL: reviewed recycling publishes PP742 alongside the reconciled PP1990 fee',async()=>{
 const pool=new pg.Pool({connectionString:process.env.MIRLEX_STAGING_DATABASE_URL,
  options:'-c search_path=cabinet2_staging'});
 try{
  assert.deepEqual((await pool.query('select current_database() as db, current_schema() as schema')).rows[0],
   {db:'mirlex_cabinet2_test',schema:'cabinet2_staging'});
  const client=await session(),owner=client.organizationId;
  let data=await setup(client,await current(client),['production'],['recycling']);
  data=await json(await record(client,'production',data),200);
  const position=data.state.operations[0],documentId='act-synthetic',kg='100';
  const workingEvidence={positions:[{rowId:position.id,group:1,grossKg:'1000',recycling:{
   verified:true,documentIds:[documentId],currentKg:kg,priorKg:'0',selfRecycledKg:'0',contractRecycledKg:kg,
   registryNumber:'Р-1',actRefs:'Акт 1',contractRefs:'Договор 1',outputName:'Изделие',outputOkpd:'22.22.19',outputKg:kg}}],
   attachments:[],allocationControl:{serverReservationVerified:true,evidence:[{id:documentId,documentId,maximumKg:kg,
    officialVerified:true,registryVerified:true,classificationVerified:true,legalPeriodVerified:true,documentVerified:true}],
    allocations:[{id:'allocated',evidenceId:documentId,kg,reportingYear:2026,obligationId:position.id,
     periodEligibilityVerified:true,groupEligibilityVerified:true,carryoverEligibilityVerified:true,externalPriorUseChecked:true}]}};
  await pool.query('insert into mirlex2_pp1990_750_source values ($1,2026,$2,$3,true),($1,2026,$4,$3,true)',
   [owner,position.id,'v1',documentId]);
  await pool.query("insert into mirlex2_pp1990_750_snapshot values ($1,2026,'PP1990_APP1',$2,$3,true)",
   [owner,{[position.id]:'v1',[documentId]:'v1'},
    {workingEvidence,journalBindings:{[position.id]:workingJournalBinding(position)}}]);
  data=await current(client);
  assert.equal(data.calculation.recycledKg,kg);
  assert.equal(data.calculation.remainingKg,'200');
  assert.ok(data.forms.includes('PP742_APP1'));
  const recycling=await draft(client,'PP742_APP1');
  assert.equal(mass(recycling,'creditedKg'),100);
  assert.equal(mass(await draft(client,'PP1990_APP1'),'feeMassKg'),200);
  assert.equal((await client('report?form=PP742_APP1&version=1&format=xlsx')).status,200);
  data=await json(await record(client,'production',data,{id:position.id,quantity:'900'}),200);
  assert.equal(data.calculation.recycledKg,'0');
  assert.equal(data.calculation.evidenceWarning,'VERIFIED_JOURNAL_EVIDENCE_OUTDATED');
  assert.ok(!data.forms.includes('PP742_APP1'));
  assert.equal((await client('report?form=PP742_APP1&version=1&format=xlsx')).status,200);
 }finally{await pool.end();}
});

test('PostgreSQL: Excel keeps distinct numbered source lines and rejects replay or a changed duplicate',async()=>{
 const {draftXlsx}=await import('../core/draft-xlsx.mjs');
 const client=await session();
 await setup(client,await current(client),['production'],[]);
 const headers=['Вид операции','Дата','Наименование','Код','Количество','Документ','Строка первичного документа'];
 const first=['production','2026-03-04',goods,'13.92.11.110','1000','Накладная № 42','1'];
 const second=[...first.slice(0,-1),'2'];
 const file=rows=>({name:'Допустимые строки.xlsx',file:draftXlsx([{name:'Журнал',rows:[headers,...rows]}]).toString('base64')});
 const request=data=>client('journal-import','POST',data).then(response=>json(response,200));
 const original=file([first,second]);
 const preview=await request(original);
 assert.ok(preview.proof);
 assert.equal((await request({...original,proof:preview.proof})).count,2);
 const state=await current(client);
 assert.deepEqual(state.state.operations.map(op=>op.sourceLine),['1','2']);
 assert.equal(state.calculation.requiredKg,600);
 assert.equal(mass(await draft(client,'PP741_APP1'),'grossKg'),2000);
 assert.equal((await request(original)).proof,null);
 const changed=[...first];changed[4]='999';
 assert.equal((await request(file([changed]))).proof,null);
 const ambiguous=[...first.slice(0,-1),''];
 assert.equal((await request(file([ambiguous]))).proof,null);
 assert.equal((await current(client)).state.version,state.state.version);
});

test('PostgreSQL: packaging markings and journal restore preserve classification and year scope',async()=>{
 const client=await session(),other=await session();
 let data=await setup(client,await current(client),['packaging','nonEaeu'],[]);
 const otherProfile=await setup(other,await current(other),['production'],[]);
 const otherSaved=await json(await record(other,'production',otherProfile,{reference:'Другая организация'}),200);
 const materials=(await json(await client('packaging-materials'),200)).materials;
 assert.equal(materials.length,41);
 const domestic={packagingGroup:materials.find(item=>item.codes.includes('50')).group,materialReference:'FOR/50',actualMarking:'FOR 50'};
 const invalid=await json(await record(client,'packaging',data,{...domestic,actualMarking:'PP/5'}),422);
 assert.equal(invalid.reason,'PACKAGING_MARKING_CONFLICT');
 data=await json(await record(client,'packaging',data,domestic),200);
 const domesticId=data.state.operations[0].id;
 assert.equal(data.state.operations[0].code,'16.24.11.110');
 const nextYear=await json(await client('operation?year=2027','PUT',
  operation('packaging',data.state.version,{date:'2027-03-04'})),200);
 assert.equal(nextYear.totals.packaging,'1000');
 const assessment=await json(await client('rop-classification?year=2027','POST',{type:'packaging',name:fixtures.packaging[1],code:fixtures.packaging[0]}),200);
 assert.equal(assessment.classification.positions[0].norm,100);
 data=await current(client);
 assert.equal(data.state.operations[0].actualMarking,'FOR/50');
 assert.equal(data.state.operations[0].actualMarkingRaw,'FOR 50');
 assert.equal(data.records[0].group,17);
 data=await json(await record(client,'nonEaeu',data,{code:'0101210000',name:'Товар вне перечня',reference:'ДТ 2026'}),200);
 const parent=data.state.operations.find(row=>row.code==='0101210000');
 const {group}=materials.find(item=>item.markings.includes('PP')&&item.codes.includes('5'));
 const imported={code:'',packagingMark:'PP/5',packagingGroup:group,actualMarking:'PP 5',
  name:'Полипропилен',reference:parent.reference,packagingParentId:parent.id,quantity:'100'};
 data=await json(await record(client,'nonEaeu',data,imported),200);
 const pe={...imported,packagingGroup:materials.find(item=>item.markings.includes('HDPE')).group,
  packagingMark:'HDPE/2',actualMarking:'PE-HD/2',name:'Полиэтилен высокой плотности',quantity:'20'};
 data=await json(await record(client,'nonEaeu',data,pe),200);
 data=await current(client);
 assert.equal(data.massByKind.packagingKg,'1120');
 assert.equal(data.calculation.requiredKg,840);
 assert.equal(parent.ropStatus,'needs_review');
 assert.ok(data.calculation.issues.some(issue=>issue.reason==='CLASSIFICATION_REQUIRED'&&issue.operationId===parent.id));
 assert.equal(data.calculation.feeKopecks,null);
 data=await setup(client,data,['nonEaeu'],[]);
 assert.equal(data.calculation.requiredKg,840);
 assert.equal((await json(await record(client,'packaging',data,{reference:'Новая операция без роли'}),422)).reason,'INVALID_OPERATION');
 const importedId=data.state.operations.find(row=>row.packagingMark==='PP/5').id;
 const peId=data.state.operations.find(row=>row.packagingMark==='HDPE/2').id;
 assert.equal(data.state.operations.filter(row=>row.packagingParentId===parent.id).length,2);
 data=await json(await record(client,'nonEaeu',data,{...pe,id:peId,quantity:'24'}),200);
 assert.equal(data.massByKind.packagingKg,'1124');
 assert.equal(data.state.operations.find(row=>row.id===parent.id).quantity,parent.quantity);
 data=await json(await record(client,'nonEaeu',data,{...pe,id:peId}),200);
 const none=await json(await record(client,'nonEaeu',data,{code:'0101210000',name:'Товар без упаковки',
  reference:'ДТ без упаковки',packagingStatus:'none'}),200);
 assert.equal(none.state.operations.find(row=>row.id===parent.id).packagingStatus,undefined);
 const unpacked=none.state.operations.find(row=>row.reference==='ДТ без упаковки');
 assert.equal(unpacked.packagingStatus,'none');
 assert.equal(none.massByKind.packagingKg,'1120');
 data=none;
 const action=(command,ids,year=2026)=>client('journal-status?year='+year,'PUT',
  {version:data.state.version,action:command,...(ids?{ids}:{})});
 assert.equal((await action('archive',[importedId],2027)).status,409);
 assert.equal((await json(await action('archive',[parent.id]),422)).reason,'PACKAGING_HAS_LINKED_ROWS');
 assert.equal((await json(await client('operation','PUT',{id:parent.id,archive:true,version:data.state.version}),422)).reason,
  'PACKAGING_HAS_LINKED_ROWS');
 assert.equal((await json(await record(client,'nonEaeu',data,{...parent,packagingStatus:'none'}),422)).reason,'PACKAGING_HAS_LINKED_ROWS');
 data=await json(await action('archive',[domesticId,importedId,peId,parent.id]),200);
 assert.equal((await json(await action('restore',[importedId]),422)).reason,'INVALID_PACKAGING_PARENT');
 assert.equal(data.massByKind.packagingKg,'0');
 data=await json(await action('restore',[importedId,domesticId,peId,parent.id]),200);
 assert.equal(data.massByKind.packagingKg,'1120');
 assert.equal((await action('restore',[importedId])).status,409);
 data=await json(await action('archive',[importedId]),200);
 data=await json(await record(client,'nonEaeu',data,imported),200);
 assert.equal((await json(await action('restore',[importedId]),422)).reason,'DUPLICATE_OPERATION_LINE');
 data=await json(await action('clear'),200);
 assert.ok(data.state.operations.every(row=>row.archived));
 assert.equal((await json(await client('state?year=2027'),200)).totals.packaging,'1000');
 assert.deepEqual((await current(other)).state.operations,otherSaved.state.operations);
 assert.equal((await json(await client('operation-history?id='+domesticId),200)).history.length,4);
});

test('PostgreSQL: group 40 uses one classification across supply Excel, journal and nomenclature',async()=>{
 const {draftXlsx}=await import('../core/draft-xlsx.mjs');
 const client=await session();
 const initial=await setup(client,await current(client),['eaeu'],[]);
 const material='Другие виды пластмассы';
 const headers=['Вид операции','Дата','Наименование','Код','Количество','Документ','Маркировка упаковки'];
 const book={name:'Масса упаковки.xlsx',file:draftXlsx([{name:'Журнал',rows:[headers,
  ['eaeu','2026-03-04',material,'','100','Накладная № 18','OTHER/19']]}]).toString('base64')};
 const preview=await json(await client('journal-import?scope=supply','POST',book),200);
 assert.equal(preview.rows[0].classification.positions[0].group,40);
 assert.ok(preview.proof);
 assert.equal((await json(await client('journal-import?scope=supply','POST',{...book,proof:preview.proof}),200)).count,1);
 const result=await current(client);
 assert.equal(result.state.version,initial.state.version+1);
 assert.equal(result.state.operations[0].packagingMark,'OTHER/19');
 assert.equal(result.state.operations[0].ropStatus,'listed');
 assert.equal(result.massByKind.packagingKg,'100');
 assert.equal(result.calculation.requiredKgExact,'75');
 assert.ok(result.nomenclature.some(item=>item.name===material&&item.code==='OTHER/19'));
 const ledger=await client('specialized-ledger?scope=supply');
 assert.equal(ledger.status,200);
 assert.equal(Buffer.from(await ledger.arrayBuffer()).subarray(0,2).toString(),'PK');
});

test('PostgreSQL: editing a historical group 40 row does not implicitly include its mass',async()=>{
 const pg=await import('pg');
 const pool=new pg.Pool({connectionString:process.env.MIRLEX_STAGING_DATABASE_URL,
  ...(process.env.MIRLEX_STAGING_SCHEMA==='cabinet2_staging'?{options:'-c search_path=cabinet2_staging'}:{})});
 try{
  assert.equal((await pool.query('select current_database() as db')).rows[0].db,'mirlex_cabinet2_test');
  const client=await session();
  const data=await setup(client,await current(client),['eaeu'],[]);
  const legacy={id:'56db9789-5e76-485d-a874-a1b0678cf48c',reportYear:2026,type:'eaeu',date:'2026-03-04',
   reference:'Историческая операция',name:'Другие виды пластмассы',quantity:'100',code:'',packagingMark:'O/8',ropStatus:'not_listed'};
  await pool.query('update mirlex2_demo_scenario set operations=$2::jsonb where organization_id=$1',
   [data.profile.id,JSON.stringify([legacy])]);
  const edited=await json(await record(client,'eaeu',data,{...legacy,quantity:'101'}),200);
  assert.equal(edited.state.operations[0].ropStatus,'not_listed');
  assert.equal(edited.massByKind.packagingKg,'0');
  const reviewed=await json(await record(client,'eaeu',edited,{...edited.state.operations[0],reclassifyGroup40:true}),200);
  assert.equal(reviewed.state.operations[0].ropStatus,'listed');
  assert.equal(reviewed.massByKind.packagingKg,'101');
 }finally{await pool.end();}
});
