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
 eaeu:['6301100000',goods,300],nonEaeu:['6103490001','Брюки мужские или для мальчиков трикотажные или вязаные',300]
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
   let data=await setup(client,await current(client),roles,selected);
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
