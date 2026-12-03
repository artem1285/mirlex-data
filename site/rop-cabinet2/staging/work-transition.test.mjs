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
