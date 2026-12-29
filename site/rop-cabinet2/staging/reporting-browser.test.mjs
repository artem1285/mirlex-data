import {checkSupply} from './check-supply.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {draftXlsx} from '../core/draft-xlsx.mjs';
import {snapshotDigest} from '../core/draft-revisions.mjs';
import {workingJournalBinding} from '../server/pp1990-working-documents.mjs';

const require=createRequire(import.meta.url);
const readWorkbook=require('read-excel-file/node');
const {Pool}=require(process.env.MIRLEX_PG_PACKAGE||'pg');
const {chromium}=await import(process.env.MIRLEX_PLAYWRIGHT_PACKAGE||'playwright');
const base=process.env.MIRLEX_STAGING_TEST_URL||'http://127.0.0.1:3080';
const roles=['production','packaging','eaeu','nonEaeu'];
const flags=['export','secondary','recycling'];
const descriptions={
 PP741_APP1:'Отчётность о массе товаров и упаковки',PP741_APP2:'Довыпускная отчётность о массе товаров и упаковки',PP742_APP1:'Отчётность об утилизации',PP1990_APP1:'Расчёт экологического сбора',
 PP1990_APP2:'Довыпускной расчёт для уплаты экосбора',PP1990_APP3:'Годовой расчёт экосбора по эксперименту',
 PP750_APP2:'ПП № 750 · Годовая масса',PP750_APP3:'ПП № 750 · Отчётность об утилизации',
 PP1990_APP4:'Заявление о совместной сверке',PP1990_APP6:'Заявление о зачёте',PP1990_APP8:'Заявление о возврате',
 PP750_INTENT_NOTICE:'Уведомление о намерении самостоятельной утилизации',SURETY_299:'Проект договора поручительства'
};
const requisites={inn:'0199999992',kpp:'987654321',ogrn:'1260199999993',address:'Тестовый адрес № 19',preparerName:'Эколог',
 legalForm:'ООО',registrationDocument:'Запись 19',okved:'13.92',okato:'12345678',oktmo:'12345678',phone:'+70000000000',preparerPosition:'Эколог'};
const goods='Одеяла (кроме электрических одеял)';
const entries={
 production:['13.92.11.110',goods],packaging:['16.24.11.110','Поддоны деревянные'],eaeu:['6301209000',goods],
 nonEaeu:['6103490001','Брюки мужские или для мальчиков трикотажные или вязаные']
};
async function open(browser,name,profile,{complete=true,selected=[]}={}){
 const page=await browser.newPage({acceptDownloads:true});
 page.setDefaultTimeout(10000);
 await page.goto(base);
 await page.locator('#scenario').selectOption('training');
 const area=page.locator('#workspace');
 const button=(name,root=area)=>root.getByRole('button',{name,exact:true});
 const go=key=>page.locator('[data-section="'+key+'"]').click();
 const state=(year=2026)=>page.evaluate(async year=>{
  const response=await fetch('/api/state?scenario=training&year='+year);
  if(!response.ok)throw Error('state '+response.status);
  return response.json();
 },year);
 const field=key=>area.locator('input[name="'+key+'"]');
 const fill=async values=>{for(const [key,value] of Object.entries(values))await field(key).fill(value);};
 const savedFields=complete?requisites:Object.fromEntries(Object.entries(requisites).filter(([key])=>
  !['registrationDocument','preparerPosition'].includes(key)));
 await fill({name,...savedFields});
 for(const type of [...profile,...selected])await area.locator('input[value="'+type+'"]').check();
 await button('Сохранить и перейти к учёту').click();
 await area.getByRole('heading',{name:'Сводный журнал'}).waitFor();
 const cookie=(await page.context().cookies()).find(item=>item.name==='mirlex_demo');
 assert.ok(cookie?.value);
 async function entry(type,{date='2026-03-04',quantity='1200',reference='Источник '+type,original,supply=false}={}){
  const add=area.getByRole('button',{name:/^＋ Добавить(?: платёж| операцию)?$/});
  await (await add.count()?add:button('Добавить запись')).click();
  if(await area.locator('.mx-jrn-add-details').count())await area.locator('.mx-jrn-add-details > summary').click();
  await area.locator('select[name=type]').selectOption(type);
  const [code,name]=entries[type]??['',type];
  await fill({date,quantity,reference,code,name});
  if(original)await area.locator('select[name=documentId]').selectOption(original);
  const waiting=page.waitForResponse(r=>r.url().includes('/api/operation?')&&r.request().method()==='PUT');
  await button(/^Сохранить (?:операцию|запись)$/).click();
  const response=await waiting;
  assert.equal(response.status(),200,await response.text());
  if(['payment','export'].includes(type))await area.locator('.mx-registry-entry').filter({hasText:reference}).waitFor();
  else if(supply)await checkSupply(area,type,date,reference);
  else await area.locator('article').filter({hasText:reference}).first().waitFor();
  return (await response.json()).state.operations.find(op=>op.reference===reference);
 }
 // Existing assertions count the previously supported forms; PP868 has separate targeted checks.
 const draftActions=()=>area.locator('[data-report-available=true]:not([data-report-form^=PP868_]) > span').allTextContents();
 async function prepare(formId,choice){
  const row=area.locator('[data-report-form='+formId+']');
  const card=row.locator('..');
  const group=row.locator('xpath=ancestor::details[contains(@class,"mx-report") and not(contains(@class,"mx-report-form-card"))]');
  if(await group.getAttribute('open')===null)await group.locator(':scope > summary').click();
  if(await card.getAttribute('open')===null)await card.locator(':scope > summary').click();
  if(choice)await row.getByRole('combobox').selectOption({label:choice});
  const pending=page.waitForResponse(response=>response.url().includes('form='+formId)&&response.request().method()==='POST');
  await button('Подготовить черновик',row).click();
  const response=await pending;
  assert.equal(response.status(),201,(await response.text()).slice(0,1200));
  const result=await response.json();
  await page.getByText('Сохранена версия '+result.revision.version+'.',{exact:true}).waitFor();
  const preview=area.locator('a[href*="form='+formId+'&"][href*="version='+result.revision.version+'&"]')
   .filter({hasText:'Предпросмотр'}).first();
  await preview.waitFor();
  return result;
 }
 return {page,area,button,go,state,field,fill,entry,draftActions,prepare,owner:cookie.value+':training'};
}

function draftCell(prepared,key){
 return prepared.draft.tables.flatMap(table=>table.rows)
  .flatMap(row=>row.cells).filter(cell=>cell.key===key).map(cell=>cell.value);
}
async function checkDeliverables(app,saved,{name,quantity,htmlOnly=false,marks=[]}){
 const {page,area}=app;
 const reportId=saved.revision.reportId;
 const form=reportId.split(':')[0];
 const version=String(saved.revision.version);
 const link=(label)=>area.getByRole('link',{name:label,exact:true}).filter({visible:true});
 const hrefFor=async label=>{
  for(const candidate of await link(label).all()){
   const href=await candidate.getAttribute('href');
   const url=new URL(href,base);
   const p=url.searchParams;
   if(p.get('form')===form&&p.get('version')===version&&
    (p.get('release')??null)===(reportId.split(':')[1]??null))return {candidate,href};
  }
  assert.fail('Отсутствует ссылка '+form+' '+version+' '+label);
 };
 const {href:preview}=await hrefFor('Предпросмотр');
 const response=await page.evaluate(async href=>{
  const r=await fetch(href);
  return {status:r.status,disposition:r.headers.get('content-disposition'),body:await r.text()};
 },preview);
 assert.equal(response.status,200,response.body.slice(0,600));
 assert.match(response.disposition,/^inline/);
 const collected={};
 for(const label of htmlOnly?['HTML']:['HTML','XLSX','XML','JSON']){
  const {candidate,href}=await hrefFor(label);
  const expectDownload=page.waitForEvent('download');
  await candidate.click();
  const download=await expectDownload;
  const bytes=await readFile(await download.path());
  if(label==='HTML'){
   const html=bytes.toString();
   assert.equal(html,response.body);
   assert.match(html,/НЕ ДЛЯ ПОДАЧИ/);
   for(const mark of [name,...marks])assert.ok(html.includes(mark),form+' HTML · '+mark);
   if(quantity&&!htmlOnly)assert.match(html,new RegExp('>\\s*'+quantity+'\\s*<'));
  }else if(label==='XLSX'){
   const sheets=await readWorkbook.readSheetNames(bytes);
   const cells=(await Promise.all(sheets.map(sheet=>readWorkbook.default(bytes,{sheet})))).flat(2);
   assert.ok(cells.includes(name),form+' XLSX organization');
   if(quantity)assert.ok(cells.some(value=>String(value)===quantity),form+' XLSX quantity '+quantity);
  }else if(label==='XML'){
   const xml=bytes.toString();
   assert.match(xml,/<Workbook /);
   assert.ok(xml.includes(name),form+' XML organization');
   if(quantity)assert.match(xml,new RegExp('>'+quantity+'</Data>'));
  }else{
   const {payload,digest}=JSON.parse(bytes.toString());
   assert.equal(digest,snapshotDigest(payload));
   assert.equal(payload.revision.digest,saved.revision.digest);
   assert.equal(payload.prepared.draft.organization.name,name);
   assert.equal(payload.prepared.canFileWithAuthority,false);
   collected.json=payload;
  }
  collected[label]={href,bytes};
 }
 return collected;
}

test('Chromium profiles prepare only applicable forms with HTML, XLSX, XML and JSON from the saved journal',{timeout:150000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  for(const [index,profile] of [...roles.map(role=>[role]),roles].entries()){
   const name='ООО Испытание формы '+index;
   const app=await open(browser,name,profile);
   for(const type of profile)await app.entry(type);
   await app.go('reports');
   const annual=profile.some(role=>role!=='nonEaeu');
   const expected=[...(annual?['PP741_APP1','PP1990_APP1']:[]),...(profile.includes('nonEaeu')?['PP750_APP2','PP1990_APP3']:[])];
   assert.deepEqual((await app.draftActions()).sort(),expected.map(id=>descriptions[id]).sort());
   for(const form of expected){
    const saved=await app.prepare(form);
    const gross=['PP741_APP1','PP750_APP2'].includes(form)?'1200':null;
    if(gross)assert.ok(draftCell(saved.prepared,'grossKg').includes(gross));
    const artifacts=await checkDeliverables(app,saved,{name,quantity:gross});
    const manifest=artifacts.json.prepared.journalSources;
    assert.equal(manifest.length,form==='PP741_APP1'||form==='PP1990_APP1'?profile.filter(role=>role!=='nonEaeu').length:1);
    assert.ok(manifest.every(row=>row.quantity==='1200'&&row.reference.startsWith('Источник')));
   }
   await app.page.close();
  }
 }finally{await browser.close();}
});

test('Annual mass reconciles planned supplies and traces each original revision',{timeout:90000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const name='ООО Сверка плановых поставок';
  const app=await open(browser,name,['production','packaging']);
  const {area,page,button}=app;
  await button('Документы').click();
  const pdf=(name,mark)=>({name,mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n% '+mark+'\n%%EOF')});
  const v1=pdf('Первичный документ.pdf','revision 1'),v2=pdf('Уточнённый оригинал.pdf','revision 2');
  await area.getByLabel('Первичный документ').setInputFiles(v1);
  await button('Сохранить документы').click();
  await page.getByText('Сохранено документов: 1.',{exact:true}).waitFor();
  const original=(await app.state()).documents[0];
  await button('Журнал').click();
  const actual=await app.entry('production',{quantity:'1100',reference:'Выпуск фактический',original:original.id});
  await button('Документы').click();
  await button('Реестр документов').click();
  const doc=area.locator('article.mx-document-register-card').filter({hasText:v1.name});
  await doc.locator('summary').click();
  await doc.getByRole('button',{name:'Заменить файл',exact:true}).click();
  await area.getByLabel('Новый оригинал',{exact:true}).setInputFiles(v2);
  await button('Сохранить новую версию').click();
  await page.getByText('Новая версия оригинала сохранена.').waitFor();
  const amended=(await app.state()).documents.find(d=>d.id===original.id&&d.version===2);
  assert.ok(amended);
  await button('Журнал').click();
  const planned=await app.entry('production',{date:'2026-12-26',quantity:'100',reference:'Выпуск запланированный',original:original.id+':2'});
  const packing=await app.entry('packaging',{quantity:'40',reference:'Упаковка фактическая'});
  const futurePack=await app.entry('packaging',{date:'2026-12-26',quantity:'10',reference:'Упаковка запланированная'});
  const state=await app.state();
  assert.equal(state.record.grossKg,'1140');
  assert.equal(state.calculation.requiredKgExact,'360');
  // 1100 × 30% × 20250/1000 + 40 × 75% × 3808/1000.
  assert.equal(state.calculation.feeKopecks,'679674');
  assert.equal(state.massByKind.producedGoodsKg,'1100');
  assert.equal(state.massByKind.packagingKg,'40');
  assert.equal(state.state.operations.length,4);
  const actualIds=[actual.id,packing.id].sort();
  assert.deepEqual(state.calculation.positions.flatMap(row=>row.sourceIds).sort(),actualIds);
  await app.go('reports');
  const first=await app.prepare('PP741_APP1');
  assert.deepEqual(first.prepared.journalSources.map(row=>row.id).sort(),actualIds);
  assert.deepEqual(draftCell(first.prepared,'grossKg').sort(),['1100','40']);
  const source=first.prepared.journalSources.find(row=>row.id===actual.id);
  assert.equal(source.original.version,1);
  assert.equal(source.original.sha256,original.sha256);
  const v1Exports=await checkDeliverables(app,first,{name,quantity:'1100'});
  const fee1=await app.prepare('PP1990_APP1');
  assert.deepEqual(fee1.prepared.journalSources.map(row=>row.id).sort(),actualIds);
  assert.equal(fee1.prepared.journalSources.find(row=>row.id===actual.id).original.sha256,original.sha256);
  await app.go('accounting');
  await button('Поставки').click();
  const goodsCard=area.locator('.mx-supply-overview article').filter({hasText:'Масса товаров'});
  const packagingCard=area.locator('.mx-supply-overview article').filter({hasText:'Масса упаковки'});
  await goodsCard.getByText(/1\s200 кг/).waitFor();
  await goodsCard.getByText('Из них запланировано: 100 кг.',{exact:true}).waitFor();
  await packagingCard.getByText('50 кг',{exact:true}).waitFor();
  await packagingCard.getByText('Из них запланировано: 10 кг.',{exact:true}).waitFor();
  await area.locator('.mx-supply-entry summary').filter({hasText:'26.12.2026'}).first().getByText(/Запланировано/).waitFor();
  await app.go('overview');
  await area.getByText('Запланировано: товары 100 кг, упаковка 10 кг.',{exact:true}).waitFor();
  await app.go('calculation');
  await area.getByText('Запланировано: товары 100 кг, упаковка 10 кг.',{exact:true}).waitFor();
  const calcCard=area.locator('.mx-calc-position').filter({hasText:actual.reference});
  await calcCard.locator('xpath=ancestor::details[contains(@class,"mx-calc-category")]').locator(':scope > summary').click();
  await calcCard.locator(':scope > summary').click();
  await calcCard.getByRole('button',{name:'Открыть исходные операции',exact:true}).click();
  await area.getByRole('heading',{name:'Операции из выбранного источника'}).waitFor();
  const traced=area.locator('article').filter({hasText:actual.reference});
  await traced.locator('.mx-entry-more > summary').click();
  const originalHref=await traced.getByRole('link',{name:v1.name,exact:true}).getAttribute('href');
  const bytes=await page.evaluate(async href=>Array.from(new Uint8Array(await(await fetch(href)).arrayBuffer())),originalHref);
  assert.deepEqual(Buffer.from(bytes),v1.buffer);
  await app.go('calculation');
  await button('Открыть запланированные операции').click();
  await area.getByRole('heading',{name:'Операции из выбранного источника'}).waitFor();
  const row=area.locator('article').filter({hasText:planned.reference});
  await row.getByRole('button',{name:'Изменить',exact:true}).click();
  await app.fill({date:state.calculation.asOf});
  const pending=page.waitForResponse(r=>r.url().includes('/api/operation?')&&r.request().method()==='PUT');
  await button(/^Сохранить (?:операцию|запись)$/).click();
  const response=await pending;
  assert.equal(response.status(),200,await response.text());
  await page.getByText('Операция сохранена.',{exact:true}).waitFor();
  const updated=await app.state();
  assert.equal(updated.record.grossKg,'1240');
  assert.equal(updated.calculation.requiredKgExact,'390');
  assert.equal(updated.calculation.feeKopecks,'740424');
  assert.equal(updated.massByKind.producedGoodsKg,'1200');
  assert.equal(updated.massByKind.packagingKg,'40');
  assert.deepEqual(updated.calculation.positions.flatMap(row=>row.sourceIds).sort(),[...actualIds,planned.id].sort());
  await app.go('reports');
  const second=await app.prepare('PP741_APP1');
  assert.equal(second.revision.previousDigest,first.revision.digest);
  assert.deepEqual(draftCell(second.prepared,'grossKg').sort(),['1200','40']);
  const versions=Object.fromEntries(second.prepared.journalSources.filter(row=>row.original).map(row=>[row.id,row.original]));
  assert.equal(versions[actual.id].version,1);assert.equal(versions[actual.id].sha256,original.sha256);
  assert.equal(versions[planned.id].version,2);assert.equal(versions[planned.id].sha256,amended.sha256);
  assert.ok(!second.prepared.journalSources.some(row=>row.id===futurePack.id));
  await checkDeliverables(app,second,{name,quantity:'1200'});
  const fee2=await app.prepare('PP1990_APP1');
  assert.equal(fee2.revision.previousDigest,fee1.revision.digest);
  assert.deepEqual(fee2.prepared.journalSources.map(row=>row.id).sort(),[...actualIds,planned.id].sort());
  await page.reload();
  await area.getByRole('heading',{name:'История черновиков'}).waitFor();
  const old=await page.evaluate(async href=>await(await fetch(href)).text(),v1Exports.HTML.href);
  assert.equal(old,v1Exports.HTML.bytes.toString());
 }finally{await browser.close();}
});

test('Reporting explains missing sources, preserves a prior draft after correction and reload, and scopes history by year',{timeout:90000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const name='ООО Корректировка';
  const app=await open(browser,name,['production'],{complete:false});
  await app.go('reports');
  const card=app.area.locator('details.mx-report').filter({has:app.page.locator('summary').getByText(descriptions.PP741_APP1,{exact:true})});
  await card.locator(':scope > summary').click();
  await card.getByText(/В карточке организации заполните:.*Регистрационный документ.*Должность/).waitFor();
  await card.getByText(/В журнале за 2026 год нужна активная операция/).waitFor();
  assert.equal(await card.getByRole('button',{name:'Подготовить черновик'}).count(),0);
  await app.button('Открыть реквизиты организации',card).click();
  assert.equal(await app.field('inn').inputValue(),requisites.inn);
  await app.fill({registrationDocument:requisites.registrationDocument,preparerPosition:requisites.preparerPosition});
  await app.button('Сохранить и перейти к учёту').click();
  await app.area.getByRole('heading',{name:'Сводный журнал'}).waitFor();
  await app.button('Документы').click();
  const pdf=Buffer.from('%PDF-1.4\n% synthetic reporting document\n%%EOF');
  await app.area.getByLabel('Первичный документ').setInputFiles({name:'Источник отчёта.pdf',mimeType:'application/pdf',buffer:pdf});
  await app.button('Сохранить документы').click();
  await app.page.getByText('Сохранено документов: 1.',{exact:true}).waitFor();
  const original=(await app.state()).documents[0];
  await app.button('Журнал').click();
  const op=await app.entry('production',{original:original.id});
  await app.go('reports');
  const first=await app.prepare('PP741_APP1');
  const v1=await checkDeliverables(app,first,{name,quantity:'1200'});
  assert.equal(v1.json.prepared.journalSources[0].original.sha256,original.sha256);
  assert.equal(v1.json.prepared.journalSources[0].original.version,1);
  await app.go('accounting');
  await app.area.locator('article').filter({hasText:op.reference}).getByRole('button',{name:'Изменить',exact:true}).click();
  await app.fill({quantity:'1800'});
  await app.button(/^Сохранить (?:операцию|запись)$/).click();
  await app.area.getByText(/1\s800 кг/).waitFor();
  await app.go('reports');
  const second=await app.prepare('PP741_APP1');
  assert.equal(second.revision.previousDigest,first.revision.digest);
  await checkDeliverables(app,second,{name,quantity:'1800'});
  await app.page.reload();
  await app.area.getByRole('heading',{name:'История черновиков'}).waitFor();
  const old=await app.page.evaluate(async href=>await(await fetch(href)).text(),v1.HTML.href);
  assert.equal(old,v1.HTML.bytes.toString());
  await app.area.locator('.mx-report').first().locator(':scope > summary').click();
  await app.go('organization');
  await app.area.locator('input[value=packaging]').check();
  await app.button('Сохранить и перейти к учёту').click();
  await app.area.getByRole('heading',{name:'Сводный журнал'}).waitFor();
  await app.entry('packaging',{quantity:'700'});
  await app.go('reports');
  const third=await app.prepare('PP741_APP1');
  assert.equal(third.revision.version,3);
  assert.deepEqual(draftCell(third.prepared,'grossKg').sort(),['1800','700'].sort());
  await checkDeliverables(app,third,{name,quantity:'700'});
  await app.page.locator('#period').selectOption('2027');
  await app.area.locator('.mx-report').first().getByText(/В журнале за 2027 год/).waitFor({state:'attached'});
  assert.deepEqual(await app.draftActions(),[]);
  assert.equal(await app.area.getByRole('heading',{name:'История черновиков'}).count(),0);
  await app.page.locator('#period').selectOption('2026');
  await app.area.getByRole('heading',{name:'История черновиков'}).waitFor();
  assert.equal(await app.area.getByRole('row').filter({hasText:descriptions.PP741_APP1}).count(),3);
 }finally{await browser.close();}
});

test('Mixed browser organization exports reviewed applications, release security and recycling from scoped PostgreSQL sources',{timeout:140000},async()=>{
 const pool=new Pool({connectionString:process.env.MIRLEX_STAGING_DATABASE_URL,options:'-c search_path=cabinet2_staging'});
 assert.equal((await pool.query('select current_database() as name')).rows[0].name,'mirlex_cabinet2_test');
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const name='ООО Испытание подтверждённых форм';
  const app=await open(browser,name,roles,{selected:flags});
  const tab=label=>app.button(label,app.area.getByRole('navigation',{name:'Подразделы учёта'})).click();
  await tab('Номенклатура');
  await app.button('Добавить позицию').click();
  await app.fill({code:entries.production[0],name:goods});
  await app.button('Сохранить позицию').click();
  await app.page.getByText('Позиция сохранена.').waitFor();
  await tab('Документы');
  await app.area.getByLabel('Первичный документ').setInputFiles({name:'Источники подтверждений.pdf',mimeType:'application/pdf',
   buffer:Buffer.from('%PDF-1.4\n% synthetic evidence file\n%%EOF')});
  await app.button('Сохранить документы').click();
  await app.page.getByText('Сохранено документов: 1.',{exact:true}).waitFor();
  const doc=(await app.state()).documents[0];
  await tab('Поставки');
  const production=await app.entry('production',{supply:true,original:doc.id});
  await app.entry('packaging',{supply:true});
  await app.entry('eaeu',{supply:true});
  const imported=await app.entry('nonEaeu',{supply:true});
  const release=await app.entry('nonEaeu',{supply:true,date:'2026-12-29',reference:'Довыпускная ДТ 29',quantity:'1200'});
  await tab('Экспорт');
  const exported=await app.entry('export',{quantity:'100',original:doc.id});
  await tab('Вторсырьё');
  await app.entry('secondary',{quantity:'20',original:doc.id});
  await tab('Утилизация');
  const recycled=await app.entry('recycling',{quantity:'100',original:doc.id});
  await tab('Платежи');
  const payment=await app.entry('payment',{quantity:'101,05',reference:'Поручение № 87',original:doc.id});
  await tab('Журнал');
  await app.button('Загрузить Excel').click();
  const importBox=app.area.locator('.mx-journal-import');
  const headings=['Вид операции','Дата','Наименование','Код','Количество','Документ','Строка первичного документа'];
  await importBox.getByLabel('Книга Excel (.xlsx)').setInputFiles({name:'Вторая накладная.xlsx',
   mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:draftXlsx([{name:'Журнал',rows:[
    headings,['production','2026-03-05',goods,entries.production[0],'150','Накладная из XLSX','1'],
    ['production','2026-03-05',goods,entries.production[0],'150','Накладная из XLSX','2']
   ]}])});
  await app.button('Внести в журнал (2)',importBox).click();
  await app.page.getByText('Импортировано операций: 2.',{exact:true}).waitFor();
  const data=await app.state();
  const imports=data.state.operations.filter(op=>op.importedFromWorkbook);
  assert.equal(imports.length,2);
  assert.ok(data.nomenclature.some(position=>position.code===production.code&&position.type==='production'&&position.name===production.name));
  assert.equal(data.record.exportKg,'0');
  assert.equal(data.calculation.recycledKg,'0');
  const organizationId=app.owner,organization=data.profile;
  const bindings=ops=>Object.fromEntries(ops.map(op=>[op.id,workingJournalBinding(op)]));
  async function publish(form,ids,input,ops=[]){
   const sources=Object.fromEntries([...new Set(ids)].map(id=>[id,'v1']));
   for(const id of Object.keys(sources))await pool.query(
    'insert into mirlex2_pp1990_750_source values ($1,2026,$2,$3,true) on conflict do nothing',[organizationId,id,'v1']);
   await pool.query('insert into mirlex2_pp1990_750_snapshot values ($1,2026,$2,$3,$4,true)',
    [organizationId,form,sources,{organization,...input,journalBindings:bindings(ops)}]);
  }

  const actId='reviewed-act',experimentAct='reviewed-act-experiment';
  const recycling={verified:true,documentIds:[actId],currentKg:'100',priorKg:'0',selfRecycledKg:'0',
   contractRecycledKg:'100',registryNumber:'Р-91',actRefs:'Проверенный акт № 91',contractRefs:'Договор № 91',
   outputName:'Изделие',outputOkpd:'22.22.19',outputKg:'100'};
  const allocationControl={serverReservationVerified:true,evidence:[{id:actId,documentId:actId,maximumKg:'100',
   officialVerified:true,registryVerified:true,classificationVerified:true,legalPeriodVerified:true,documentVerified:true}],
   allocations:[{id:'allocated',evidenceId:actId,kg:'100',reportingYear:2026,obligationId:production.id,
    periodEligibilityVerified:true,groupEligibilityVerified:true,carryoverEligibilityVerified:true,externalPriorUseChecked:true}]};
  const experimentGroup=data.records.find(item=>item.id===imported.id).group;
  allocationControl.evidence.push({...allocationControl.evidence[0],id:experimentAct,documentId:experimentAct});
  allocationControl.allocations.push({...allocationControl.allocations[0],id:'allocated-experiment',evidenceId:experimentAct,obligationId:imported.id});
  const sourceOps=[production,...imports,exported,recycled,imported];
  await publish('PP1990_APP1',[...sourceOps.map(op=>op.id),actId,'reviewed-export',experimentAct],{
   workingEvidence:{attachments:[],allocationControl,positions:[{rowId:production.id,group:1,grossKg:'1500',recycling,
    export:{verified:true,kg:'100',documentId:'reviewed-export',reference:'Подтверждённый вывоз № 91',exporter:'Самостоятельно'}},
    {rowId:imported.id,group:experimentGroup,grossKg:'1200',recycling:{...recycling,actRefs:'Проверенный акт эксперимента № 92',
     documentIds:[experimentAct]}}]}
  },sourceOps);

  const paymentEvidence={organizationId,name:'Поручение № 87',documentId:'verified-payment-87',kind:'payment',verified:true};
  const authority={organizationId,name:'Полномочия № 87',documentId:'verified-authority-87',kind:'signer_authority',verified:true};
  const application={applicationDate:'2026-12-01',signer:{name:organization.preparerName,authorityVerified:true},
   attachments:[paymentEvidence,authority],
   reconciliation:{organizationId,officialVerified:true,number:'Сверка № 87',date:'2026-11-15',availableKopecks:'10105'},
   payments:[{organizationId,verified:true,number:'87',date:payment.date}],reason:'Переплата',calculationReference:'Расчёт 87'};
  for(const form of ['PP1990_APP4','PP1990_APP6','PP1990_APP8'])
   await publish(form,[payment.id,paymentEvidence.documentId,authority.documentId],{
    ...application,...(form==='PP1990_APP8'?{requestedKopecks:'105',bank:{organizationId,verified:true,name:'Тестовый банк',
     account:'0'.repeat(20),correspondentAccount:'1'.repeat(20),settlementAccount:'2'.repeat(20)}}:{})
   },[payment]);

  const quote=data.releaseChoices.find(choice=>choice.id===release.id);
  assert.ok(quote);
  await app.go('reports');
  const before=await app.prepare('PP1990_APP2');
  await checkDeliverables(app,before,{name});
  const quoteAmount=before.prepared.draft.tables.reduce((sum,table)=>sum+Math.round(Number(table.summary.payableRub)*100),0);
  assert.ok(quoteAmount>0);
  const shipment={id:release.id,organizationId,verified:true,origin:'import_non_eaeu',releaseDate:release.date,
   kind:'goods',productListed:true,classificationVerified:true,declarationReference:release.reference};
  const fee={organizationId,shipmentId:release.id,verified:true,calculationReference:'Довыпускной расчёт 29',kopecks:String(quoteAmount)};
  const security={organizationId,shipmentId:release.id,originalVerified:true,documentId:'reviewed-bank-guarantee',kind:'bank_guarantee',
   number:'Гарантия № 29',issuedOn:'2026-12-20',expiresOn:'2027-10-15',kopecks:fee.kopecks,bankEligibilityVerified:true};
  await publish('PP750_INTENT_NOTICE',[release.id,security.documentId],{shipment,fee,security,noticeDate:'2026-12-28'},[release]);
  const party={verified:true,name:'Сторона',address:'Адрес',inn:'1234567890',ogrn:'1234567890123',representative:'Представитель',
   authority:'Полномочия',signer:'Подписант',account:'0'.repeat(20),bank:'Банк',correspondentAccount:'1'.repeat(20),bik:'0'.repeat(9)};
  await publish('SURETY_299',[release.id,'reviewed-surety'],{shipment,fee,contractDate:'2026-12-28',
   place:'Москва',expiresOn:'2027-10-15',creditor:{...party,authorityType:'rpn'},
   debtor:{...party,organizationId,name,address:organization.address,inn:organization.inn,ogrn:organization.ogrn,kpp:organization.kpp},
   surety:{...party,name:'Синтетический поручитель',registryVerified:true,registryNumber:'Р-99'}
  },[release]);

  await app.page.reload();
  const checked=await app.state();
  assert.equal(checked.record.exportKg,'100');
  assert.equal(checked.calculation.recycledKg,'200');
  const annual=await app.prepare('PP741_APP1');
  assert.ok(draftCell(annual.prepared,'grossKg').includes('1500'));
  assert.ok(draftCell(annual.prepared,'exportKg').includes('100'));
  await checkDeliverables(app,annual,{name,quantity:'1500'});
  const utilization=await app.prepare('PP742_APP1');
  assert.ok(draftCell(utilization.prepared,'creditedKg').includes('100'));
  await checkDeliverables(app,utilization,{name,quantity:'100'});
  const experimentUtilization=await app.prepare('PP750_APP3');
  assert.ok(draftCell(experimentUtilization.prepared,'creditedKg').includes('100'));
  await checkDeliverables(app,experimentUtilization,{name,htmlOnly:true,marks:['Проверенный акт эксперимента № 92']});
  let priorApplication;
  for(const [form,marks] of [
   ['PP1990_APP4',['Поручение № 87']],
   ['PP1990_APP6',['Сверка № 87','101 рублей 05 копеек']],
   ['PP1990_APP8',['Сверка № 87','Тестовый банк','1 рублей 05 копеек']],
   ['PP750_INTENT_NOTICE',[release.reference,security.number]],
   ['SURETY_299',[release.reference,'Синтетический поручитель','Р-99']]
  ]){
   const saved=await app.prepare(form);
   const files=await checkDeliverables(app,saved,{name,htmlOnly:true,marks});
   if(form==='PP1990_APP4')priorApplication={saved,files};
  }
  await app.go('organization');
  await app.fill({address:'Исправленный адрес из карточки № 998'});
  await app.button('Сохранить и перейти к учёту').click();
  await app.area.getByRole('heading',{name:'Сводный журнал'}).waitFor();
  await app.go('reports');
  const corrected=await app.prepare('PP1990_APP4');
  assert.equal(corrected.revision.previousDigest,priorApplication.saved.revision.digest);
  await checkDeliverables(app,corrected,{name,htmlOnly:true,marks:['Исправленный адрес из карточки № 998']});
  const priorHtml=await app.page.evaluate(async href=>await(await fetch(href)).text(),priorApplication.files.HTML.href);
  assert.equal(priorHtml,priorApplication.files.HTML.bytes.toString());

  // Editing a catalogue card does not retroactively alter the journal line.
  await app.go('accounting');
  await tab('Номенклатура');
  const productionCard=app.area.locator('.mx-nomenclature-card').filter({hasText:production.name})
   .filter({hasText:'ОКПД 2: '+production.code});
  await app.button('Изменить позицию',productionCard).click();
  await app.fill({code:'13.92.11.120'});
  const catalogueSave=app.page.waitForResponse(r=>r.url().includes('/api/nomenclature?')&&r.request().method()==='PUT');
  await app.button('Сохранить позицию').click();
  const catalogueResponse=await catalogueSave;
  assert.ok(catalogueResponse.ok(),await catalogueResponse.text());
  await app.button('Сохранить позицию').waitFor({state:'detached'});
  const updatedCard=app.area.locator('.mx-nomenclature-card').filter({hasText:production.name})
   .filter({hasText:'ОКПД 2: 13.92.11.120'});
  await updatedCard.locator(':scope > details > summary').click();
  await updatedCard.getByText(/ОКПД 2: 13\.92\.11\.120/).waitFor();
  assert.ok((await app.state()).nomenclature.some(item=>item.name===production.name&&item.code==='13.92.11.120'));
  assert.equal((await app.state()).state.operations.find(op=>op.id===production.id).code,production.code);
  await tab('Документы');
  await app.area.getByLabel('Первичный документ').setInputFiles({name:'Уточнённая накладная.pdf',mimeType:'application/pdf',
   buffer:Buffer.from('%PDF-1.4\n% synthetic correction\n%%EOF')});
  await app.button('Сохранить документы').click();
  await app.page.getByText('Сохранено документов: 1.',{exact:true}).waitFor();
  const replacement=(await app.state()).documents.find(file=>file.name==='Уточнённая накладная.pdf');
  await tab('Поставки');
  await app.area.locator('article').filter({hasText:production.reference}).getByRole('button',{name:'Изменить',exact:true}).click();
  await app.area.locator('select[name=documentId]').selectOption(replacement.id);
  await app.button(/^Сохранить (?:операцию|запись)$/).click();
  await app.page.getByText('Операция сохранена.',{exact:true}).waitFor();
  await app.go('reports');
  const formula=await app.prepare('PP741_APP1');
  assert.equal(formula.prepared.journalSources.find(row=>row.id===production.id).original.name,replacement.name);
  assert.equal(annual.prepared.journalSources.find(row=>row.id===production.id).original.name,doc.name);
  assert.equal(await app.area.locator('[data-report-form=PP742_APP1][data-report-available=true]').count(),0);
  assert.equal((await app.state()).calculation.evidenceWarning,'VERIFIED_JOURNAL_EVIDENCE_OUTDATED');

  for(const [section,reference,quantity] of [
   ['Экспорт',exported.reference,'110'],['Вторсырьё','Источник secondary','25'],
   ['Утилизация',recycled.reference,'125'],['Платежи',payment.reference,'103.05']
  ]){
   await app.go('accounting');
   await tab(section);
   await app.area.locator('article').filter({hasText:reference}).getByRole('button',{name:'Изменить',exact:true}).click();
   await app.fill({quantity});
   const pending=app.page.waitForResponse(r=>r.url().includes('/api/operation?')&&r.request().method()==='PUT');
   await app.button(/^Сохранить (?:операцию|запись)$/).click();
   const response=await pending;
   assert.equal(response.status(),200,await response.text());
   assert.equal((await response.json()).state.operations.find(op=>op.reference===reference).quantity,quantity);
   await app.area.locator('button').filter({hasText:/^Сохранить (?:операцию|запись)$/}).waitFor({state:'detached'});
   assert.equal((await app.state()).state.operations.find(op=>op.reference===reference).quantity,quantity);
  }
  await app.go('reports');
  assert.equal(await app.area.locator('[data-report-form=PP1990_APP8][data-report-available=true]').count(),0);
  const current=await app.state();
  assert.equal(current.reviewedSourceIssues.PP1990_APP8,'VERIFIED_JOURNAL_EVIDENCE_OUTDATED');
  const declarations=current.calculation;
  assert.equal(declarations.recycledKg,'0');
 }finally{await browser.close();await pool.end();}
});

test('Reporting transition model preserves scoped form availability and history across sections, years and reloads',{timeout:90000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const app=await open(browser,'ООО Модель отчётности',['production']);
  await app.entry('production');
  await app.go('reports');
  const original=await app.prepare('PP741_APP1');
  const headings={organization:'Организация',overview:'Обзор',accounting:'РОП-Учёт',
   calculation:'РОП-Расчёт',reports:'РОП-Отчётность'};
  const actions=[...Object.keys(headings),'year','reload'];
  const words=n=>n?actions.flatMap(action=>words(n-1).map(suffix=>[action,...suffix])):[[]];
  const four=words(4),three=new Set(four.flatMap(seq=>[seq.slice(0,3).join('/'),seq.slice(1).join('/')]));
  assert.equal(three.size,343);
  assert.equal(four.length,2401);
  const selected=new Set();
  let seed=0x5ae6121b;
  while(selected.size<16){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   selected.add(Math.floor(seed/0x100000000*four.length));
  }
  let year=2026,section='reports';
  for(const trace of [...selected].map(index=>four[index])){
   for(const action of trace){
    if(action==='year'){
     if(section!=='reports'){await app.go('reports');section='reports';}
     year=year===2026?2027:2026;
     await app.page.locator('#period').selectOption(String(year));
     if(year===2026)await app.area.getByRole('heading',{name:'История черновиков'}).waitFor();
     else await app.area.getByText(/В журнале за 2027 год/).first().waitFor({state:'attached'});
    }else if(action==='reload'){
     await app.page.reload();
     await app.area.getByRole('heading',{name:headings[section],exact:true}).waitFor();
    }else{
     await app.go(action);
     section=action;
    }
    const current=await app.state(year);
    assert.equal(current.history.length,year===2026?1:0);
    if(year===2026)assert.equal(current.history[0].version,original.revision.version);
    if(section==='reports'){
     assert.equal(await app.page.locator('#period').inputValue(),String(year));
     assert.equal((await app.draftActions()).length,year===2026?2:0);
    }
   }
  }
  t.diagnostic(JSON.stringify({threeWay:three.size,fourWay:four.length,browserTraces:selected.size}));
 }finally{await browser.close();}
});

test('PP741 appendix 2 selects the exact release and preserves scoped exports',{timeout:60000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const name='ООО Довыпускной учёт';
  const app=await open(browser,name,['nonEaeu']);
  const a=await app.entry('nonEaeu',{date:'2026-12-29',reference:'ДТ первая',quantity:'1200'});
  await app.go('reports');
  const first=await app.prepare('PP741_APP2');
  assert.equal(first.revision.reportId,'PP741_APP2:'+a.id);
  const old=await checkDeliverables(app,first,{name,quantity:'1200'});
  await app.go('accounting');
  const b=await app.entry('nonEaeu',{date:'2026-12-30',reference:'ДТ вторая',quantity:'1400'});
  await app.go('reports');
  const second=await app.prepare('PP741_APP2','2026-12-30 · ДТ вторая');
  assert.equal(second.revision.reportId,'PP741_APP2:'+b.id);
  assert.deepEqual(second.prepared.journalSources.map(row=>row.id),[b.id]);
  assert.equal(second.prepared.draft.releaseDate,b.date);
  await checkDeliverables(app,second,{name,quantity:'1400'});
  const results=await app.page.evaluate(async ids=>{
   const route='/api/report?scenario=training&form=PP741_APP2';
   return Promise.all(ids.map(async query=>(await fetch(route+query,{method:'POST'})).status));
  },['','&release=00000000-0000-4000-8000-000000000000','&release=outside','&year=2027&release='+a.id]);
  assert.deepEqual(results,[422,422,422,422]);
  const fuzz=await app.page.evaluate(async()=>{
   let seed=127;
   const badIds=Array.from({length:64},(_,i)=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return 'unknown-'+seed.toString(36)+'-'+i;
   });
   const endpoint='/api/report?scenario=training&form=PP741_APP2&release=';
   return Promise.all(badIds.map(async id=>(await fetch(endpoint+encodeURIComponent(id),{method:'POST'})).status));
  });
  assert.ok(fuzz.every(status=>status===422));
  assert.equal((await app.state()).history.filter(item=>item.report_id.startsWith('PP741_APP2')).length,2);
  await app.page.reload();
  await app.area.getByRole('heading',{name:'История черновиков'}).waitFor();
  const older=await app.page.evaluate(async href=>await(await fetch(href)).text(),old.HTML.href);
  assert.equal(older,old.HTML.bytes.toString());
 }finally{await browser.close();}
});

test('PP1486 three customs routes persist and export from the real journal',{timeout:90000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const app=await open(browser,'ООО Вывоз',['production'],{selected:['export']});
  for(const [type,form] of [['DT','PP1486_APP1'],['CN23','PP1486_APP2'],['STAT','PP1486_APP3']]){
   await app.go('accounting');
   await app.button('Журнал').click();
   await app.button('Добавить запись').click();
   await app.area.locator('.mx-jrn-add-details > summary').click();
   await app.area.locator('select[name=type]').selectOption('export');
   await app.fill({date:'2026-03-04',quantity:'40',reference:'Вывоз '+type,code:'',name:'Упаковка'});
   await app.area.locator('select[name=customsType]').selectOption(type);
   await app.fill({customs_sourceLineKey:'1',customs_tnved:'3923210000',customs_tnvedName:'Упаковка',customs_netKg:'40'});
   if(type!=='STAT')await app.fill({customs_grossKg:'41'});
   if(type!=='CN23')await app.fill({customs_description:'Пакеты'});
   if(type==='DT')await app.fill({customs_declarationNumber:'DT-test'});
   if(type==='CN23')await app.fill({customs_cn23RegistrationNumber:'CN23-test',customs_postalTrackingNumber:'AB123456789RU'});
   if(type==='STAT')await app.fill({customs_statFormRegistrationNumber:'STAT-test'});
   const pending=app.page.waitForResponse(r=>r.url().includes('/api/operation?')&&r.request().method()==='PUT');
   await app.button(/^Сохранить (?:операцию|запись)$/).click();
   const response=await pending;assert.equal(response.status(),200,await response.text());
   const state=await response.json();
   assert.ok(state.forms.includes(form));
   assert.equal(state.state.operations.find(op=>op.reference==='Вывоз '+type).exportDetails.type,type);
   await app.go('reports');
   const saved=await app.prepare(form);
   assert.equal(saved.prepared.canFileWithAuthority,false);
   assert.equal(saved.prepared.draft.forms[0].table.rows[0].cells.find(c=>c.key==='netKg').value,'40');
   assert.equal(saved.prepared.journalSources[0].exportDetails.type,type);
   for(const format of ['html','xlsx','xls','json']){
    const result=await app.page.evaluate(async ({form,version,format})=>{
     const r=await fetch('/api/report?scenario=training&year=2026&form='+form+'&version='+version+'&format='+format);
     return {status:r.status,size:(await r.arrayBuffer()).byteLength};
    },{form,version:saved.revision.version,format});
    assert.equal(result.status,200,form+' '+format);assert.ok(result.size>0);
   }
  }
  await app.page.reload();
  await app.area.getByRole('heading',{name:'История черновиков'}).waitFor();
  assert.equal((await app.state()).history.filter(x=>x.report_id.startsWith('PP1486_APP')).length,3);
  assert.equal((await app.state()).record.exportKg,'0');
 }finally{await browser.close();}
});

test('PP1991 both declared material routes preserve production linkage and draft exports',{timeout:90000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const app=await open(browser,'ООО Баланс сырья',['production'],{selected:['secondary']});
  const production=await app.entry('production',{quantity:'1000',reference:'Производственная ведомость'});
  for(const procedure of ['ROP','SHARE']){
   await app.go('accounting');
   await app.button('Журнал').click();
   await app.button('Добавить запись').click();
   await app.area.locator('.mx-jrn-add-details > summary').click();
   await app.area.locator('select[name=type]').selectOption('secondary');
   await app.fill({date:'2026-03-04',quantity:'30',reference:'Материалы '+procedure,code:'',name:'Вторичное сырьё'});
   await app.area.locator('select[name=sourceOperationId]').selectOption(production.id);
   await app.area.locator('select[name=materialProcedure]').selectOption(procedure);
   await app.fill({material_sourceLineId:procedure+'-1',material_secondaryName:'Вторсырьё',material_secondaryOkpd2:'38.32.33',material_totalRawMassKg:'100',material_openingStockKg:'10',material_receivedKg:'30',material_otherInKg:'0',material_otherOutKg:'0',material_closingStockKg:'10'});
   if(procedure==='ROP')await app.fill({material_totalUsedSecondaryKg:'30',material_eligibleUsedSecondaryKg:'20'});
   else await app.fill({material_usedEligibleSecondaryKg:'30'});
   const pending=app.page.waitForResponse(r=>r.url().includes('/api/operation?')&&r.request().method()==='PUT');
   await app.button(/^Сохранить (?:операцию|запись)$/).click();
   const response=await pending;assert.equal(response.status(),200,await response.text());
   const state=await response.json(),form='PP1991_'+procedure+'_APP1';
   assert.ok(state.forms.includes(form));
   const operation=state.state.operations.find(op=>op.reference==='Материалы '+procedure);
   assert.equal(operation.sourceOperationId,production.id);
   assert.equal(operation.secondaryDetails.procedure,procedure);
   await app.go('reports');
   const saved=await app.prepare(form);
   assert.equal(saved.prepared.canFileWithAuthority,false);
   assert.equal(saved.prepared.draft.requiresTechnicalConfirmation,true);
   assert.deepEqual(new Set(saved.prepared.sourceIds),new Set([operation.id,production.id]));
   const ratio=saved.prepared.draft.tables[0].rows[0].cells.find(c=>c.key===(procedure==='ROP'?'secondaryShareRatio':'secondaryShare')).value;
   assert.deepEqual(ratio,procedure==='ROP'?{numerator:'1',denominator:'5'}:{numerator:'3',denominator:'10'});
   await checkDeliverables(app,saved,{name:'ООО Баланс сырья'});
  }
  await app.page.reload();
  await app.area.getByRole('heading',{name:'История черновиков'}).waitFor();
  assert.equal((await app.state()).history.filter(x=>x.report_id.startsWith('PP1991_')).length,2);
 }finally{await browser.close();}
});

test('PP1991 technical dossiers support both procedures, multiple sites and scoped original copies',{timeout:120000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const app=await open(browser,'ООО Техническая оценка',['production'],{selected:['secondary']});
  await app.button('Документы').click();
  await app.area.getByLabel('Первичный документ').setInputFiles({name:'Паспорт линии.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n% synthetic technical passport\n%%EOF')});
  await app.button('Сохранить документы').click();
  await app.page.getByText('Сохранено документов: 1.',{exact:true}).waitFor();
  const original=(await app.state()).documents.find(d=>d.name==='Паспорт линии.pdf');
  await app.button('Журнал').click();
  const production=await app.entry('production',{quantity:'1000',reference:'Ведомость технической оценки',original:original.id});
  for(const procedure of ['ROP','SHARE']){
   await app.button('Добавить запись').click();
   await app.area.locator('.mx-jrn-add-details > summary').click();
   await app.area.locator('select[name=type]').selectOption('secondary');
   await app.fill({date:'2026-03-04',quantity:'30',name:'Вторичное сырьё',reference:'Баланс технической оценки '+procedure,code:''});
   await app.area.locator('select[name=sourceOperationId]').selectOption(production.id);
   await app.area.locator('select[name=materialProcedure]').selectOption(procedure);
   await app.fill({material_sourceLineId:procedure+'-1',material_secondaryName:'Вторсырьё',material_secondaryOkpd2:'38.32.33',material_totalRawMassKg:'100',material_openingStockKg:'10',material_receivedKg:'30',material_otherInKg:'0',material_otherOutKg:'0',material_closingStockKg:'10'});
   if(procedure==='ROP')await app.fill({material_totalUsedSecondaryKg:'30',material_eligibleUsedSecondaryKg:'20'});
   else await app.fill({material_usedEligibleSecondaryKg:'30'});
   const pending=app.page.waitForResponse(r=>r.url().includes('/api/operation?')&&r.request().method()==='PUT');
   await app.button(/^Сохранить (?:операцию|запись)$/).click();
   const response=await pending;assert.equal(response.status(),200,await response.text());
   await app.page.getByText('Операция сохранена.',{exact:true}).waitFor();
  }
  await app.go('reports');
  for(const procedure of ['ROP','SHARE']){
   const reportTitle=procedure==='ROP'?'Подтверждение использования вторсырья для РОП':'Подтверждение доли вторичного сырья';
   const card=app.area.locator('details.mx-report').filter({has:app.page.locator('summary').getByText(reportTitle,{exact:true})});
   if(await card.getAttribute('open')===null)await card.locator(':scope > summary').click();
   const dossier=card.locator('form').filter({has:app.page.locator('select[name=technicalProcedure]')});
   assert.equal(await dossier.count(),1);
   assert.equal(await dossier.locator('select[name=technicalProcedure]').inputValue(),procedure);
   await dossier.locator('input[name=technicalDate]').fill('2026-12-01');
   await dossier.locator('select[name=technicalMode]').selectOption(procedure==='ROP'?'onsite':'remote');
   if(procedure==='SHARE')await dossier.getByLabel('Техническая возможность дистанционной оценки').check();
   await dossier.getByRole('button',{name:'Добавить площадку',exact:true}).click();
   const sites=dossier.getByRole('group',{name:'Производственная площадка',exact:true});
   assert.equal(await sites.count(),2);
   for(let i=0;i<2;i++){
    const site=sites.nth(i);
    for(const [label,value] of Object.entries({'Адрес площадки':'Площадка '+i,'ОКТМО':'12345678','Наименование оборудования':'Линия '+i,'Технологическая операция':'Изготовление','Производственная мощность':'100','Единица мощности':'кг/ч','Дата ввода в эксплуатацию':'01.01.2026','Наименование вторсырья':'Вторсырьё','ОКПД 2 вторсырья':'38.32.33','Наименование продукции':'Одеяла','ОКПД 2 продукции':'13.92.11.110'}))await site.getByLabel(label,{exact:true}).fill(value);
   }
   await dossier.locator(':scope > button').filter({hasText:/^Добавить приложение$/}).click();
   await dossier.locator('select[name=technicalAttachmentDocument]').selectOption(original.id+':'+original.version);
   const form='PP1991_'+procedure+'_TECHNICAL';
   const pending=app.page.waitForResponse(r=>r.url().includes('form='+form)&&r.request().method()==='POST');
   await dossier.getByRole('button',{name:'Сохранить техническую заявку',exact:true}).click();
   const response=await pending;assert.equal(response.status(),201,await response.text());
   const saved=await response.json();
   assert.equal(saved.prepared.draft.fields.sites.length,2);
   assert.equal(saved.prepared.draft.fields.assessmentMode,procedure==='ROP'?'onsite':'remote');
   assert.equal(saved.prepared.draft.attachments[0].sha256,original.sha256);
   assert.equal(saved.prepared.draft.fields.missingAttachments.length,6);
   assert.equal(saved.prepared.draft.fields.registryExemption,null);
   assert.equal(saved.prepared.canFileWithAuthority,false);
   await app.page.getByText(/Сохранена версия 1\. Можно продолжить редактирование;.*Недостающих приложений: 6;/).waitFor();
   await app.area.locator('[data-saved-report="'+form+'"][data-version="1"]').waitFor();
   await checkDeliverables(app,saved,{name:'ООО Техническая оценка'});
   const invalid=await app.page.evaluate(async ({form,original})=>{
    const url='/api/report?scenario=training&year=2026&form='+form;
    const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sites:[],attachments:[{documentId:original,version:1,kind:'equipmentTechnicalDocuments'}]})});
    return r.status;
   },{form,original:'00000000-0000-4000-8000-000000000000'});
   assert.equal(invalid,404);
   // A saved technical dossier must be selectable immediately, without reloading the cabinet.
   const statement=card.locator('article').filter({has:app.page.getByRole('button',{name:'Сохранить заявление о производстве',exact:true})});
   const technical=statement.getByLabel('Сохранённая версия технической заявки');
   await technical.selectOption('1');
   await statement.getByRole('button',{name:'Добавить приложение',exact:true}).click();
   await statement.locator('select[name=productionOriginal]').selectOption(original.id+':'+original.version);
   const productionForm='PP1991_'+procedure+'_PRODUCTION';
   const productionPending=app.page.waitForResponse(r=>r.url().includes('form='+productionForm)&&r.request().method()==='POST');
   await statement.getByRole('button',{name:'Сохранить заявление о производстве',exact:true}).click();
   const productionResponse=await productionPending;
   assert.equal(productionResponse.status(),201,await productionResponse.text());
   const declaration=await productionResponse.json();
   assert.equal(declaration.prepared.draft.technicalDossier.version,1);
   assert.equal(declaration.prepared.draft.technicalDossier.digest,saved.revision.digest);
   assert.equal(declaration.prepared.draft.attachments[0].sha256,original.sha256);
   assert.equal(declaration.prepared.journalSources.find(row=>row.id===production.id).original.sha256,original.sha256);
   assert.equal(declaration.prepared.canFileWithAuthority,false);
   await statement.getByText(/Сохранена версия 1\. Ведомственное подтверждение/).waitFor();
   assert.equal(declaration.prepared.journalSources.find(row=>row.id===production.id).quantity,'1000');
   assert.ok(draftCell(declaration.prepared,'totalRawMassKg').includes('100'));
   const historyRow=version=>app.area.locator('[data-saved-report="'+productionForm+'"][data-version="'+version+'"]');
   await historyRow(1).waitFor();
   const firstHref=await historyRow(1).getByRole('link',{name:'XLSX',exact:true}).getAttribute('href');
   const getBytes=href=>app.page.evaluate(async href=>Array.from(new Uint8Array(await(await fetch(href)).arrayBuffer())),href);
   const firstBytes=await getBytes(firstHref);
   assert.equal(Buffer.from(firstBytes).readUInt32LE(0),0x04034b50);
   await checkDeliverables(app,declaration,{name:'ООО Техническая оценка',quantity:'100'});
   if(procedure==='ROP'){
    await statement.locator('input[name=productionDate]').fill('2026-12-02');
    const changed=app.page.waitForResponse(r=>r.url().includes('form='+productionForm)&&r.request().method()==='POST');
    await statement.getByRole('button',{name:'Сохранить заявление о производстве',exact:true}).click();
    const response=await changed;assert.equal(response.status(),201,await response.text());
    const second=await response.json();
    assert.equal(second.revision.version,2);
    assert.equal(second.revision.previousDigest,declaration.revision.digest);
    assert.equal(second.prepared.draft.applicationDate,'2026-12-02');
    await historyRow(2).waitFor();
    assert.equal(await historyRow(1).count(),1);
    assert.deepEqual(await getBytes(firstHref),firstBytes);
    await statement.getByLabel('Сохранённые заявления о производстве').selectOption('1');
   }
   await statement.getByRole('button',{name:'Открыть сохранённое заявление',exact:true}).click();
   await statement.getByText(/Открыта версия 1/).waitFor();
   assert.equal(await technical.inputValue(),'1');
   assert.equal(await statement.locator('select[name=productionOriginal]').inputValue(),original.id+':'+original.version);
  }
  await app.page.reload();
  await app.area.getByRole('heading',{name:'История черновиков'}).waitFor();
  const history=(await app.state()).history;
  assert.equal(history.filter(x=>x.report_id.endsWith('_TECHNICAL')).length,2);
  assert.equal(history.filter(x=>x.report_id.endsWith('_PRODUCTION')).length,3);
  assert.equal(await app.area.locator('[data-saved-report^="PP1991_"]').count(),5);
 }finally{await browser.close();}
});

test('trusted journal binding invalidates changed PP1486 and PP1991 details without invalidating unchanged legacy rows',()=>{
 const row={id:'a',type:'secondary',date:'2026-03-04',code:'',name:'Сырье',reference:'Документ',quantity:'30',reportYear:2026,sourceOperationId:'p'};
 const before=workingJournalBinding(row);
 const changed={...row,secondaryDetails:{procedure:'ROP',eligibleUsedSecondaryKg:'20',totalRawMassKg:'100'}};
 assert.notEqual(workingJournalBinding(changed),before);
 for(const key of Object.keys(changed.secondaryDetails)){
  const edited={...changed,secondaryDetails:{...changed.secondaryDetails,[key]:'changed'}};
  assert.notEqual(workingJournalBinding(edited),workingJournalBinding(changed),key);
 }
 const exported={...row,type:'export',exportDetails:{type:'DT',declarationNumber:'DT1',netKg:'30',transferDocumentRefs:['doc:1']}};
 for(const [key,value] of [['declarationNumber','DT2'],['netKg','29'],['transferDocumentRefs',['doc:2']]]){
  assert.notEqual(workingJournalBinding({...exported,exportDetails:{...exported.exportDetails,[key]:value}}),workingJournalBinding(exported),key);
 }
 assert.equal(workingJournalBinding({...row}),before);
});

test('Responsive cabinet and calculation-to-reporting handoff',{timeout:90000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const app=await open(browser,'ООО Испытание адаптивности и отчётности',roles,{selected:flags});
  const {page,area,go,button,state}=app;
  const goods=await app.entry('production',{quantity:'1000',reference:'Накладная № 123456789012345678901234567890'});
  const packaging=await app.entry('packaging',{quantity:'500'});
  const imported=await app.entry('nonEaeu',{quantity:'1200'});
  const calculated=await state();
  const c=calculated.calculation;
  assert.ok(BigInt(c.feeKopecks)>0n);
  let checks=0;
  const audit=async label=>{
   for(const width of [320,390,777,1366]){
    await page.setViewportSize({width,height:900});
    const result=await page.evaluate(()=>{
     const root=document.querySelector('#mirlex-cabinet2'),workspace=document.querySelector('#workspace');
     const bounds=workspace.getBoundingClientRect();
     const overflow=[...workspace.querySelectorAll('*')].filter(e=>{
      if(!e.getClientRects().length||e.closest('.mx-scroll,dialog,[hidden],.mx-calendar-compact-panel'))return false;
      if(!e.checkVisibility({contentVisibilityAuto:true,visibilityProperty:true}))return false;
      const r=e.getBoundingClientRect();return r.width>0&&(r.right>bounds.right+2||r.left<bounds.left-2);
     }).slice(0,8).map(e=>[e.tagName,e.className,e.textContent?.trim().slice(0,35)]);
     return {root:root.scrollWidth-root.clientWidth,workspace:workspace.scrollWidth-workspace.clientWidth,overflow};
    });
    assert.ok(result.root<=2&&result.workspace<=2&&!result.overflow.length,label+' '+width+' '+JSON.stringify(result));
    checks++;
   }
  };
  await go('organization');await audit('organization');
  await go('overview');await audit('overview');
  await go('accounting');
  for(const name of ['Номенклатура','Документы','Поставки','Экспорт','Вторсырьё','Утилизация','Платежи','Журнал']){
   await button(name,area.getByRole('navigation',{name:'Подразделы учёта'})).click();await audit(name);
  }
  // An old agency filter must never hide the report reached from calculation.
  await go('reports');await button('Минпромторг').click();
  await go('calculation');
  await audit('calculation');
  await button('Экосбор').click();await audit('fee');
  await button('Перейти к отчётности').click();
  assert.equal(await button('Все').getAttribute('aria-pressed'),'true');
  assert.equal(await button('Все').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(60, 179, 113)');
  for(const id of ['PP1990_APP1','PP1990_APP3'])await area.locator('[data-report-form='+id+']').waitFor();
  await audit('reports from calculation');
  for(const width of [390,777,1366]){
   await page.setViewportSize({width,height:900});
   if(process.env.MIRLEX_SCREENSHOTS){
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:process.env.MIRLEX_SCREENSHOTS+'/reporting-'+width+'.png'});
   }
  }
  const action=area.locator('[data-report-form="PP1990_APP1"] button');
  await action.hover();
  assert.equal(await action.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(60, 179, 113)');
  const prepared=await app.prepare('PP1990_APP1');
  assert.deepEqual(prepared.prepared.journalSources.map(row=>row.id).sort(),[goods.id,packaging.id].sort());
  assert.deepEqual(draftCell(prepared.prepared,'feeMassKg').sort(),['300','375']);
  const actualFee=prepared.prepared.draft.tables.flatMap(table=>table.rows).flatMap(row=>row.cells)
   .filter(cell=>cell.key==='feeRub').reduce((sum,cell)=>sum+Math.round(Number(cell.value)*100),0);
  assert.equal(BigInt(actualFee),c.settlementForms.filter(form=>form.id.startsWith('APP1_')).reduce((sum,form)=>sum+BigInt(form.payableKopecks),0n));
  const experiment=await app.prepare('PP1990_APP3');
  assert.deepEqual(experiment.prepared.journalSources.map(row=>row.id),[imported.id]);
  const experimentFee=draftCell(experiment.prepared,'feeRub').reduce((sum,value)=>sum+Math.round(Number(value)*100),0);
  assert.equal(BigInt(experimentFee),c.settlementForms.filter(form=>form.id.startsWith('APP3_')).reduce((sum,form)=>sum+BigInt(form.payableKopecks),0n));
  const annual=await app.prepare('PP741_APP1');
  assert.deepEqual(draftCell(annual.prepared,'grossKg').sort(),['1000','500']);
  assert.equal((await state()).history.length,3);
  assert.equal((await state()).calculation.feeKopecks,c.feeKopecks);
  await audit('report history');
  await button('Вернуться к расчёту').click();await area.getByRole('heading',{name:'РОП-Расчёт'}).waitFor();
  assert.equal(await button('Экосбор').getAttribute('aria-pressed'),'true');
  await button('Перейти к отчётности').click();
  // Check a narrow expanded report with a real compact calendar.
  const secondary=area.locator('.mx-report').filter({hasText:'Подтверждение использования вторсырья для РОП'});
  await secondary.locator(':scope > summary').click();
  await audit('expanded secondary report');
  await page.setViewportSize({width:320,height:680});
  const calendar=secondary.locator('.mx-accounting-calendar-popup > summary').first();
  await calendar.click();
  const popup=secondary.locator('.mx-accounting-calendar-popup[open] .mx-calendar-compact-panel');
  await popup.waitFor();
  const rect=await popup.boundingBox();
  assert.ok(rect.x>=0&&rect.y>=0&&rect.x+rect.width<=320&&rect.y+rect.height<=680,JSON.stringify(rect));
  await page.keyboard.press('Escape');
  await popup.waitFor({state:'hidden'});
  await page.locator('#period').selectOption('2027');
  await area.getByText(/В журнале за 2027 год/).first().waitFor({state:'attached'});
  assert.equal(await area.locator('[data-saved-report]').count(),0);
  assert.equal(await area.locator('[data-report-form="PP1990_APP1"][data-report-available=true]').count(),0);
  t.diagnostic(JSON.stringify({responsiveChecks:checks,standardFeeKopecks:actualFee,experimentFeeKopecks:experimentFee,matchingDrafts:3}));
 }finally{await browser.close();}
});
