import test from 'node:test';
import assert from 'node:assert/strict';

const base=process.env.MIRLEX_STAGING_TEST_URL||'http://127.0.0.1:3000';
async function session(){
 const document=await fetch(base);
 assert.equal(document.status,200);
 const page=await document.text();
 for(const title of ['Организация','Обзор','Учёт','Расчёт','Отчётность'])assert.ok(page.includes(title));
 const cookie=document.headers.get('set-cookie').split(';')[0];
 return (route,options={})=>fetch(base+route,{...options,headers:{cookie,...options.headers}});
}
const state=(request,scenario)=>request('/api/state?scenario='+scenario).then(response=>response.json());

test('producer and EAEU importer use PostgreSQL ledger values in calculations and saved exports',async()=>{
 const client=await session(),otherClient=await session();
 for(const [role,mass,expected] of [['producer','1500','450'],['importer','2000','600']]){
  const original=await state(client,role);
  const edit={name:'Учебный пример '+role,grossKg:mass,version:original.state.version};
  const save=()=>client('/api/state?scenario='+role,{method:'PUT',body:JSON.stringify(edit)});
  const updated=await save();
  assert.equal(updated.status,200);
  assert.equal((await updated.json()).calculation.requiredKg,expected);
  assert.equal((await save()).status,409);
  for(const form of ['PP741_APP1','PP742_APP1','PP1990_APP1']){
   const route='/api/report?scenario='+role+'&form='+form;
   const reply=await client(route,{method:'POST'});
   const doc=await reply.json();
   assert.equal(reply.status,201,doc.reason);
   assert.equal(doc.canFileWithAuthority,false);
   const html=await client(route+'&format=html&version=1');
   assert.equal(html.status,200);
   const text=await html.text();
   assert.match(text,/НЕ ДЛЯ ПОДАЧИ/);
   assert.ok(text.includes(edit.name));
   const xlsx=await client(route+'&format=xlsx&version=1');
   assert.equal(xlsx.status,200);
   assert.equal(Buffer.from(await xlsx.arrayBuffer()).readUInt32LE(0),0x04034b50);
   assert.equal((await otherClient(route+'&format=xlsx&version=1')).status,422);
  }
  assert.equal((await state(client,role)).history.length,3);
  assert.equal((await state(otherClient,role)).history.length,0);
 }
 assert.equal((await state(client,'producer')).record.grossKg,'1500');
 assert.equal((await state(client,'importer')).record.grossKg,'2000');
});

test('organization details persist across sections and are isolated by scenario and browser session',async()=>{
 const client=await session(),other=await session();
 const original=await state(client,'producer');
 const route='/api/state?scenario=producer';
 const edit={name:'Учебная организация',grossKg:original.state.grossKg,version:original.state.version};
 const save=profileDetails=>client(route,{method:'PUT',body:JSON.stringify({...edit,profileDetails})});
 assert.equal((await save({inn:'123',name:'Недопустимый ключ'})).status,400);
 assert.equal((await state(client,'producer')).state.version,original.state.version);
 const profileDetails={inn:'1234567890',kpp:'987654321',ogrn:'1234567890123',address:'Тестовый офис',preparerName:'Тестовый эколог'};
 const saved=await save(profileDetails);
 assert.equal(saved.status,200);
 for(const [key,value] of Object.entries(profileDetails))assert.equal((await state(client,'producer')).profile[key],value);
 assert.notEqual((await state(client,'importer')).profile.address,profileDetails.address);
 assert.notEqual((await state(other,'producer')).profile.address,profileDetails.address);
 const reportRoute='/api/report?scenario=producer&form=PP741_APP1';
 assert.equal((await client(reportRoute,{method:'POST'})).status,201);
 const html=await client(reportRoute+'&format=html&version=1');
 assert.match(await html.text(),/Тестовый офис/);
});

test('experimental forms and confirmed Acts 762 stay scoped to the test account and route',async()=>{
 const client=await session(),other=await session();
 const experiment=await state(client,'experiment');
 assert.equal(experiment.calculation.experiment,true);
 assert.deepEqual(experiment.forms,['PP750_APP2','PP750_APP3']);
 assert.equal(experiment.calculation.requiredKg,'300');
 const outOfScope=await client('/api/report?scenario=experiment&form=PP742_APP1',{method:'POST'});
 assert.equal(outOfScope.status,422);
 for(const form of experiment.forms){
  const route='/api/report?scenario=experiment&form='+form;
  const response=await client(route,{method:'POST'});
  const saved=await response.json();
  assert.equal(response.status,201,saved.reason);
  assert.equal(saved.canFileWithAuthority,false);
  assert.equal((await client(route+'&format=xlsx&version=1')).status,200);
 }
 const route='/api/act?scenario=producer';
 const act=(values)=>client(route,{method:'POST',body:JSON.stringify(values)});
 const original=Buffer.from('%PDF-1.4\nУчебный акт\n%%EOF','utf8');
 const file={file:original.toString('base64'),fileName:'act.pdf',mimeType:'application/pdf'};
 const previewResult=await act({action:'preview',actNumber:'Тест 762',...file});
 const preview=await previewResult.json();
 assert.equal(previewResult.status,200,preview.reason);
 assert.equal(preview.creditedMass,null);
 assert.equal((await act({action:'confirm',actNumber:'Изменённый номер',confirmationDigest:preview.confirmationDigest,
  original:preview.original})).status,422);
 const confirmation=await act({action:'confirm',actNumber:'Тест 762',confirmationDigest:preview.confirmationDigest,
  original:preview.original});
 const saved=await confirmation.json();
 assert.equal(confirmation.status,200,saved.reason);
 assert.equal(saved.prepared.draft.creditedMass,null);
 const download=route+'&act='+saved.revision.reportId+'&format=xlsx&version=1';
 assert.equal((await client(download)).status,200);
 assert.equal((await other(download)).status,422);
 const manual=await act({action:'preview',actNumber:'Ручной акт'}).then(response=>response.json());
 const manualSave=await act({action:'confirm',actNumber:'Ручной акт',confirmationDigest:manual.confirmationDigest})
  .then(response=>response.json());
 assert.equal(manualSave.prepared.draft.requiresOriginal,true);
});

test('T123 generates an iframe for an approved HTTPS URL and rejects placeholder and HTTP addresses',async()=>{
 const {generateT123}=await import('./t123.mjs');
 const url='https://mirlex-core-migration-test.onrender.com/cabinet2/';
 assert.match(generateT123(url),/<iframe/);
 assert.ok(generateT123(url).includes(url));
 for(const invalid of ['https://staging.example.invalid/','http://mirlex.pro/','https://mirlex.pro/?credential=1'])
  assert.throws(()=>generateT123(invalid),/APPROVED_HTTPS_URL_REQUIRED/);
});
