import test from 'node:test';
import assert from 'node:assert/strict';
import {createMirlexAuth} from './mirlex-auth.mjs';
import {createOrganizationLookup} from '../server/dadata-organization.mjs';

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

test('working organization drives journal, calculation and immutable PP741 drafts without fixture data',async()=>{
 const client=await session(),other=await session();
 const original=await state(client,'work');
 assert.equal(original.profile.name,'');
 assert.deepEqual(original.state.operations,[]);
 assert.deepEqual(original.forms,[]);
 const profileDetails={inn:'0199999992',kpp:'987654321',ogrn:'1260199999993',address:'Тестовый офис',
  preparerName:'Тестовый эколог',legalForm:'ООО',registrationDocument:'Лист записи',okved:'13.92',
  okato:'12345678',oktmo:'12345678',phone:'+70000000000',preparerPosition:'Эколог',
  activities:['production','eaeu'],flags:['export','secondary','recycling']};
 const put=(resource,body,using=client)=>using('/api/'+resource+'?scenario=work',{method:'PUT',body:JSON.stringify(body)});
 const saved=await put('state',{name:'ООО Рабочий учёт',grossKg:'0',version:original.state.version,profileDetails});
 assert.equal(saved.status,200,await saved.clone().text());
 const profile=await saved.json();
 assert.deepEqual(profile.profile.activities,profileDetails.activities);
 assert.deepEqual(profile.profile.flags,profileDetails.flags);
 const operation={type:'production',date:'2026-03-01',name:'Одеяла',code:'13.92.11.110',
  quantity:'1000',reference:'Накладная № 42',version:profile.state.version};
 const recorded=await put('operation',operation);
 assert.equal(recorded.status,200,await recorded.clone().text());
 const first=await recorded.json();
 assert.equal(first.calculation.requiredKg,300);
 assert.ok(Number(first.calculation.feeKopecks)>0);
 assert.equal((await put('operation',operation)).status,409);
 assert.equal((await put('operation',{...operation,type:'packaging',version:first.state.version})).status,422);
 const report='/api/report?scenario=work&form=PP741_APP1';
 const submit=async expected=>{
  const response=await client(report,{method:'POST'});
  assert.equal(response.status,201,await response.clone().text());
  const result=await response.json();
  assert.equal(result.canFileWithAuthority,false);
  const fields=result.prepared.draft.tables[0].rows[0].cells;
  assert.equal(fields.find(cell=>cell.key==='grossKg').value,expected);
 };
 await submit('1000');
 const id=first.state.operations[0].id;
 const changed=await put('operation',{...operation,id,quantity:'1500',version:first.state.version});
 assert.equal(changed.status,200);
 const edited=await changed.json();
 assert.equal(edited.calculation.requiredKg,450);
 assert.equal((await put('operation',{...operation,type:'export',quantity:'20',version:edited.state.version})).status,200);
 const final=await state(client,'work');
 assert.equal(final.state.operations.length,2);
 assert.equal(final.calculation.requiredKg,450);
 await submit('1500');
 const html=await client(report+'&version=1&format=html');
 assert.equal(html.status,200);
 assert.match(await html.text(),/НЕ ДЛЯ ПОДАЧИ/);
 const latest=await client(report+'&version=2&format=xlsx');
 assert.equal(latest.status,200);
 assert.equal(Buffer.from(await latest.arrayBuffer()).readUInt32LE(0),0x04034b50);
 assert.equal((await other(report+'&version=1&format=html')).status,422);
 assert.deepEqual((await state(other,'work')).state.operations,[]);
 let next=final;
 for(const type of ['secondary','recycling','payment']){
  const extra=await put('operation',{...operation,type,quantity:'20',version:next.state.version});
  assert.equal(extra.status,200,type+' · '+await extra.clone().text());
  next=await extra.json();
 }
 const importEntry={...operation,type:'eaeu',quantity:'20',version:next.state.version};
 const rejected=await put('operation',importEntry);
 assert.equal(rejected.status,422);
 assert.match((await rejected.json()).detail,/ТН ВЭД ЕАЭС.*десяти цифр/);
 // This customs code can match several positions. The original source name
 // does not resolve them, so the journal keeps the entry for clarification.
 const imported=await put('operation',{...importEntry,code:'6301100000'});
 assert.equal(imported.status,200,await imported.clone().text());
 next=await imported.json();
 assert.equal(next.state.operations.at(-1).ropStatus,'needs_review');
 assert.equal(next.state.operations.length,6);
 assert.equal(next.calculation.feeKopecks,null);
 assert.deepEqual(next.forms,[]);
 assert.equal((await client(report,{method:'POST'})).status,422);
 assert.equal((await client(report+'&version=2&format=xlsx')).status,200);
});

test('working journal preserves archive history and isolates original documents',async()=>{
 const client=await session(),other=await session();
 const statePath='/api/state';
 const opPath='/api/operation';
 const docPath='/api/document';
 const send=(using,path,method,payload)=>using(path,{method,body:JSON.stringify(payload)});
 for(const using of [client,other]){
  const original=await (await using(statePath)).json();
  assert.equal(original.profile.name,'');
  const profile=await send(using,statePath,'PUT',{name:'ООО Учёт',grossKg:'0',version:original.state.version,
   profileDetails:{inn:'0199999992',kpp:'0199AB001',ogrn:'1260199999993',address:'Тестовый адрес',preparerName:'Эколог',activities:['production'],flags:[]}});
  assert.equal(profile.status,200);
 }
 const original=await (await client(statePath)).json();
 const bytes=Buffer.from('%PDF-1.4\n% primary document test\n%%EOF');
 const file={file:bytes.toString('base64'),fileName:'Накладная.pdf',mimeType:'application/pdf'};
 assert.equal((await send(client,docPath,'POST',{...file,file:'bm90IGEgcGRm'})).status,422);
 const uploaded=await send(client,docPath,'POST',file);
 assert.equal(uploaded.status,201,await uploaded.clone().text());
 const {original:{documentId}}=await uploaded.json();
 const filePath=docPath+'?id='+documentId+'&version=1';
 const download=await client(filePath);
 assert.equal(download.status,200);
 assert.match(download.headers.get('content-disposition'),/^attachment/);
 assert.deepEqual(Buffer.from(await download.arrayBuffer()),bytes);
 assert.equal((await other(filePath)).status,404);
 const saved=await send(client,opPath,'PUT',{type:'production',date:'2026-02-02',name:'Одеяла',code:'13.92.11.110',
  quantity:'800',reference:'Накладная № 8',documentId,version:original.state.version});
 assert.equal(saved.status,200);
 const snapshot=await saved.json(),entry=snapshot.state.operations[0];
 assert.equal(entry.documentId,documentId);
 assert.equal(snapshot.calculation.requiredKg,240);
 const path='/api/operation-history?id='+entry.id;
 assert.equal((await other(path)).status,404);
 const archive=await send(client,opPath,'PUT',{id:entry.id,archive:true,version:snapshot.state.version});
 assert.equal(archive.status,200);
 assert.equal((await archive.json()).calculation.requiredKg,0);
 const {history}=await (await client(path)).json();
 assert.deepEqual(history.map(row=>Boolean(row.snapshot.archived)),[true,false]);
 assert.equal(history[1].snapshot.documentId,documentId);
 assert.equal((await send(client,opPath,'PUT',{id:entry.id,archive:true,version:snapshot.state.version})).status,409);
});

test('working act checks the MIRLEX TSV against existing form validation and does not credit mass',async()=>{
 const client=await session();
 const original=await (await client('/api/state?scenario=training')).json();
 const update=await client('/api/state?scenario=training',{method:'PUT',body:JSON.stringify({name:'ООО Учёт',grossKg:'0',version:original.state.version,
  profileDetails:{inn:'0199999992',kpp:'0199AB001',ogrn:'1260199999993',address:'Тестовый адрес',preparerName:'Эколог',activities:['production'],flags:['recycling']}})});
 assert.equal(update.status,200);
 const catalog=await (await client('/api/catalog?q=13.92.11.110')).json();
 assert.equal(catalog.items[0].norm,30);
 assert.equal(catalog.items[0].group,1);
 const header=(await (await client('/api/act-template?scenario=training')).text()).trim();
 const row=['site','Адрес площадки','1:2:3:4','12345678','row','waste','Отход','43412004514','4','1','100',
  'Продукт','20.16.51.110','ТУ','90','','',''].join('\t');
 const act={actNumber:'1',place:'Площадка',actDate:'2026-03-01',periodStart:'2026-02-01',periodEnd:'2026-02-28',
  executorIdentity:'ООО Учёт',executorInn:'1234567890',executorOgrn:'1234567890123',executorOkved:'38.32',executorOkato:'12345678',
  executorRegisteredAddress:'Адрес',executorRepresentative:'Представитель',executorAuthority:'Устав',
  licenseDetailsOrNotRequired:'Лицензия',ownInfrastructure:true};
 const send=body=>client('/api/act?scenario=training',{method:'POST',body:JSON.stringify(body)});
 assert.equal((await send({action:'preview',act,tableText:'wrong'})).status,422);
 const payload={act:{...act,registryNumber:'test-762'},tableText:header+'\n'+row};
 const checked=await send({action:'preview',...payload});
 assert.equal(checked.status,200,await checked.clone().text());
 const result=await checked.json();
 assert.equal(result.creditedMass,null);
 assert.equal(result.registry.kind,'synthetic');
 assert.equal(result.registry.status,'STAGING_EVIDENCE_MATCH');
 const unmatched=await send({action:'preview',...payload,act:{...payload.act,registryNumber:'wrong'}});
 assert.equal((await unmatched.json()).registry.status,'REVIEW_REQUIRED');
 const revised={...payload,action:'save-intake',confirmationDigest:result.confirmationDigest};
 const saved=await send(revised);
 assert.equal(saved.status,201,await saved.clone().text());
 assert.equal((await saved.json()).creditedMass,null);
 assert.equal((await send(revised)).status,200);
 const {drafts}=await (await client('/api/act-intake?scenario=training')).json();
 assert.equal(drafts.length,1);
 assert.equal(drafts[0].snapshot.status,'TECHNICAL_INTAKE');
 assert.deepEqual((await (await (await session())('/api/act-intake?scenario=training')).json()).drafts,[]);
 assert.equal(result.act.sites[0].rows[0].acceptedKg,'100');
 assert.equal((await send({action:'confirm',act,confirmationDigest:result.confirmationDigest})).status,422);
});

test('contracts retain original, counterparty and exact linked revision across edits',async()=>{
 const client=await session(),other=await session();
 const put=(using,path,edit)=>using(path,{method:'PUT',body:JSON.stringify(edit)});
 for(const using of [client,other]){
  const original=await state(using,'work');
  const saved=await put(using,'/api/state',{name:'ООО Учёт',grossKg:'0',version:original.state.version,
   profileDetails:{inn:'0199999992',kpp:'0199AB001',ogrn:'1260199999993',address:'Тестовый адрес',preparerName:'Эколог',activities:['production'],flags:[]}});
  assert.equal(saved.status,200);
 }
 const path='/api/contract';
 const data={number:'У-762/26',date:'2026-01-10',start:'2026-01-10',end:'2026-12-29',
  partyName:'ООО Переработка',partyInn:'1234567890',version:0};
 assert.equal((await put(client,path,{...data,partyInn:'not-an-inn'})).status,422);
 for(const input of [
  {number:''},{number:'я'.repeat(81)},{number:'Дог\u0000овор'},
  {partyName:' '},{partyName:'я'.repeat(151)},{partyName:'Партнёр\ud800'},
  {partyInn:'12345678901'},{date:'2026-02-29'},{start:'2026-04-31'},{end:'2026-01-09'}
 ]){
  const rejected=await put(client,path,{...data,...input});
  assert.equal(rejected.status,422,JSON.stringify(input));
  assert.equal((await rejected.json()).reason,'INVALID_CONTRACT');
 }
 const creation=await put(client,path,data);
 assert.equal(creation.status,201,await creation.clone().text());
 const {id}=await creation.json();
 const raw=Buffer.from('%PDF-1.4\n% synthetic contract\n%%EOF').toString('base64');
 const uploaded=await client('/api/document',{method:'POST',body:JSON.stringify({file:raw,fileName:'Договор.pdf',mimeType:'application/pdf'})});
 const {original:{documentId}}=await uploaded.json();
 const attached=await put(client,path,{...data,id,version:1,documentId});
 assert.equal(attached.status,200,await attached.clone().text());
 assert.equal((await attached.json()).snapshot.reviewStatus,'TECHNICAL_CHECK_PASSED');
 assert.equal((await put(client,path,{...data,id,version:1})).status,409);
 assert.equal((await other(path+'?id='+id)).status,404);
 const current=await state(client,'work');
 const op={type:'production',date:'2026-03-01',name:'Одеяла',code:'13.92.11.110',
  quantity:'1000',reference:'Накладная № 42',version:current.state.version,contractId:id,contractVersion:2};
 assert.equal((await put(client,'/api/operation',{...op,date:'2026-01-01'})).status,422);
 const recorded=await put(client,'/api/operation',op);
 assert.equal(recorded.status,200,await recorded.clone().text());
 assert.deepEqual((await recorded.json()).state.operations[0].contract,{id,version:2});
 assert.equal((await put(client,path,{...data,id,version:2,documentId,number:'У-762/26-испр'})).status,200);
 const history=await (await client(path+'?id='+id)).json();
 assert.deepEqual(history.history.map(row=>row.version),[3,2,1]);
 assert.equal(history.history[1].snapshot.original.id,documentId);
 assert.equal((await state(client,'work')).state.operations[0].contract.version,2);
});

test('MIRLEX adapter uses existing login and membership contracts and fails closed',async()=>{
 const id='22222222-2222-4222-8222-222222222222',foreign='33333333-3333-4333-8333-333333333333';
 const token='x'.repeat(64);
 let revoked=false,member=id;
 const transport=async(url,options)=>{
  if(url.pathname==='/api/test/auth/login')return Response.json({session_token:token});
  assert.equal(options.headers.authorization,'Bearer '+token);
  assert.equal(options.redirect,'error');
  if(url.pathname==='/api/test/auth/logout'){revoked=true;return Response.json({});}
  assert.equal(url.pathname,'/api/test/organizations');
  return revoked?new Response(null,{status:401}):Response.json({organizations:[{id:member}]});
 };
 const auth=createMirlexAuth('https://auth.mirlex.test',[id],transport);
 assert.equal(await auth.resolve('invalid'),null);
 assert.equal(await auth.login({email:'tester@example.org',password:'synthetic only'}),token);
 assert.equal((await auth.resolve(token)).organizationId,'mirlex:'+id);
 member=foreign;
 assert.equal(await auth.resolve(token),null);
 member=id;
 await auth.logout(token);
 assert.equal(await auth.resolve(token),null);
});

test('PP741 annual draft includes classified domestic product and packaging in the same organization',async()=>{
 const client=await session();
 const put=(path,payload)=>client(path,{method:'PUT',body:JSON.stringify(payload)});
 const profileDetails={inn:'0199999992',kpp:'987654321',ogrn:'1260199999993',address:'Тестовый офис',
  preparerName:'Эколог',legalForm:'ООО',registrationDocument:'Лист записи',okved:'16.24',
  okato:'12345678',oktmo:'12345678',phone:'+70000000000',preparerPosition:'Эколог',activities:['production','packaging'],flags:[]};
 const initial=await state(client,'work');
 let saved=await put('/api/state',{name:'ООО Две линии',grossKg:'0',version:initial.state.version,profileDetails});
 assert.equal(saved.status,200);
 for(const [type,code,quantity] of [['production','13.92.11.110','1000'],['packaging','16.24.11.110','200']]){
  const {state:{version}}=await saved.json();
  saved=await put('/api/operation',{type,code,quantity,date:'2026-03-01',name:'Выпуск',reference:type==='packaging'?'УПД № 2':'УПД № 1',version});
  assert.equal(saved.status,200,await saved.clone().text());
 }
 const report=await client('/api/report?form=PP741_APP1',{method:'POST'});
 assert.equal(report.status,201,await report.clone().text());
 const {prepared:{draft}}=await report.json();
 const rows=draft.tables[0].rows;
 assert.deepEqual(rows.map(row=>[row.group,row.cells.find(cell=>cell.key==='grossKg').value]),[[1,'1000'],[17,'200']]);
 assert.equal(draft.canFileWithAuthority,false);
});

test('working requisites enforce FNS checks on the server and keep string values',async()=>{
 const client=await session();
 const original=await state(client,'training');
 const detail={inn:'0199999992',kpp:'0199AB001',ogrn:'1260199999993',address:'Синтетический адрес',
  preparerName:'Эколог',okved:'46.90',activities:['nonEaeu'],flags:[]};
 const put=details=>client('/api/state?scenario=training',{method:'PUT',body:JSON.stringify({
  name:'Испытание реквизитов',grossKg:'0',version:original.state.version,profileDetails:details
 })});
 const rejected=await put({...detail,inn:'0199999991',ogrn:'1260199999994',okved:'ABC'});
 assert.equal(rejected.status,422);
 assert.deepEqual(Object.keys((await rejected.json()).fields).sort(),['inn','ogrn','okved']);
 assert.equal((await state(client,'training')).state.version,original.state.version);
 const valid=await put(detail);
 assert.equal(valid.status,200);
 const snapshot=await valid.json();
 assert.equal(snapshot.profile.inn,detail.inn);
 assert.equal(snapshot.profile.kpp,detail.kpp);
 const ipClient=await session();
 const ip={...detail,inn:'019999999930',kpp:'',ogrn:'326019999999991'};
 const response=await ipClient('/api/state?scenario=training',{method:'PUT',body:JSON.stringify({
  name:'ИП Испытатель',grossKg:'0',version:(await state(ipClient,'training')).state.version,profileDetails:ip
 })});
 assert.equal(response.status,200,await response.clone().text());
 assert.equal((await response.json()).profile.type,'ip');
});

test('DaData uses documented server methods and returns only form data',async()=>{
 const requests=[];
 const find=createOrganizationLookup('synthetic-key',async(url,options)=>{
  requests.push([url,options.headers.Authorization,JSON.parse(options.body)]);
  return Response.json({suggestions:[{value:'ООО Приёмка',data:{type:'LEGAL',inn:'0199999992',kpp:'0199AB001',
   name:{full_with_opf:'А'.repeat(151),short_with_opf:'ООО Приёмка'},address:{unrestricted_value:'Тестовый адрес'},ogrn:'1260199999993',
   okved:'46.90',okpo:'00123456',okato:'12345678',oktmo:'12345678',opf:{short:'ООО'},unused:{access:'fake'}}}]});
 });
 const result=await find({query:'Приёмка'});
 assert.equal(result.status,200);
 assert.equal(result.items[0].name,'ООО Приёмка');
 assert.equal(result.items[0].okpo,'00123456');
 assert.equal(result.items[0].legalForm,'ООО');
 assert.equal(result.items[0].unused,undefined);
 assert.ok(requests[0][0].endsWith('/suggest/party'));
 assert.equal((await find({query:'0199999992',kpp:'0199AB001'})).status,200);
 assert.ok(requests[1][0].endsWith('/findById/party'));
 assert.equal(requests[1][1],'Token synthetic-key');
 assert.equal(requests[1][2].kpp,'0199AB001');
 const diagnostics=[];
 const record=code=>diagnostics.push(code);
 assert.equal((await createOrganizationLookup(' ',undefined,record)({query:'Приёмка'})).status,503);
 assert.equal((await createOrganizationLookup('synthetic-key',async()=>new Response(null,{status:401}),record)({query:'Приёмка'})).status,503);
 assert.deepEqual(diagnostics,['KEY_MISSING','KEY_REJECTED']);
});
