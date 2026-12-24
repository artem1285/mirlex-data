import test from 'node:test';
import assert from 'node:assert/strict';
import {profileDetails,row} from './stress-fixtures.mjs';

const base=process.env.MIRLEX_STAGING_TEST_URL||'http://127.0.0.1:3000';
async function session(){
 const first=await fetch(base);
 const cookie=first.headers.get('set-cookie').split(';')[0];
 return (route,method='GET',data)=>fetch(base+'/api/'+route+(route.includes('?')?'&':'?')+'scenario=training',{
  method,headers:{cookie,'content-type':'application/json'},...(data?{body:JSON.stringify(data)}:{})
 });
}
async function read(response,status){
 const json=await response.json();
 assert.equal(response.status,status,JSON.stringify(json).slice(0,800));
 return json;
}
test('PP741 appendix 2 versions and original shipment mass are isolated in PostgreSQL',async()=>{
 const client=await session(),other=await session();
 const statePath='state?year=2027';
 const old=await read(await client(statePath),200);
 let data=await read(await client(statePath,'PUT',{name:'ООО Испытательная поставка',grossKg:'0',version:old.state.version,
  profileDetails:{...profileDetails,activities:['nonEaeu'],flags:[]}}),200);
 for(const q of [1000,2000]){
  const {id,...shipment}=row('future-'+q,'nonEaeu',q,2027);
  data=await read(await client('operation?year=2027','PUT',{...shipment,date:'2027-08-30',version:data.state.version}),200);
 }
 assert.equal(data.massReleaseChoices.length,2);
 assert.ok(data.forms.includes('PP741_APP2'));
 const route='report?year=2027&form=PP741_APP2';
 assert.equal((await client(route,'POST')).status,422);
 const releaseId=data.massReleaseChoices[0].id;
 const selected=route+'&release='+releaseId;
 const save=async(mass,version)=>{
  const result=await read(await client(selected,'POST'),201);
  assert.equal(result.revision.version,version);
  assert.equal(result.prepared.draft.tables[0].rows[0].cells.find(cell=>cell.key==='grossKg').value,mass);
 };
 await save('1000',1);
 const original=await client(selected+'&version=1&format=xlsx');
 assert.equal(original.status,200);
 const bytes=Buffer.from(await original.arrayBuffer());
 assert.equal(bytes.readUInt32LE(0),0x04034b50);
 const target=data.state.operations.find(op=>op.id===releaseId);
 await read(await client('operation?year=2027','PUT',{...target,quantity:'1500',version:data.state.version}),200);
 await save('1500',2);
 const previous=await client(selected+'&version=1&format=xlsx');
 assert.deepEqual(Buffer.from(await previous.arrayBuffer()),bytes);
 assert.equal((await other(selected+'&version=1&format=xlsx')).status,422);
});
