import assert from 'node:assert/strict';
import test from 'node:test';
import {draftXlsx} from '../core/draft-xlsx.mjs';

const base=process.env.MIRLEX_STAGING_TEST_URL||'http://127.0.0.1:3000';
const headers=['Вид операции','Дата','Наименование','Код','Количество','Документ','Строка первичного документа'];
const payload={name:'Модель.xlsx',file:draftXlsx([{name:'Журнал',rows:[headers,
 ['production','2026-03-01','Одеяла','13.92.11.110','10','Документ модели','1']]}]).toString('base64')};
const actions=['preview','confirm','cancel','year','profile','reload'];
const profile={inn:'0199999992',kpp:'0199AB001',ogrn:'1260199999993',address:'Испытательный адрес',preparerName:'Эколог'};

async function runTrace(trace){
 const response=await fetch(base);
 assert.equal(response.status,200);
 await response.arrayBuffer();
 const cookie=response.headers.get('set-cookie').split(';')[0];
 const api=async(path,year,method='GET',data)=>{
  const reply=await fetch(base+'/api/'+path+'?scenario=training&year='+year,{method,
   headers:{cookie,...(data?{'content-type':'application/json'}:{})},body:data&&JSON.stringify(data)});
  return {status:reply.status,body:await reply.json()};
 };
 let year=2026,version,eligible=true,pending=null,saved=false;
 const counters={stale:0,committed:0,rejected:0};
 const load=async(viewYear)=>{
  const result=await api('state',viewYear);
  assert.equal(result.status,200);
  assert.equal(result.body.state.operations.length,viewYear===2026&&saved?1:0);
  assert.equal(result.body.year,viewYear);
  return result.body.state.version;
 };
 async function editProfile(){
  const result=await api('state',year,'PUT',{name:'ООО Модель',grossKg:'0',version,
   profileDetails:{...profile,activities:[eligible?'production':'packaging']}});
  assert.equal(result.status,200);
  assert.equal(result.body.state.version,version+1);
  version++;
 }
 version=await load(year);
 await editProfile();
 for(const action of trace){
  switch(action){
   case 'preview':{
    const preview=await api('journal-import',year,'POST',payload);
    assert.equal(preview.status,200);
    assert.equal(preview.body.summary.valid,year===2026&&eligible&&!saved?1:0);
    if(year===2026&&eligible&&!saved){
     assert.match(preview.body.proof,/^[a-f0-9]{64}$/);
     pending={year,version,proof:preview.body.proof};
    }else{
     assert.equal(preview.body.proof,null);
     assert.equal(preview.body.summary.invalid,1);
     pending=null;
     counters.rejected++;
    }
    break;
   }
   case 'confirm':{
    if(!pending)break;
    const commit=await api('journal-import',year,'POST',{...payload,proof:pending.proof});
    if(pending.year!==year||pending.version!==version){
     assert.equal(commit.status,409);
     assert.equal(commit.body.reason,'STATE_CONFLICT');
     counters.stale++;
    }else{
     assert.equal(commit.status,200);
     assert.equal(commit.body.count,1);
     version++;
     saved=true;
     counters.committed++;
    }
    pending=null;
    break;
   }
   case 'cancel': pending=null;break;
   case 'year': year=year===2026?2027:2026;assert.equal(await load(year),version);break;
   case 'profile': eligible=!eligible;await editProfile();break;
   case 'reload': assert.equal(await load(year),version);pending=null;break;
  }
 }
 assert.equal(await load(year),version);
 return counters;
}

test('1296 model traces, exhaustive 3-way and 4-way action combinations on PostgreSQL',{timeout:150000},async t=>{
 const traces=actions.flatMap(a=>actions.flatMap(b=>actions.flatMap(c=>actions.map(d=>[a,b,c,d]))));
 const tuples=length=>new Set(traces.flatMap(trace=>trace.slice(length-1).map((_,index)=>trace.slice(index,index+length).join('/'))));
 assert.equal(tuples(3).size,216);
 assert.equal(tuples(4).size,1296);
 const start=performance.now();
 const results=[];
 for(let index=0;index<traces.length;index+=12){
  await Promise.all(traces.slice(index,index+12).map(async trace=>{
   try{results.push(await runTrace(trace));}
   catch(cause){throw Error(trace.join(' → '),{cause});}
  }));
 }
 assert.equal(results.length,1296);
 const sum=key=>results.reduce((total,row)=>total+row[key],0);
 for(const key of ['stale','committed','rejected'])assert.ok(sum(key)>0);
 t.diagnostic(JSON.stringify({traces:results.length,threeWay:216,fourWay:1296,stale:sum('stale'),committed:sum('committed'),
  rejected:sum('rejected'),elapsedMs:Math.round(performance.now()-start)}));
});


test('All 120 nonempty activity/flag profiles retain historical journal across profile switches',{timeout:120000},async t=>{
 const activityNames=['production','packaging','eaeu','nonEaeu'];
 const flagNames=['export','secondary','recycling'];
 const profiles=[];
 for(let mask=1;mask<16;mask++)for(let flagsMask=0;flagsMask<8;flagsMask++)
  profiles.push({activities:activityNames.filter((_,i)=>mask&(1<<i)),
   flags:flagNames.filter((_,i)=>flagsMask&(1<<i))});
 assert.equal(profiles.length,120);
 const initial=await fetch(base);
 assert.equal(initial.status,200);
 await initial.arrayBuffer();
 const cookie=initial.headers.get('set-cookie')?.split(';')[0];
 assert.ok(cookie);
 const api=async(method,path,body)=>{
  const response=await fetch(base+'/api/'+path+'?scenario=training&year=2026',{
   method,headers:{cookie,...(body?{'content-type':'application/json'}:{})},
   ...(body?{body:JSON.stringify(body)}:{})});
  return {status:response.status,data:await response.json()};
 };
 let current=await api('GET','state');
 assert.equal(current.status,200);
 let version=current.data.state.version;
 const baseProfile={...profile,activities:['production'],flags:[]};
 let saved=await api('PUT','state',{name:'ООО 120 профилей',grossKg:'0',version,
  profileDetails:baseProfile});
 assert.equal(saved.status,200,JSON.stringify(saved.data));
 version=saved.data.state.version;
 const operation={type:'production',date:'2026-03-01',name:'Одеяла (кроме электрических одеял)',
  code:'13.92.11.110',quantity:'10',reference:'Исторический выпуск'};
 const added=await api('PUT','operation',{...operation,version});
 assert.equal(added.status,200,JSON.stringify(added.data));
 version=added.data.state.version;
 const first=await api('GET','state');
 assert.equal(first.status,200);
 assert.equal(first.data.state.operations.length,1);
 const historicalId=first.data.state.operations[0].id;
 let pass=0,blocked=0;
 for(const entry of profiles){
  const change=await api('PUT','state',{name:'ООО 120 профилей',grossKg:'0',version,
   profileDetails:{...profile,...entry}});
  if(entry.flags.includes('secondary')&&!entry.activities.some(role=>role==='production'||role==='packaging')){
   assert.equal(change.status,422,JSON.stringify(change.data));
   assert.equal(change.data.reason,'INVALID_PROFILE');
   assert.ok(change.data.fields.flags);
   const unchanged=await api('GET','state');
   assert.equal(unchanged.status,200);
   assert.equal(unchanged.data.state.version,version);
   assert.equal(unchanged.data.state.operations[0].id,historicalId);
   blocked++;
   continue;
  }
  assert.equal(change.status,200,JSON.stringify({entry,response:change.data}));
  version=change.data.state.version;
  const snapshot=await api('GET','state');
  assert.equal(snapshot.status,200);
  assert.deepEqual(snapshot.data.state.profileDetails.activities,entry.activities);
  assert.deepEqual(snapshot.data.state.profileDetails.flags,entry.flags);
  assert.equal(snapshot.data.state.operations.length,1,'Profile change erased historical operation');
  assert.equal(snapshot.data.state.operations[0].id,historicalId);
  assert.equal(snapshot.data.state.operations[0].quantity,'10');
  pass++;
 }
 assert.equal(pass+blocked,120);
 assert.equal(blocked,12);
 t.diagnostic(JSON.stringify({profiles:120,pass,fail:0,expectedRejections:blocked,notRun:0,historicalRecordsPreserved:pass}));
});
