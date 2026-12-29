import {checkSupply} from './check-supply.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {workingJournalBinding} from '../server/pp1990-working-documents.mjs';
import {formatJournalRubles,paymentKopecksFromJournal} from '../core/pp1990-payment-balance.mjs';
import {draftXlsx,storedZip} from '../core/draft-xlsx.mjs';

const require=createRequire(import.meta.url);
const {Pool}=require(process.env.MIRLEX_PG_PACKAGE||'pg');
const {chromium}=await import(process.env.MIRLEX_PLAYWRIGHT_PACKAGE||'playwright');
const base=process.env.MIRLEX_STAGING_TEST_URL||'http://127.0.0.1:3075';
const all=['Номенклатура','Документы','Поставки','Экспорт','Вторсырьё','Утилизация','Платежи','Журнал'];
const profiles={mixed:[['production','packaging','eaeu','nonEaeu'],['export','secondary','recycling'],all],
 importer:[['nonEaeu'],[],['Номенклатура','Документы','Поставки','Платежи','Журнал']],
 packaging:[['packaging'],['recycling'],['Номенклатура','Документы','Поставки','Утилизация','Платежи','Журнал']]};
const blanket='Одеяла (кроме электрических одеял)';

async function open(browser,name,profile,scenario='training'){
 const page=await browser.newPage({acceptDownloads:true});
 const area=page.locator('#workspace');
 await page.goto(base);
 await page.locator('#scenario').selectOption(scenario);
 const requisites={name,inn:'0199999992',kpp:'987654321',ogrn:'1260199999993',address:'Адрес испытания',
  preparerName:'Эколог',legalForm:'ООО',registrationDocument:'Лист записи',okved:'13.92',
  okato:'12345678',oktmo:'12345678',phone:'+70000000000',preparerPosition:'Эколог'};
 for(const [key,value] of Object.entries(requisites))await area.locator('input[name="'+key+'"]').fill(value);
 for(const value of [...profile[0],...profile[1]])await area.locator('input[value="'+value+'"]').check();
 await area.getByRole('button',{name:'Сохранить и перейти к учёту'}).click();
 const nav=area.getByRole('navigation',{name:'Подразделы учёта'});
 await nav.waitFor();
 const state=()=>page.evaluate(async scenario=>await (await fetch('/api/state?scenario='+scenario+'&year=2026')).json(),scenario);
 const button=(name,root=area)=>root.getByRole('button',{name,exact:true});
 const tab=async name=>{
  await button(name,nav).click();
  assert.equal(await button(name,nav).getAttribute('aria-pressed'),'true');
 };
 const go=key=>page.locator('[data-section="'+key+'"]').click();
 const cookie=(await page.context().cookies()).find(item=>item.name==='mirlex_demo');
 assert.ok(cookie?.value);
 return {page,area,nav,button,tab,go,state,owner:cookie.value+':'+scenario};
}

function words(alphabet,length){
 if(!length)return [[]];
 return alphabet.flatMap(action=>words(alphabet,length-1).map(suffix=>[action,...suffix]));
}
function sample(traces){
 const selection=new Set();
 let random=0x5afecafe;
 while(selection.size<Math.min(traces.length,12)){
  random=(Math.imul(random,1664525)+1013904223)>>>0;
  selection.add(Math.floor(random/0x100000000*traces.length));
 }
 return [...selection].map(index=>traces[index]);
}

test('Approved accounting tab order and conditional visibility',{timeout:45000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  for(const [name,profile] of Object.entries(profiles)){
   const {page,nav,tab,state}=await open(browser,'ООО Порядок вкладок '+name,profile);
   const before=await state();
   assert.deepEqual(await nav.getByRole('button').allTextContents(),profile[2]);
   await tab('Номенклатура');
   await tab('Журнал');
   await tab('Документы');
   assert.deepEqual(await nav.getByRole('button').allTextContents(),profile[2]);
   assert.deepEqual((await state()).state.operations,before.state.operations);
   await page.close();
  }
 }finally{await browser.close();}
});

test('Accounting tab state model on three distinct PostgreSQL-backed profiles',{timeout:120000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  for(const [name,profile] of Object.entries(profiles)){
   const app=await open(browser,'ООО Модель '+name,profile);
   assert.deepEqual(await app.nav.getByRole('button').allTextContents(),profile[2]);
   const before=await app.state();
   const three=words(profile[2],3),four=words(profile[2],4);
   const covered=new Set(four.flatMap(sequence=>[sequence.slice(0,3).join('/'),sequence.slice(1).join('/')]));
   assert.equal(covered.size,three.length);
   const cases=sample(four);
   for(const trace of cases){
    for(const action of trace)await app.tab(action);
    assert.deepEqual((await app.state()).state.operations,before.state.operations);
   }
   const browserThree=new Set(cases.flatMap(sequence=>[sequence.slice(0,3).join('/'),sequence.slice(1).join('/')])).size;
   if(name!=='mixed'){
    await app.tab('Поставки');
    await app.button('＋ Добавить операцию').click();
    const type=profile[0][0];
    const fields=name==='packaging'?{name:'Поддоны деревянные',code:'16.24.11.110'}:{name:blanket,code:'6301209000'};
    await app.area.locator('select[name=type]').selectOption(type);
    const reference='Первый документ '+name;
    for(const [key,value] of Object.entries({...fields,quantity:'100',date:'2026-03-01',reference}))
     await app.area.locator('input[name="'+key+'"]').fill(value);
    await app.button(/^Сохранить (?:операцию|запись)$/).click();
    await checkSupply(app.area,type,'2026-03-01',reference);
    assert.equal((await app.state()).state.operations[0].type,type);
   }
   t.diagnostic(JSON.stringify({profile:name,orderedThree:three.length,orderedFour:four.length,browserThree,browserTraces:cases.length}));
   await app.page.close();
  }
 }finally{await browser.close();}
});

test('Nomenclature saves catalogue entries independently of ROP match',{timeout:45000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const {page,area,button,tab,state}=await open(browser,'ООО Сохранение справочника',profiles.mixed);
  const before=await state();
  await tab('Номенклатура');
  const examples=[['production','17.23.13.140','Блокнот испытательный'],
   ['production','01.11.11.110','Позиция вне перечня'],['production','63.01','Позиция требует уточнения'],
   ['eaeu','6204','Импортная позиция с неполным кодом']];
  for(const [type,code,name] of examples){
   await button('Добавить позицию').click();
   const form=area.locator('.mx-nom-compact-form');
   assert.equal(await form.locator('.mx-nom-form-grid > label').count(),4);
   await form.locator('[name=type]').selectOption(type);
   for(const [key,value] of Object.entries({name,code,unitMassKg:'0,125'}))await form.locator('[name='+key+']').fill(value);
   if(code==='17.23.13.140'||code==='63.01'||code==='6204')await form.getByText('Требуется уточнение',{exact:true}).waitFor();
   const response=page.waitForResponse(res=>res.url().includes('/api/nomenclature?')&&res.request().method()==='PUT');
   await button('Сохранить позицию').click();
   const saved=await response;
   assert.equal(saved.status(),201,`${code}: ${await saved.text()}`);
   await area.locator('.mx-nomenclature-card').filter({hasText:name}).waitFor();
  }
  await page.reload();
  await tab('Номенклатура');
  for(const [type,code,name] of examples){
   await area.locator('.mx-nomenclature-card').filter({hasText:name}).waitFor();
   const item=(await state()).nomenclature.find(row=>row.name===name);
   assert.equal(item.type,type);
   assert.equal(item.code,code);
   assert.equal(Number(item.unitMassKg),0.125);
  }
  const rejected=await page.evaluate(async({organizationId})=>{
   const save=async data=>(await fetch('/api/nomenclature?scenario=training&year=2026',{method:'PUT',
    headers:{'Content-Type':'application/json','X-Mirlex-Organization':organizationId},body:JSON.stringify(data)})).status;
   return [await save({type:'production',name:'Неверный код',code:'13',version:0}),
    await save({type:'production',name:'Блокнот испытательный',code:'17.23.13.140',version:0})];
  },{organizationId:(await state()).profile.id});
  assert.deepEqual(rejected,[422,409]);
  const after=await state();
  assert.deepEqual(after.state.operations,before.state.operations);
  assert.equal(after.nomenclature.length,before.nomenclature.length+examples.length);
  await page.close();
 }finally{await browser.close();}
});

test('ROP classification agrees for manual and Excel nomenclature',{timeout:45000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const {page,area,tab,button,state}=await open(browser,'ООО Единая классификация',profiles.mixed);
  const organizationId=(await state()).profile.id;
  const rows=[['Одежда','6204','eaeu'],['Одеяла','63.01','eaeu'],['Ноутбук','8471 30 000 0','eaeu'],
   ['Неопознанная позиция','99.99.99.999','production'],['Упаковка','PP / 05','eaeu'],
   ['Ноутбук','8471300000','eaeu']];
  const file=draftXlsx([{name:'Номенклатура',rows:[['Наименование','Код','Тип'],...rows]}]).toString('base64');
  const compare=await page.evaluate(async({rows,file,organizationId})=>{
   const call=async(path,data,method='POST')=>{
    const response=await fetch('/api/'+path+'?scenario=training&year=2026',{method,
     headers:{'Content-Type':'application/json','X-Mirlex-Organization':organizationId},body:JSON.stringify(data)});
    return {status:response.status,body:await response.json()};
   };
   const preview=await call('nomenclature-import',{name:'classification.xlsx',file});
   const manual=await Promise.all(rows.slice(0,-1).map(([name,code,type])=>call('rop-classification',{name,code,type})));
   const saved=await call('nomenclature',{name:'Ноутбук',code:'8471 30 000 0',type:'eaeu',version:0},'PUT');
   const duplicate=await call('nomenclature',{name:'Ноутбук',code:'8471300000',type:'eaeu',version:0},'PUT');
   return {preview,manual,saved,duplicate};
  },{rows,file,organizationId});
  assert.equal(compare.preview.status,200);
  const parsed=compare.preview.body.rows;
  for(const [index,result] of compare.manual.entries()){
   assert.equal(result.status,200);
   assert.equal(parsed[index].reason,undefined);
   assert.deepEqual(parsed[index].classification,result.body.classification);
  }
  assert.equal(parsed[5].reason,'DUPLICATE_NOMENCLATURE');
  assert.equal(compare.saved.status,201);
  assert.equal(compare.saved.body.item.code,'8471300000');
  assert.equal(compare.duplicate.status,409);
  await page.reload();await tab('Номенклатура');await button('Добавить позицию').click();
  const form=area.locator('.mx-nom-compact-form');
  await form.locator('[name=type]').selectOption('eaeu');
  await form.locator('[name=name]').fill('Одеяла');
  await form.locator('[name=code]').fill('6301');
  await form.getByText('Требуется уточнение',{exact:true}).waitFor();
  await button('Сохранить позицию').click();
  await area.locator('.mx-nomenclature-card').filter({hasText:'Одеяла'}).waitFor();
  assert.equal((await state()).state.operations.length,0);
  await page.close();
 }finally{await browser.close();}
});

test('Shared catalogue and originals feed specialist operations and one journal without duplicates',{timeout:90000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const {page,area,button,tab,state}=await open(browser,'ООО Единый учёт',profiles.mixed);
  await tab('Номенклатура');await button('Добавить позицию').click();
  const catalogue=area.locator('.mx-nom-compact-form');
  await catalogue.locator('[name=type]').selectOption('production');
  for(const [key,value] of Object.entries({name:blanket,code:'13.92.11.110',unitMassKg:'0,125'}))await catalogue.locator('[name='+key+']').fill(value);
  await button('Сохранить позицию').click();await page.getByText('Позиция сохранена.').waitFor();
  const position=(await state()).nomenclature[0];
  await tab('Документы');await button('Загрузка').click();
  await area.getByLabel('Первичный документ').setInputFiles({name:'Накладная.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n% shared source\n%%EOF')});
  const row=area.locator('.mx-doc-upload-row');
  await row.locator('details > summary').filter({hasText:'Реквизиты документа'}).click();
  await row.locator('select[name=kind]').selectOption('delivery');
  await row.locator('input[name=number]').fill('УПД-42');
  await row.locator('input[name=date]').fill('2026-03-01');
  await button('Сохранить документы').click();await page.getByText('Сохранено документов: 1.',{exact:true}).waitFor();
  const original=(await state()).documentRegistry[0];
  assert.equal((await state()).state.operations.length,0);
  const input=key=>area.locator('input[name='+key+']');
  async function save(expected){
   const pending=page.waitForResponse(r=>r.url().includes('/api/operation?')&&r.request().method()==='PUT');
   await button(/^Сохранить (?:операцию|запись)$/).click();
   const response=await pending;assert.equal(response.status(),expected,await response.text());
   return response.json();
  }
  await tab('Поставки');await area.getByRole('button',{name:/^＋ Добавить(?: операцию)?$/}).click();
  await area.getByLabel('Сохранённая позиция').selectOption(position.id);
  assert.equal(await input('name').inputValue(),position.name);assert.equal(await input('code').inputValue(),position.code);
  assert.equal(await input('quantity').inputValue(),'');assert.equal(await input('date').inputValue(),'');
  await area.locator('select[name=documentId]').selectOption(original.id);
  assert.equal(await input('reference').inputValue(),'УПД-42');
  await input('date').fill('2026-03-02');await input('quantity').fill('1000');
  await save(200);await page.getByText('Операция сохранена.').waitFor();
  const supply=(await state()).state.operations[0];
  assert.equal(supply.documentId,original.id);assert.equal(supply.primaryDocumentType,'delivery');assert.equal(supply.primaryDocumentDate,'2026-03-01');
  assert.equal(supply.date,'2026-03-02');assert.equal(supply.quantity,'1000');
  await tab('Журнал');await button('Добавить запись').click();
  await area.getByLabel('Сохранённая позиция').selectOption(position.id);
  await input('date').fill('2026-03-02');await input('quantity').fill('1000');
  await area.locator('.mx-jrn-add-details > summary').click();await area.locator('select[name=documentId]').selectOption(original.id);
  assert.equal(await input('reference').inputValue(),'УПД-42');
  const rejected=await save(422);assert.equal(rejected.reason,'DUPLICATE_OPERATION_LINE');
  assert.deepEqual(rejected.existingIds,[supply.id]);assert.equal((await state()).state.operations.length,1);
  await button('Открыть существующую операцию').click();await area.getByRole('heading',{name:'Операции из выбранного источника'}).waitFor();
  await tab('Журнал');await button('Добавить запись').click();
  await area.getByLabel('Сохранённая позиция').selectOption(position.id);
  await input('date').fill('2026-03-04');await input('quantity').fill('200');
  await area.locator('.mx-jrn-add-details > summary').click();await input('reference').fill('Выпуск-43');
  await save(200);await page.getByText('Операция сохранена.').waitFor();
  await tab('Поставки');await checkSupply(area,'production','2026-03-04','Выпуск-43');
  assert.equal((await state()).state.operations.length,2);
  await tab('Экспорт');await button('Ручной ввод').click();
  await area.getByLabel('Исходная операция').selectOption(supply.id);
  assert.equal(await input('name').inputValue(),position.name);assert.equal(await input('code').inputValue(),position.code);
  assert.equal(await input('quantity').inputValue(),'');assert.equal(await input('date').inputValue(),'');assert.equal(await input('reference').inputValue(),'');
  assert.equal(await area.locator('select[name=documentId]').inputValue(),'');
  await area.getByLabel('Исходная операция').selectOption('');
  assert.equal(await input('name').inputValue(),'');assert.equal(await input('code').inputValue(),'');
  await area.getByLabel('Исходная операция').selectOption(supply.id);
  await input('reference').fill('Вывоз-42');await area.locator('select[name=documentId]').selectOption(original.id);
  assert.equal(await input('reference').inputValue(),'Вывоз-42');
  await input('date').fill('2026-03-03');await input('quantity').fill('100');await input('destinationCountry').fill('Казахстан');
  await save(200);await page.getByText('Операция сохранена.').waitFor();
  await page.reload();await tab('Журнал');
  const result=await state();assert.equal(result.nomenclature.length,1);assert.equal(result.documentRegistry.length,1);
  assert.equal(result.state.operations.length,3);assert.deepEqual(result.state.operations.find(op=>op.id===supply.id),supply);
  const exported=result.state.operations.find(op=>op.type==='export');
  assert.equal(exported.sourceOperationId,supply.id);assert.equal(exported.documentId,original.id);assert.equal(exported.primaryDocumentDate,'2026-03-01');
  assert.equal(exported.reference,'Вывоз-42');assert.equal(exported.quantity,'100');
  await page.close();
 }finally{await browser.close();}
});

test('Organization through all eight accounting tabs, persisted operations and report download',{timeout:120000},async()=>{
 const pool=new Pool({connectionString:process.env.MIRLEX_STAGING_DATABASE_URL,
  ...(process.env.MIRLEX_STAGING_SCHEMA==='cabinet2_staging'?{options:'-c search_path=cabinet2_staging'}:{})});
 assert.equal((await pool.query('select current_database() as name')).rows[0].name,'mirlex_cabinet2_test');
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const {page,area,button,tab,go,state,owner}=await open(browser,'ООО Связанный учёт',profiles.mixed);
  await tab('Номенклатура');
  await button('Добавить позицию').click();
  const positionEditor=area.locator('.mx-nom-editor');
  const search=positionEditor.getByLabel('ОКПД 2, ТН ВЭД, маркировка или название по ПП № 2414');
  await search.fill('13.92.11.110');
  await positionEditor.getByRole('button',{name:'Найти в справочнике',exact:true}).click();
  await positionEditor.getByRole('checkbox',{name:/^Выбрать 13\.92\.11\.110 ·/}).first().check();
  const editorForm=area.locator('form').filter({has:page.getByRole('button',{name:'Сохранить позицию',exact:true})});
  await editorForm.getByText('Подпадает под РОП',{exact:true}).waitFor();
  await editorForm.locator('[name=code]').fill('13');
  await editorForm.getByText('Требуется уточнение',{exact:true}).waitFor();
  await editorForm.locator('[name=code]').fill('13.92.11.110');
  await editorForm.getByText('Подпадает под РОП',{exact:true}).waitFor();
  assert.equal((await state()).nomenclature.length,0);
  const packagingEditor=positionEditor.locator('.mx-nom-packaging');
  await packagingEditor.locator('summary').click();
  for(const [index,mass] of [[0,'0,125'],[1,'']]){
   await packagingEditor.getByRole('button',{name:'Добавить упаковку',exact:true}).click();
   await packagingEditor.getByLabel('Материал и группа по ПП № 2414').selectOption(String(index));
   await packagingEditor.getByLabel('Обозначение по перечню').selectOption({index:1});
   await packagingEditor.getByLabel('Масса упаковки на единицу продукции, кг').fill(mass);
   await packagingEditor.getByRole('button',{name:'Сохранить упаковку',exact:true}).click();
  }
  assert.equal((await state()).nomenclature.length,0);
  assert.equal(await packagingEditor.getByText(/^Группа N /).count(),2);
  if(process.env.MIRLEX_SCREENSHOTS){
   const initialViewport=page.viewportSize();
   await mkdir(process.env.MIRLEX_SCREENSHOTS,{recursive:true});
   for(const width of [390,1366]){
    await page.setViewportSize({width,height:900});
    await page.screenshot({path:join(process.env.MIRLEX_SCREENSHOTS,'nomenclature-classification-'+width+'.png'),fullPage:true});
   }
   await page.setViewportSize(initialViewport);
  }


  await button('Сохранить позицию').click();
  await page.getByText('Позиция сохранена.').waitFor();
  const savedPackaging=(await state()).nomenclature[0].details.packaging;
  assert.equal(savedPackaging.length,2);
  assert.equal(savedPackaging[0].unitMassKg,'0.125');
  assert.equal(savedPackaging[1].unitMassKg,null);
  assert.equal((await state()).state.operations.length,0);
  await button('Изменить позицию').click();
  await area.locator('input[name=code]').fill('13.92.11.120');
  await button('Сохранить позицию').click();
  await editorForm.waitFor({state:'detached'});
  const positionSearch=area.getByPlaceholder('Поиск по наименованию, артикулу или коду',{exact:true});
  await positionSearch.fill('ОДЕЯЛА   (кроме');
  await area.locator('.mx-nomenclature-card summary').getByText(blanket,{exact:true}).waitFor();
  await positionSearch.clear();
  await area.locator('.mx-nomenclature-card summary').getByText(blanket,{exact:true}).click();
  await area.getByText(/Код: 13\.92\.11\.120/).waitFor();
  assert.equal((await state()).nomenclature[0].version,2);
  assert.deepEqual((await state()).nomenclature[0].details.packaging,savedPackaging);
  await button('Изменить позицию').click();
  await area.locator('input[name=code]').fill('13.92.11.110');
  await button('Сохранить позицию').click();
  await editorForm.waitFor({state:'detached'});
  await area.locator('.mx-nomenclature-card summary').getByText(blanket,{exact:true}).click();
  await area.getByText(/Код: 13\.92\.11\.110/).waitFor();
  await button('Добавить позицию').click();
  await area.locator('input[name=name]').fill(blanket);
  await area.locator('input[name=code]').fill('13.92.11.110');
  await button('Сохранить позицию').click();
  await page.getByText('Такая позиция уже сохранена.').waitFor();
  await area.locator('select[name=type]').selectOption('eaeu');
  for(const code of ['6301100000','PP/5']){
   await search.fill(code);
   await button('Найти в справочнике').first().click();
   await area.getByRole('cell',{name:code,exact:true}).first().waitFor();
  }
  page.once('dialog',dialog=>dialog.accept());
  await button('Отмена').click();
  await button('Импорт Excel').click();
  const importedNames=['Импорт справочника А','Импорт справочника Б'];
  const workbook=draftXlsx([{name:'Справочник',rows:[['Товар','Код товара','Вид'],[importedNames[0],'13.92.11.110','production'],[importedNames[1],'13','production']]}]);
  await area.getByLabel('Книга номенклатуры (.xlsx)').setInputFiles({name:'mapping.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:workbook});
  const mappingPanel=area.locator('.mx-nom-import-mapping');
  await mappingPanel.locator('select[name=name]').selectOption('0');
  await mappingPanel.locator('select[name=code]').selectOption('1');
  await mappingPanel.locator('select[name=type]').selectOption('2');
  await button('Применить сопоставление').click();
  await area.locator('.mx-nom-import-row').first().waitFor();
  if(process.env.MIRLEX_SCREENSHOTS){
   const initialViewport=page.viewportSize();
   for(const width of [390,1366]){
    await page.setViewportSize({width,height:900});
    await page.screenshot({path:join(process.env.MIRLEX_SCREENSHOTS,'nomenclature-import-'+width+'.png'),fullPage:true});
   }
   await page.setViewportSize(initialViewport);
  }
  const second=area.locator('.mx-nom-import-row').filter({hasText:importedNames[1]});
  await second.getByRole('button',{name:'Редактировать строку',exact:true}).click();
  const edit=area.locator('.mx-nom-import-edit');
  await edit.getByLabel('Код',{exact:true}).fill('13.92.11.110');
  await button('Проверить изменения').click();
  await edit.waitFor({state:'detached'});
  await button('Внести выбранные позиции').click();
  await area.getByText('Импортировано позиций: 1.',{exact:true}).waitFor();
  await second.getByRole('checkbox').check();
  await button('Внести выбранные позиции').click();
  await second.waitFor({state:'detached'});
  await area.getByText('Импортировано позиций: 1.',{exact:true}).waitFor();
  assert.equal((await state()).nomenclature.filter(row=>importedNames.includes(row.name)).length,2);
  assert.equal((await state()).state.operations.length,0);

  await tab('Документы');
  const bytes=Buffer.from(await page.evaluate(async()=>Array.from(new Uint8Array(await (await fetch('/api/training-file?scenario=training&file=production.pdf')).arrayBuffer()))));
  const file=(name,mimeType,buffer)=>({name,mimeType,buffer});
  const originals=[
   file('Накладная.pdf','application/pdf',bytes),
   file('Карточка.doc','application/msword',await readFile(new URL('./acceptance/fixtures/organization-card.doc',import.meta.url))),
   file('Карточка.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',storedZip([
    ['[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
    ['word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Карточка</w:t></w:r></w:p></w:body></w:document>']])),
   file('Учёт.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',draftXlsx([{name:'Учёт',rows:[['Позиция']]}])),
   file('Скан.png','image/png',Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf1sAAAAASUVORK5CYII=','base64')),
   file('Скан.jpg','image/jpeg',await readFile(new URL('./acceptance/fixtures/accounting-pixel.jpg',import.meta.url)))
  ];
  await area.getByLabel('Первичный документ').setInputFiles([...originals,file('Ошибка.pdf','application/pdf',Buffer.from('bad'))]);
  await button('Сохранить документы').click();
  await page.getByText(/Сохранено документов: 6.*Ошибка.pdf/).waitFor();
  await button('Удалить Ошибка.pdf').click();
  const docs=(await state()).documents;
  assert.equal(docs.length,6);
  for(const original of originals){
   const item=docs.find(doc=>doc.name===original.name);
   const payload=await page.evaluate(async item=>Array.from(new Uint8Array(await (await fetch(
    '/api/document?scenario=training&year=2026&id='+item.id+'&version='+item.version)).arrayBuffer())),item);
   assert.deepEqual(Buffer.from(payload),original.buffer);
  }
  await area.getByLabel('Первичный документ').setInputFiles(originals[0]);
  await button('Сохранить документы').click();
  await button('Использовать существующий документ').click();
  await page.getByText(/Уже были загружены: 1/).waitFor();
  assert.equal((await state()).documents.length,6);
  const doc=docs.find(item=>item.name==='Накладная.pdf');
  await area.getByRole('button',{name:'Договоры',exact:true}).click();
  await button('Добавить договор').click();
  for(const [key,value] of Object.entries({number:'Д-1',date:'2026-01-01',start:'2026-01-01',end:'2026-12-31',partyName:'Утилизатор',partyInn:'1234567890'}))
   await area.locator('input[name="'+key+'"]').fill(value);
  await area.locator('select[name=documentId]').selectOption(doc.id);
  await button('Сохранить договор').click();
  await page.getByText('Версия договора сохранена.').waitFor();

  async function add(type,code,name,date,reference,quantity,{attach=false,reuse=false,source='',country='',expected=200}={}){
   await area.getByRole('button',{name:/^＋ Добавить(?: платёж| операцию)?$/}).click();
   if(reuse)await area.getByLabel('Сохранённая позиция').selectOption({label:code+' · '+name});
   else{
    await area.locator('select[name=type]').selectOption(type);
    await area.locator('input[name=code]').fill(code);
    await area.locator('input[name=name]').fill(name);
   }
   for(const [key,value] of Object.entries({date,reference,quantity}))await area.locator('input[name="'+key+'"]').fill(value);
   if(country)await area.locator('input[name=destinationCountry]').fill(country);
   if(attach)await area.locator('select[name=documentId]').selectOption(doc.id);
   if(source)await area.getByLabel('Исходная операция').selectOption({label:source});
   const response=page.waitForResponse(r=>r.url().includes('/api/operation?')&&r.request().method()==='PUT');
   await button(/^Сохранить (?:операцию|запись)$/).click();
   const result=await response;
   assert.equal(result.status(),expected,await result.text());
   if(expected===200){
    if(['payment','export'].includes(type))await area.locator('.mx-registry-entry').filter({hasText:reference}).waitFor();
    else if(['production','packaging','eaeu','nonEaeu'].includes(type))await checkSupply(area,type,date,reference);
    else await area.getByText(date+' · '+reference,{exact:true}).waitFor();
   }
   else if(type==='payment'&&(await result.json()).reason==='DUPLICATE_PAYMENT'){
    const existing=button('Открыть существующий платёж');
    await existing.waitFor();
    if(process.env.MIRLEX_SCREENSHOTS){
     const viewport=page.viewportSize();
     for(const width of [390,1366]){
      await page.setViewportSize({width,height:900});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await area.screenshot({path:join(process.env.MIRLEX_SCREENSHOTS,'payment-duplicate-'+width+'.png')});
     }
     await page.setViewportSize(viewport);
    }
    await existing.click();
    await area.getByRole('heading',{name:'Операции из выбранного источника'}).waitFor();
    await area.locator('article').filter({hasText:'Поручение 1'}).getByText('04.04.2026',{exact:true}).waitFor();
    await tab('Платежи');
   }else await button('Отмена').click();
  }

  await tab('Поставки');
  await add('production','13.92.11.110',blanket,'2026-03-01','Выпуск 1','1000',{attach:true,reuse:true});
  await add('production','13.92.11.110',blanket,'2026-03-02','Выпуск 2','200',{attach:true,reuse:true});
  await add('packaging','16.24.11.110','Поддоны деревянные','2026-03-01','Упаковка 1','100');
  await add('eaeu','6301209000',blanket,'2026-03-03','ЕАЭС 1','100');
  await add('nonEaeu','6301209000',blanket,'2026-03-04','ДТ 1','100');
  await tab('Экспорт');
  await button('Ручной ввод').click();
  await area.locator('input[name=destinationCountry]').waitFor();
  assert.equal(await area.getByRole('searchbox').count(),0);
  await button('Отмена').click();
  await add('export','13.92.11.110',blanket,'2026-04-01','Вывоз 1','100',{attach:true,source:'2026-03-01 · Выпуск 1',country:'Казахстан'});
  const exportSearch=area.getByLabel('Поиск по товару, стране или документу');
  await exportSearch.fill('Казахстан');
  await area.locator('.mx-registry-entry summary').getByText('01.04.2026 · Казахстан',{exact:true}).waitFor();
  await exportSearch.fill('Узбекистан');
  await area.getByText('Операций по выбранным условиям нет.',{exact:true}).waitFor();
  await exportSearch.clear();
  await button('Реестр экспорта (1)').waitFor();
  await tab('Вторсырьё');
  await add('secondary','13.92.11.110',blanket,'2026-04-02','Вторсырьё 1','20',{attach:true,source:'2026-03-01 · Выпуск 1'});
  await tab('Утилизация');
  await add('recycling','13.92.11.110',blanket,'2026-04-03','Акт 1','30',{attach:true,source:'2026-03-01 · Выпуск 1'});
  await tab('Платежи');
  await button('Ручной ввод').click();
  await area.getByLabel('Сумма платежа, руб.',{exact:true}).waitFor();
  assert.equal(await area.getByRole('searchbox').count(),0);
  await button('Отмена').click();
  await add('payment','','Платёж','2026-04-04','Поручение 1','10,01');
  await add('payment','','Платёж','2027-04-05','Поручение 2','20');
  await area.locator('article').filter({hasText:'Всего внесено платежей'}).getByText(/30,01\s*₽/).waitFor();
  const paymentSearch=area.getByLabel('Поиск по номеру платёжного поручения');
  await paymentSearch.fill('Поручение   2');
  await area.locator('.mx-registry-entry summary').getByText('Поручение 2',{exact:true}).waitFor();
  assert.equal(await area.locator('.mx-registry-entry summary').getByText('Поручение 1',{exact:true}).count(),0);
  async function checkPaymentExport(){
   const paymentDownload=page.waitForEvent('download');
   await button('Экспорт Excel').click();
   const paymentExport=await paymentDownload;
   assert.equal(paymentExport.suggestedFilename(),'mirlex-payment-2026.xlsx');
   const readExcel=require('read-excel-file/node');
   const paymentRows=await readExcel(await paymentExport.path());
   assert.equal(paymentRows.length,3);
   assert.deepEqual(paymentRows[2].slice(0,6),['payment','2027-04-05','Платёж',null,'20','Поручение 2']);
  }
  await checkPaymentExport();
  await area.getByLabel('Выбрать видимые операции').check();
  await paymentSearch.clear();
  await checkPaymentExport();
  await button('Реестр платежей (2)').waitFor();
  assert.equal((await state()).state.operations.find(op=>op.reference==='Поручение 2').reportYear,2026);
  await area.locator('select[name=payment-status]').selectOption('confirmed');
  await area.getByText('Операций по выбранным условиям нет.',{exact:true}).waitFor();
  await area.locator('select[name=payment-status]').selectOption('unconfirmed');
  await area.locator('.mx-registry-entry summary').getByText('Поручение 1',{exact:true}).waitFor();
  await area.locator('select[name=payment-status]').selectOption('');

  await add('payment','','Другой текст','2026-04-04','  поручение 1  ','40',{expected:422});
  if(process.env.MIRLEX_SCREENSHOTS){
   const initialViewport=page.viewportSize();
   await mkdir(process.env.MIRLEX_SCREENSHOTS,{recursive:true});
   for(const [tabName,fileName] of [['Платежи','payment-registry'],['Экспорт','export-registry']]){
    await tab(tabName);
    for(const width of [390,1366]){
     await page.setViewportSize({width,height:900});
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
     await page.screenshot({path:join(process.env.MIRLEX_SCREENSHOTS,fileName+'-'+width+'.png'),fullPage:true});
    }
   }
   await page.setViewportSize(initialViewport);
  }
  const before=await state();
  assert.equal(before.state.operations.length,10);
  assert.equal(before.record.exportKg,'0');
  assert.equal(before.calculation.recycledKg,'0');
  assert.equal(before.calculation.paymentBalance.remainingKopecks,before.calculation.feeKopecks);
  await tab('Документы');
  await button('Загрузка').click();
  const replacement=file('Накладная уточнённая.pdf','application/pdf',Buffer.concat([bytes,Buffer.from('\n% уточнение')]));
  await area.getByLabel('Первичный документ').setInputFiles(replacement);
  const replacementSaved=page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname==='/api/document');
  await button('Сохранить документы').click();
  const replacementResponse=await replacementSaved;assert.ok(replacementResponse.ok(),await replacementResponse.text());
  await page.getByText('Сохранено документов: 1.',{exact:true}).waitFor();
  await area.locator('.mx-doc-upload-row').waitFor({state:'detached'});
  assert.ok((await state()).documents.some(document=>document.name===replacement.name));
  await button('Реестр документов').click();
  await area.locator('summary').getByText(replacement.name,{exact:true}).waitFor();
  const replacementId=(await state()).documents.find(item=>item.name===replacement.name).id;
  await tab('Журнал');
  const searchJournal=area.getByRole('searchbox');
  await searchJournal.fill('Выпуск');
  assert.deepEqual(await area.locator('article time').allTextContents(),['02.03.2026','01.03.2026']);
  await area.getByText('Фильтры и сортировка',{exact:true}).click();
  await area.locator('.mx-date-text[aria-label="Дата с"]').fill('02.03.2026');
  assert.equal(await area.locator('article').count(),1);
  await button('Изменить').click();
  await area.locator('input[name=quantity]').fill('250');
  await area.locator('select[name=documentId]').selectOption(replacementId);
  await button(/^Сохранить (?:операцию|запись)$/).click();
  await area.getByText('250 кг',{exact:true}).waitFor();
  await button('Архивировать').click();
  await button('Отмена').click();
  assert.equal(await area.locator('article').count(),1);
  const {rows:[db]}=await pool.query('select operations from mirlex2_demo_scenario where organization_id=$1',[owner]);
  assert.equal(db.operations.find(op=>op.reference==='Выпуск 2').quantity,'250');
  assert.equal(db.operations.filter(op=>op.documentId===doc.id).length,4);
  assert.equal(db.operations.find(op=>op.reference==='Выпуск 2').documentId,replacementId);
  assert.ok((await state()).documents.some(document=>document.id===doc.id));
  assert.equal(db.operations.filter(op=>op.sourceOperationId===db.operations[0].id).length,3);
  const editedFee=(await state()).calculation.feeKopecks;
  assert.notEqual(editedFee,before.calculation.feeKopecks);
  await button('Архивировать').click();
  await button('Подтвердить архивирование').click();
  await area.getByText('Операций по выбранным условиям нет.').waitFor();
  assert.ok((await state()).state.operations.find(op=>op.reference==='Выпуск 2').archived);
  assert.notEqual((await state()).calculation.feeKopecks,editedFee);
  await area.getByText('Фильтры и сортировка (1)',{exact:true}).click();
  await area.locator('.mx-date-text[aria-label="Дата с"]').fill('');
  await searchJournal.fill('');
  await button('Загрузить Excel').click();
  const imported=draftXlsx([{name:'Журнал',rows:[
   ['Вид операции','Дата','Наименование','Код','Количество','Документ'],
   ['Платёж','2026-04-04','Дубль с изменённой суммой','','55','Поручение 1']
  ]}]);
  await area.getByLabel('Книга Excel (.xlsx)').setInputFiles(file('Дубль.xlsx',
   'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',imported));
  await area.getByText('Платёжный документ уже внесён.',{exact:true}).waitFor();
  assert.equal(await area.getByRole('button',{name:/^Внести в журнал/}).count(),0);
  await go('calculation');
  await area.getByRole('heading',{name:'РОП-Расчёт'}).waitFor();
  await go('reports');
  await area.locator('details.mx-report > summary').getByText('Отчётность о массе товаров и упаковки',{exact:true}).click();
  await button('Подготовить черновик').click();
  await area.getByRole('heading',{name:'История черновиков'}).waitFor();
  const download=page.waitForEvent('download');
  await area.getByRole('link',{name:'HTML',exact:true}).first().click();
  assert.match((await download).suggestedFilename(),/\.html$/);
 }finally{await browser.close();await pool.end();}
});

test('Reviewed export, secondary material and confirmed payments use journal sources without repeated credit',{timeout:90000},async()=>{
 const pool=new Pool({connectionString:process.env.MIRLEX_STAGING_DATABASE_URL,
  ...(process.env.MIRLEX_STAGING_SCHEMA==='cabinet2_staging'?{options:'-c search_path=cabinet2_staging'}:{})});
 assert.equal((await pool.query('select current_database() as name')).rows[0].name,'mirlex_cabinet2_test');
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const {page,area,button,tab,go,state,owner}=await open(browser,'ООО Подтверждённые операции',
   [['production','packaging'],['export','secondary','recycling'],all]);
  async function capture(name){
   const directory=process.env.MIRLEX_SCREENSHOTS;
   if(!directory)return;
   await mkdir(directory,{recursive:true});
   const viewport=page.viewportSize();
   for(const width of [390,1366]){
    await page.setViewportSize({width,height:900});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await area.screenshot({path:join(directory,name+'-'+width+'.png')});
   }
   await page.setViewportSize(viewport);
  }
  async function entry(type,code,name,date,reference,quantity,sourceOperationId,id){
   const {state:current}=await state();
   const response=await page.evaluate(async data=>{
    const reply=await fetch('/api/operation?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},
     body:JSON.stringify(data)});
    return {status:reply.status,body:await reply.json()};
   },{type,code,name,date,reference,quantity,sourceOperationId,id,version:current.version});
   assert.equal(response.status,200,JSON.stringify(response.body));
   return response.body.state.operations.find(op=>op.reference===reference);
  }
  const production=await entry('production','13.92.11.110',blanket,'2026-02-01','Выпуск А','1000');
  const second=await entry('production','13.92.11.120','Пледы дорожные','2026-02-01','Выпуск Б','1000');
  const exported=await entry('export','13.92.11.110',blanket,'2026-02-02','Подтверждённый вывоз','1000',production.id);
  const secondary=await entry('secondary','13.92.11.110',blanket,'2026-02-03','Материал','20',production.id);
  const initial=await state();
  const originalFee=BigInt(initial.calculation.feeKopecks);
  assert.ok(originalFee>2000n);
  assert.equal(initial.record.exportKg,'0');

  async function publish(ids,input){
   const sources=Object.fromEntries([...new Set(ids)].map(id=>[id,'v1']));
   for(const id of Object.keys(sources))await pool.query('insert into mirlex2_pp1990_750_source values ($1,2026,$2,$3,true) on conflict do nothing',[owner,id,'v1']);
   await pool.query("delete from mirlex2_pp1990_750_snapshot where organization_id=$1 and report_year=2026 and form_id='PP1990_APP1'",[owner]);
   await pool.query("insert into mirlex2_pp1990_750_snapshot values ($1,2026,'PP1990_APP1',$2,$3,true)",[owner,sources,input]);
  }
  const bind=entries=>Object.fromEntries(entries.map(op=>[op.id,workingJournalBinding(op)]));
  const evidence=(positions,entries)=>({workingEvidence:{attachments:[],positions},journalBindings:bind(entries)});
  const exportProof={verified:true,kg:'100',documentId:'support-export',reference:exported.reference,exporter:'Самостоятельно'};
  const position=(operation,details)=>({rowId:operation.id,group:1,grossKg:'1000',...details});
  const exportSources=[production.id,exported.id,'support-export'];
  await publish(exportSources,evidence([position(production,{export:exportProof})],[production,exported]));
  assert.equal((await state()).record.exportKg,'100');
  const fullExport={...exportProof,kg:'1000'};
  await publish(exportSources,evidence([position(production,{export:fullExport})],[production,exported]));
  assert.equal((await state()).record.exportKg,'1000');
  await publish([...exportSources,second.id],evidence([position(production,{export:fullExport}),
   position(second,{export:exportProof})],[production,exported,second]));
  assert.ok((await state()).calculation.issues.some(issue=>issue.reason==='VERIFIED_EXPORT_SCOPE'));

  const input={organizationId:owner,year:2026,productKey:production.id,section:1,origin:'production_rf',
   baseMassGrams:'1000000',normPercent:30,paymentDate:'2027-04-15',
   materials:[{id:'raw-primary',kind:'primary',usedGrams:'80000',verified:true},
    {id:'raw-secondary',kind:'secondary',origin:'RF',alreadyCredited:false,usedGrams:'20000',verified:true}],
   confirmation:{verified:true,kind:'ROP_1991',reference:'Подтверждение #1',organizationId:owner,productKey:production.id,
    year:2026,confirmedBaseGrams:'500000',eligibleGrams:'20000',totalGrams:'100000',date:'2027-03-01'}};
  const secondaryProof={input,documentId:'support-secondary',name:'Материал',code:'13.92.11.110',kg:'20',share:'0.2'};
  const secondarySources=[production.id,secondary.id,'raw-primary','raw-secondary','support-secondary'];
  await publish(secondarySources,evidence([position(production,{secondary:secondaryProof})],[production,secondary]));
  assert.ok((await state()).calculation.issues.some(issue=>issue.reason==='PARTIAL_CONFIRMATION_SPLIT_REQUIRED'));
  input.confirmation.confirmedBaseGrams='1000000';
  await publish(secondarySources,evidence([position(production,{secondary:secondaryProof})],[production,secondary]));
  const reduced=await state();
  assert.ok(reduced.calculation.feeKopecks!==null,JSON.stringify(reduced.calculation));
  assert.ok(BigInt(reduced.calculation.feeKopecks)<originalFee);
  await page.reload();await go('calculation');await button('Экосбор').click();
  const goods=area.locator('.mx-calc-totals > details').first();
  await goods.locator(':scope > summary').click();
  const group=goods.locator('.mx-calc-position');
  await group.locator(':scope > summary').click();
  const secondaryPosition=group.locator('details.mx-calc-expand').filter({has:page.locator('summary').getByText(/Одеяла.*13\.92\.11\.110/)}).first();
  await secondaryPosition.locator(':scope > summary').click();
  const secondaryShare=secondaryPosition.locator('.mx-calc-field').filter({has:page.getByText('Доля вторичного сырья',{exact:true})});
  await secondaryShare.getByText('20 %',{exact:true}).waitFor();
  const reduction=secondaryPosition.locator('.mx-calc-field').filter({has:page.getByText('Понижающий коэффициент',{exact:true})});
  await reduction.getByText('0,8',{exact:true}).waitFor();
  await reduction.getByRole('link',{name:'ПП № 1901'}).waitFor();
  await secondaryPosition.getByText('Подтверждение #1',{exact:true}).waitFor();

  const recycled=await entry('recycling','13.92.11.110',blanket,'2026-02-04','Акт подтверждения','300',production.id);
  const actId='reviewed-recycling-document';
  async function allocate(kg,repeat=false){
   const proof={verified:true,documentIds:[actId],currentKg:kg,priorKg:'0',selfRecycledKg:'0',
    contractRecycledKg:kg,registryNumber:'Р-1',actRefs:recycled.reference,contractRefs:'Договор № 1',
    outputName:'Изделие',outputOkpd:'22.22.19',outputKg:kg};
   const snapshot=evidence([position(production,{recycling:proof})],[production,recycled]);
   const act={id:actId,documentId:actId,maximumKg:kg,officialVerified:true,registryVerified:true,
    classificationVerified:true,legalPeriodVerified:true,documentVerified:true};
   snapshot.workingEvidence.allocationControl={serverReservationVerified:true,evidence:repeat?[act,{...act,id:'another-claim'}]:[act],
    allocations:[{id:'allocated',evidenceId:actId,kg,reportingYear:2026,obligationId:production.id,
     periodEligibilityVerified:true,groupEligibilityVerified:true,carryoverEligibilityVerified:true,externalPriorUseChecked:true}]};
   await publish([production.id,recycled.id,actId],snapshot);
   return (await state()).calculation;
  }
  assert.equal((await allocate('100')).recycledKg,'100');
  assert.equal((await allocate('300')).recycledKg,'300');
  assert.ok((await allocate('300',true)).issues.some(issue=>issue.reason==='VERIFIED_ALLOCATION_DOCUMENT_REUSED'));

  const partial=await entry('payment','','Часть','2026-11-01','Оплата П1','10');
  const final=await entry('payment','','Остаток','2026-11-02','Оплата П2',formatJournalRubles(originalFee-1000n));
  const extra=await entry('payment','','Переплата','2026-11-03','Оплата П3','1.25');
  async function confirmPayments(operations){
   const payments=operations.map((op,i)=>({organizationId:owner,reportYear:2026,operationId:op.id,reference:op.reference,
    paymentDate:op.date,documentId:'receipt-'+i,transactionId:'transaction-'+i,formId:'APP1_T1',
    purpose:'annual_fee',verified:true,accountingReconciled:true,kopecks:paymentKopecksFromJournal(op.quantity).toString()}));
   await publish(payments.flatMap(item=>[item.operationId,item.documentId]),{confirmedPayments:payments});
   return (await state()).calculation.paymentBalance;
  }
  assert.equal((await confirmPayments([partial])).remainingKopecks,(originalFee-1000n).toString());
  assert.equal((await confirmPayments([partial,final])).remainingKopecks,'0');
  const excess=await confirmPayments([partial,final,extra]);
  assert.equal(excess.remainingKopecks,'0');
  assert.equal(excess.forms[0].overpayment.numerator,'125');
  await page.reload();
  await go('accounting');await tab('Платежи');
  await area.locator('.mx-registry-entry summary').getByText('Оплата П3',{exact:true}).waitFor();
  await area.locator('select[name=payment-status]').selectOption('confirmed');
  await area.locator('.mx-registry-entry summary').getByText('Оплата П3',{exact:true}).waitFor();
  await area.locator('select[name=payment-status]').selectOption('unconfirmed');
  await area.getByText('Операций по выбранным условиям нет.',{exact:true}).waitFor();
  await area.locator('select[name=payment-status]').selectOption('');

  await go('calculation');
  await button('Экосбор').click();
  await area.locator('.mx-calc-forms > summary').click();
  await area.getByText('Переплата',{exact:true}).waitFor();
  await area.getByText(/Платежи, внесённые в журнал/).waitFor();
  await area.locator('.mx-calc-payment > summary').click();
  await area.locator('.mx-calc-payment').getByText('Подтверждённые платежи',{exact:true}).waitFor();
  await area.locator('.mx-calc-payment').getByText('Переплата по отдельным формам',{exact:true}).waitFor();
  await button('Открыть внесённые платежи').click();
  await area.getByRole('heading',{name:'Операции из выбранного источника'}).waitFor();
  assert.equal(await area.locator('article').count(),3);
  await area.locator('article').filter({hasText:'Оплата П3'}).getByText('03.11.2026',{exact:true}).waitFor();
  const decision={id:'offset-decision',organizationId:owner,status:'approved',verified:true,documentId:'offset-original',
   persistentReservationVerified:true,reference:'Решение о зачёте 1',applicableYear:2026,availableKopecks:100,targetForm:'APP1_T1'};
  await publish([production.id,'offset-original'],{workingEvidence:{attachments:[],positions:[],decisions:[decision]},
   journalBindings:bind([production])});
  const offset=await state();
  assert.equal(offset.calculation.feeKopecks,(originalFee-100n).toString(),JSON.stringify(offset.calculation.issues));
  const gross=await entry('production','13.92.12.110',blanket,'2026-03-01','Выпуск 100 т','100000');
  const shipment=await entry('export','13.92.12.110',blanket,'2026-03-02','Вывоз 30 т','30000',gross.id);
  const proof={...exportProof,kg:'25000',documentId:'partial-export-original',reference:shipment.reference};
  const verified=evidence([position(gross,{grossKg:'100000',export:proof})],[gross,shipment]);
  const ids=[gross.id,shipment.id,proof.documentId];
  const expectExport=async expected=>{
   const result=await state();
   assert.equal(result.record.exportKg,expected,JSON.stringify(result.calculation.issues));
   assert.equal(result.verifiedExports[shipment.id]?.kg,expected==='0'?undefined:expected);
   if(expected==='0')return;
   const row=result.calculation.positions.find(item=>item.id===gross.id);
   assert.equal(row.grossKg,'100000');
   assert.equal(BigInt(row.grossKg)-BigInt(row.exportKg),75000n);
   assert.equal(result.verifiedExports[shipment.id].sourceOperationId,gross.id);
   assert.equal(result.verifiedExports[shipment.id].group,row.group);
  };
  await publish(ids,verified);
  await expectExport('25000');
  await publish(ids,verified);
  await expectExport('25000');
  const editShipment=quantity=>entry(shipment.type,shipment.code,shipment.name,shipment.date,shipment.reference,quantity,gross.id,shipment.id);
  await editShipment('31000');
  await expectExport('0');
  await editShipment('30000');
  const editedBack=(await state()).state.operations.find(op=>op.id===shipment.id);
  await publish(ids,evidence(verified.workingEvidence.positions,[gross,editedBack]));
  await expectExport('25000');
  await page.reload();
  await tab('Экспорт');
  const exportCard=area.locator('.mx-registry-entry:not(.mx-accounting-archive *)').filter({hasText:shipment.reference});
  await exportCard.getByText(/Проверено 25\s000 кг · требует проверки 5\s000 кг/).waitFor();
  await exportCard.locator('summary').click();
  await exportCard.getByText(/Допустимо к расчёту: 25/).waitFor();
  await capture('export-partial');
  await exportCard.getByRole('button',{name:'Архивировать',exact:true}).click();
  await button('Подтвердить архивирование').click();
  const exportArchive=area.locator('details.mx-accounting-archive');
  await exportArchive.getByText('Архив удалённых операций (1)',{exact:true}).waitFor();
  await exportArchive.locator(':scope > summary').click();
  assert.equal(await exportCard.count(),0);
  await expectExport('0');
  await exportArchive.getByRole('button',{name:'Восстановить',exact:true}).click();
  await button('Подтвердить восстановление').click();
  await exportCard.waitFor();
  assert.equal(await exportCard.count(),1);
  await expectExport('0');
  const restored=(await state()).state.operations.find(op=>op.id===shipment.id);
  await publish(ids,evidence(verified.workingEvidence.positions,[gross,restored]));
  await expectExport('25000');

  await confirmPayments([partial,final,extra]);
  await page.reload();
  await tab('Платежи');
  const payments=area.locator('.mx-registry-entry:not(.mx-accounting-archive *)');
  await payments.first().waitFor();
  await capture('payment-registry');
  await area.getByLabel('Выбрать видимые операции').check();
  await area.getByRole('button',{name:'Архивировать выбранные',exact:true}).first().click();
  await button('Подтвердить архивирование').click();
  const paymentArchive=area.locator('details.mx-accounting-archive');
  await paymentArchive.getByText('Архив удалённых платежей (3)',{exact:true}).waitFor();
  await paymentArchive.locator(':scope > summary').click();
  assert.equal(await payments.count(),0);
  assert.deepEqual((await state()).confirmedPaymentIds,[]);
  await paymentArchive.getByLabel('Выбрать все архивные записи').check();
  await paymentArchive.getByRole('button',{name:/Восстановить выбранные/}).click();
  await button('Подтвердить восстановление').click();
  await payments.first().waitFor();
  assert.equal(await payments.count(),3);
  assert.equal(new Set((await state()).confirmedPaymentIds).size,3);

  const packaging=await entry('packaging','16.24.11.110','Поддоны деревянные','2026-03-01','Выпуск упаковки','2000');
  const packagingExport=await entry('export','16.24.11.110',packaging.name,'2026-03-02','Вывоз поддонов','600',packaging.id);
  const packagingProof={...exportProof,kg:'400',documentId:'packaging-export-original',reference:packagingExport.reference};
  const packagingRow=(await state()).calculation.positions.find(row=>row.sourceIds.includes(packaging.id));
  assert.ok(packagingRow);
  await publish([...ids,packaging.id,packagingExport.id,packagingProof.documentId],
   evidence([position(gross,{grossKg:'100000',export:proof}),
    position(packaging,{group:packagingRow.group,grossKg:'2000',export:packagingProof})],
   [gross,restored,packaging,packagingExport]));
  const mixed=await state();
  assert.equal(mixed.record.exportKg,'25400',JSON.stringify(mixed.calculation.issues));
  assert.equal(mixed.exportCategories[packagingExport.id],'packaging');
  assert.equal(mixed.exportCategories[shipment.id],'goods');
  assert.deepEqual(mixed.verifiedExports[packagingExport.id],{sourceOperationId:packaging.id,group:packagingRow.group,kg:'400'});
  assert.equal(mixed.verifiedExports[shipment.id].kg,'25000');
  await page.reload();await tab('Экспорт');
  await exportCard.getByRole('button',{name:'Архивировать',exact:true}).click();
  await button('Подтвердить архивирование').click();
  await exportArchive.locator(':scope > summary').waitFor();
  if(await exportArchive.getAttribute('open')===null)await exportArchive.locator(':scope > summary').click();
  const exportBeforeClear=await state();
  await exportArchive.getByRole('button',{name:'Удалить из архива',exact:true}).click();
  await button('Подтвердить очистку').click();
  await area.getByText('Архив удалённых операций (0)',{exact:true}).waitFor();
  let afterClear=await state();
  assert.ok(afterClear.state.operations.find(op=>op.id===shipment.id).archiveCleared);
  assert.equal(afterClear.calculation.feeKopecks,exportBeforeClear.calculation.feeKopecks);
  await tab('Платежи');
  await area.getByLabel('Выбрать видимые операции').check();
  await area.getByRole('button',{name:'Архивировать выбранные',exact:true}).first().click();
  await button('Подтвердить архивирование').click();
  await paymentArchive.locator(':scope > summary').waitFor();
  if(await paymentArchive.getAttribute('open')===null)await paymentArchive.locator(':scope > summary').click();
  const paymentBeforeClear=await state();
  await paymentArchive.getByRole('button',{name:'Очистить архив'}).click();
  await button('Подтвердить очистку').click();
  await area.getByText('Архив удалённых платежей (0)',{exact:true}).waitFor();
  afterClear=await state();
  assert.equal(afterClear.calculation.feeKopecks,paymentBeforeClear.calculation.feeKopecks);
  assert.equal(afterClear.state.operations.filter(op=>op.type==='payment'&&op.archiveCleared).length,3);
  assert.equal(afterClear.state.operations.length,mixed.state.operations.length);



 }finally{await browser.close();await pool.end();}
});


test('Documents: queue, metadata, deduplication, version-pinned links, archives and contract originals',{timeout:120000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const {page,area,button,tab,state}=await open(browser,'ООО Приёмка документов',profiles.mixed);
  const api=(path,method='GET',data)=>page.evaluate(async({path,method,data})=>{
   const response=await fetch('/api/'+path+(path.includes('?')?'&':'?')+'scenario=training&year=2026',
    {method,...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
   return {status:response.status,body:await response.json()};
  },{path,method,data});
  const baseline=await state();
  const pdf=(name,value)=>({name,mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n% '+value+'\n%%EOF')});
  const docs=[pdf('Накладная A.pdf','A'),pdf('Договор B.pdf','B'),pdf('Инвойс C.pdf','C')];
  async function shot(name){
   if(!process.env.MIRLEX_SCREENSHOTS)return;
   const viewport=page.viewportSize();
   await mkdir(process.env.MIRLEX_SCREENSHOTS,{recursive:true});
   for(const width of [390,777,1366]){
    await page.setViewportSize({width,height:900});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Documents must fit '+width+'px');
    await page.screenshot({path:join(process.env.MIRLEX_SCREENSHOTS,name+'-'+width+'.png'),fullPage:true});
   }
   await page.setViewportSize(viewport);
  }
  await tab('Документы');await button('Загрузка').click();
  await shot('documents-empty-upload');
  const input=area.getByLabel('Первичный документ');
  await input.setInputFiles(docs[0]);
  await page.evaluate(({name,bytes})=>{
   const transfer=new DataTransfer();
   transfer.items.add(new File([new Uint8Array(bytes)],name,{type:'application/pdf'}));
   document.querySelector('.mx-doc-drop-reference').dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}));
  },{name:docs[1].name,bytes:Array.from(docs[1].buffer)});
  await input.setInputFiles([docs[2],pdf('Удалить.pdf','remove')]);
  assert.equal(await area.locator('.mx-doc-upload-row').count(),4);
  await area.getByLabel('Выбрать файл Удалить.pdf',{exact:true}).check();
  await button('Удалить выбранные файлы').click();
  assert.equal(await area.locator('.mx-doc-upload-row').count(),3);
  await button('Очистить очередь').click();
  assert.equal(await area.locator('.mx-doc-upload-row').count(),0);
  await input.setInputFiles([docs[0],docs[1]]);
  await input.setInputFiles(docs[2]);
  await area.getByLabel('Выбрать все файлы',{exact:true}).check();
  await area.locator('select[name=uploadKind]').selectOption('delivery');
  await button('Назначить вид выбранным').click();
  const queueRow=name=>area.locator('.mx-doc-upload-row').filter({hasText:name});
  const rowA=queueRow(docs[0].name);
  await rowA.locator('details > summary').filter({hasText:'Реквизиты документа'}).click();
  await rowA.locator('input[name=number]').fill('УПД-2026-1');
  await rowA.locator('.mx-accounting-calendar-popup > summary').click();
  await rowA.locator('details[open] .mx-accounting-calendar-popup').getByPlaceholder('ДД.ММ.ГГГГ').fill('01.03.2026');
  await rowA.getByRole('button',{name:'Применить дату',exact:true}).click();
  assert.equal(await rowA.locator('input[name=date]').inputValue(),'2026-03-01');
  assert.equal(await rowA.locator('.mx-jrn-date-value').textContent(),'01.03.2026');
  const rowB=queueRow(docs[1].name);await rowB.locator('details > summary').filter({hasText:'Реквизиты документа'}).click();
  await rowB.locator('select[name=kind]').selectOption('contract');
  const rowC=queueRow(docs[2].name);await rowC.locator('details > summary').filter({hasText:'Реквизиты документа'}).click();
  await rowC.locator('select[name=kind]').selectOption('invoice');
  await shot('documents-queue');
  await button('Сохранить документы').click();
  await page.getByText('Сохранено документов: 3.',{exact:true}).waitFor();
  let saved=await state();
  assert.equal(saved.documentRegistry.length,3);
  assert.deepEqual(saved.state.operations,baseline.state.operations);
  assert.equal(saved.calculation.feeKopecks,baseline.calculation.feeKopecks);
  const a=saved.documentRegistry.find(doc=>doc.fileName===docs[0].name);
  const b=saved.documentRegistry.find(doc=>doc.fileName===docs[1].name);
  const c=saved.documentRegistry.find(doc=>doc.fileName===docs[2].name);
  assert.equal(a.kind,'delivery');assert.equal(a.number,'УПД-2026-1');assert.equal(a.date,'2026-03-01');
  assert.equal(b.kind,'contract');assert.equal(c.kind,'invoice');
  // Same bytes under a different name must not create another registry identity.
  await input.setInputFiles({...docs[0],name:'Переименованный оригинал.pdf'});
  await button('Сохранить документы').click();await button('Использовать существующий документ').click();
  await page.getByText(/Уже были загружены: 1/).waitFor();
  assert.equal(await area.locator('.mx-doc-upload-row').count(),0);
  assert.equal((await state()).documentRegistry.length,3);
  await button('Реестр документов').click();
  await shot('documents-register-full');
  assert.equal(await area.locator('.mx-doc-archive > summary').count(),0);
  await area.locator('select[name=documentKind]').selectOption('contract');
  assert.equal(await area.locator('.mx-doc-registry-reference').count(),1);
  await area.locator('select[name=documentKind]').selectOption('');
  await area.getByLabel('Поиск по имени файла').fill('УПД-2026-1');
  assert.equal(await area.locator('.mx-doc-registry-reference').count(),1);
  await area.getByLabel('Поиск по имени файла').fill('');
  const documentSearch=area.getByLabel('Поиск по имени файла');
  await documentSearch.fill('01.03.2026');
  await area.locator('.mx-doc-registry-reference').filter({hasText:docs[0].name}).waitFor();
  await documentSearch.clear();
  const card=name=>area.locator('.mx-doc-registry-reference').filter({hasText:name});
  await card(docs[0].name).getByRole('button',{name:'Изменить документ',exact:true}).click();
  const edit=area.locator('form').filter({hasText:'Редактирование реквизитов'});
  await edit.locator('input[name=title]').fill('УПД 1');
  await button('Сохранить реквизиты').click();
  await page.getByText('Обработано документов: 1.',{exact:true}).waitFor();
  saved=await state();const renamed=saved.documentRegistry.find(doc=>doc.id===a.id);
  assert.equal(renamed.title,'УПД 1');assert.equal(renamed.fileName,docs[0].name);
  // First operation is pinned to version 1 before replacing bytes.
  await tab('Журнал');await button('Добавить запись').click();
  await area.locator('.mx-jrn-add-details > summary').click();
  await area.locator('select[name=documentId]').selectOption(a.id);
  assert.equal(await area.locator('input[name=reference]').inputValue(),'УПД-2026-1');
  assert.equal(await area.locator('select[name=primaryDocumentType]').inputValue(),'delivery');
  assert.equal(await area.locator('input[name=primaryDocumentDate]').inputValue(),'2026-03-01');
  for(const [key,value] of Object.entries({name:blanket,code:'13.92.11.110',date:'2026-03-01',quantity:'100'}))
   await area.locator('input[name="'+key+'"]').fill(value);
  await button(/^Сохранить (?:операцию|запись)$/).click();await page.getByText('Операция сохранена.').waitFor();
  const historical=(await state()).state.operations[0];
  assert.equal(historical.documentId,a.id);assert.equal(historical.documentVersion??1,1);
  await tab('Документы');await button('Реестр документов').click();
  await card('УПД 1').locator('summary').click();
  await card('УПД 1').getByRole('button',{name:'Заменить файл',exact:true}).click();
  const replacement=pdf('УПД новая версия.pdf','A2');
  await area.getByLabel('Новый оригинал',{exact:true}).setInputFiles(replacement);
  await button('Сохранить новую версию').click();
  await page.getByText('Новая версия оригинала сохранена.').waitFor();
  saved=await state();assert.equal(saved.documentRegistry.find(doc=>doc.id===a.id).version,2);
  assert.deepEqual(saved.state.operations[0],historical);
  for(const [version,expected] of [[1,docs[0].buffer],[2,replacement.buffer]]){
   const bytes=await page.evaluate(async({id,version})=>Array.from(new Uint8Array(await(await fetch('/api/document?scenario=training&year=2026&id='+id+'&version='+version)).arrayBuffer())),{id:a.id,version});
   assert.deepEqual(Buffer.from(bytes),expected);
  }
  await card('УПД 1').locator('summary').click();
  await card('УПД 1').getByRole('button',{name:'История версий',exact:true}).click();
  await area.getByRole('link',{name:'Скачать версию 1',exact:true}).waitFor();
  await area.getByRole('link',{name:'Скачать версию 2',exact:true}).waitFor();
  await button('Закрыть историю').click();
  await shot('documents-history-register');
  await tab('Журнал');await button('Добавить запись').click();
  await area.locator('.mx-jrn-add-details > summary').click();
  await area.locator('select[name=documentId]').selectOption(a.id+':2');
  // A second classified line of the same original, not a duplicate of the first line.
  for(const [key,value] of Object.entries({name:'Другая товарная позиция',code:'13.92.11.120',date:'2026-03-02',quantity:'50'}))
   await area.locator('input[name="'+key+'"]').fill(value);
  const secondSave=page.waitForResponse(response=>response.url().includes('/api/operation?')&&response.request().method()==='PUT');
  await button(/^Сохранить (?:операцию|запись)$/).click();const secondResult=await secondSave;assert.equal(secondResult.status(),200,await secondResult.text());
  await page.getByText('Операция сохранена.').waitFor();
  saved=await state();assert.equal(saved.state.operations.length,2);
  assert.deepEqual(saved.state.operations[0],historical);
  assert.equal(saved.state.operations[1].documentVersion,2);
  assert.notEqual(workingJournalBinding(saved.state.operations[1]),workingJournalBinding({...saved.state.operations[1],documentVersion:undefined}));
  await tab('Поставки');
  const linkedSearch=area.getByLabel('Поиск по наименованию или документу',{exact:true});
  for(const [term,product] of [['Накладная A.pdf',blanket],['УПД   новая версия.pdf','Другая товарная позиция']]){
   await linkedSearch.fill(term);
   assert.deepEqual(await area.locator('.mx-supply-entry > details > summary > strong').allTextContents(),[product]);
  }
  await linkedSearch.clear();
  await tab('Журнал');
  const linkedArchive=await api('document-registry','PUT',{action:'archive',items:[{id:a.id,revision:saved.documentRegistry.find(doc=>doc.id===a.id).revision}]});
  assert.equal(linkedArchive.status,409);
  assert.equal(linkedArchive.body.reason,'DOCUMENT_HAS_LINKS');
  await tab('Документы');await button('Реестр документов').click();
  await area.getByLabel('Выбрать '+docs[1].name,{exact:true}).check();
  await area.getByLabel('Выбрать '+docs[2].name,{exact:true}).check();
  await button('Удалить выбранные').click();
  await area.locator('.mx-registry-confirm').getByRole('button',{name:'Подтвердить архивирование',exact:true}).click();
  await page.getByText('Обработано документов: 2.',{exact:true}).waitFor();
  saved=await state();assert.equal(saved.documentRegistry.filter(doc=>doc.archived).length,2);
  assert.ok(!saved.documents.some(doc=>doc.id===b.id||doc.id===c.id));
  await area.locator('.mx-doc-archive > summary').click();await shot('documents-archive');
  await area.getByLabel('Выбрать все архивные документы',{exact:true}).check();
  const restoreResponse=page.waitForResponse(response=>response.request().method()==='PUT'&&new URL(response.url()).pathname==='/api/document-registry');
  await button('Восстановить выбранные').click();
  await button('Подтвердить восстановление').click();
  const restored=await restoreResponse;assert.equal(restored.status(),200,await restored.text());
  await area.locator('.mx-doc-registry-reference').filter({hasText:docs[1].name}).getByRole('button',{name:'Архивировать документ',exact:true}).waitFor();
  await page.getByText('Обработано документов: 2.',{exact:true}).waitFor();
  assert.equal((await state()).documentRegistry.filter(doc=>doc.archived).length,0);
  // A stale metadata revision cannot silently overwrite a later edit.
  const stale=await api('document-registry','PUT',{action:'edit',items:[{id:a.id,revision:a.revision}],metadata:{title:'Устаревшая версия'}});
  assert.equal(stale.status,409);
  await button('Договоры').click();await shot('contracts-empty');
  await button('Добавить договор').click();
  for(const [key,value] of Object.entries({number:'Д-2026',date:'2026-01-01',start:'2026-01-01',end:'2026-12-31',partyName:'Контрагент',partyInn:'1234567890'}))
   await area.locator('input[name="'+key+'"]').fill(value);
  await area.getByRole('button',{name:'Выбрать файл: Новый оригинал договора',exact:true}).waitFor();
  await area.getByText('Файл не выбран',{exact:true}).waitFor();
  await area.getByLabel('Новый оригинал договора',{exact:true}).setInputFiles(pdf('Оригинал договора.pdf','contract-original'));
  await area.getByText('Оригинал договора.pdf',{exact:true}).waitFor();
  await button('Загрузить оригинал договора').click();
  await page.getByText('Оригинал сохранён в общем реестре и выбран для договора.').waitFor();
  await shot('contracts-editor');
  await button('Сохранить договор').click();await page.getByText('Версия договора сохранена.').waitFor();
  saved=await state();const agreement=saved.contracts[0];
  assert.ok(agreement.snapshot.original.id);
  assert.ok(saved.documentRegistry.some(doc=>doc.id===agreement.snapshot.original.id&&doc.kind==='contract'));
  await shot('contracts-registry');
  await button('Архивировать договор').click();
  await area.locator('.mx-registry-confirm').getByRole('button',{name:'Подтвердить архивирование',exact:true}).click();
  await page.getByText('Договор перемещён в архив.').waitFor();
  assert.equal((await state()).contracts.length,0);
  await area.locator('.mx-document-contracts .mx-doc-archive > summary').click();
  await shot('contracts-archive');
  await button('Восстановить договор').click();
  await area.locator('.mx-registry-confirm').getByRole('button',{name:'Подтвердить восстановление',exact:true}).click();
  await page.getByText('Договор восстановлен.').waitFor();
  assert.equal((await state()).contracts[0].id,agreement.id);
  const foreign=await open(browser,'ООО Чужая организация',profiles.mixed);
  const denied=await foreign.page.evaluate(async id=>{
   const response=await fetch('/api/document-registry?scenario=training&year=2026&id='+id);return response.status;
  },a.id);
  assert.equal(denied,404);await foreign.page.close();
  assert.equal((await state()).state.operations.length,2);
  // Reuse and unlink a restored contract through its own card.
  const contractCard=area.locator('.mx-doc-contract-card').filter({hasText:'Д-2026'});
  await contractCard.locator('summary').click();
  await button('Связать договор с операцией',contractCard).click();
  await area.locator('select[name=contractOperation]').selectOption(historical.id);
  await button('Открыть операцию для привязки договора').click();
  const linkSaved=page.waitForResponse(response=>response.request().method()==='PUT'&&new URL(response.url()).pathname==='/api/operation');
  await button(/^Сохранить (?:операцию|запись)$/).click();assert.equal((await linkSaved).status(),200);
  await area.locator('.mx-journal-editor').waitFor({state:'detached'});
  assert.equal((await state()).state.operations.find(op=>op.id===historical.id).contract.id,agreement.id);
  await contractCard.locator('summary').click();
  await button('Снять привязку договора',contractCard).click();
  await area.locator('select[name=contractOperation]').selectOption(historical.id);
  await button('Открыть операцию для снятия договора').click();
  const unlinkSaved=page.waitForResponse(response=>response.request().method()==='PUT'&&new URL(response.url()).pathname==='/api/operation');
  await button(/^Сохранить (?:операцию|запись)$/).click();assert.equal((await unlinkSaved).status(),200);
  await area.locator('.mx-journal-editor').waitFor({state:'detached'});
  assert.equal((await state()).state.operations.find(op=>op.id===historical.id).contract,undefined);
  await button('Реестр документов').click();
  await area.getByLabel('Выбрать '+docs[1].name,{exact:true}).check();
  await area.getByLabel('Выбрать '+docs[2].name,{exact:true}).check();
  await button('Редактировать выбранные').click();
  await area.locator('form').filter({hasText:'Редактирование выбранных документов'}).locator('input[name=date]').fill('2026-03-10');
  await button('Сохранить реквизиты').click();
  await page.getByText('Обработано документов: 2.',{exact:true}).waitFor();
  saved=await state();
  assert.equal(saved.documentRegistry.find(doc=>doc.id===b.id).date,'2026-03-10');
  assert.equal(saved.documentRegistry.find(doc=>doc.id===c.id).date,'2026-03-10');
  assert.equal(saved.documentRegistry.find(doc=>doc.id===a.id).date,'2026-03-01');
  await card(docs[2].name).getByRole('button',{name:'Архивировать документ',exact:true}).click();
  await area.locator('.mx-registry-confirm').getByRole('button',{name:'Подтвердить архивирование',exact:true}).click();
  await page.getByText('Обработано документов: 1.',{exact:true}).waitFor();
  assert.equal((await state()).documentRegistry.find(doc=>doc.id===c.id).archived,true);
  await area.locator('.mx-doc-archive > summary').click();
  const restoreOne=page.waitForResponse(response=>response.request().method()==='PUT'&&
   new URL(response.url()).pathname==='/api/document-registry'&&response.request().postDataJSON().items[0].id===c.id);
  await card(docs[2].name).getByRole('button',{name:'Восстановить документ',exact:true}).click();
  await area.locator('.mx-registry-confirm').getByRole('button',{name:'Подтвердить восстановление',exact:true}).click();
  const restoredOne=await restoreOne;
  assert.equal(restoredOne.status(),200,await restoredOne.text());
  await card(docs[2].name).getByRole('button',{name:'Архивировать документ',exact:true}).waitFor();
  await page.getByText('Обработано документов: 1.',{exact:true}).waitFor();
  assert.equal((await state()).documentRegistry.find(doc=>doc.id===c.id).archived,false);
  // Retry the same upload token, then explicitly register a distinct document.
  const payload={file:pdf('Повтор.pdf','retry').buffer.toString('base64'),fileName:'Повтор.pdf',mimeType:'application/pdf',
   metadata:{title:'Повтор',kind:'other',number:'П-1',date:'2026-03-10'},uploadToken:'cafe0000-0000-4000-8000-000000000001'};
  const first=await api('document','POST',payload),retry=await api('document','POST',payload);
  assert.equal(first.status,201,JSON.stringify(first.body));assert.equal(retry.status,201,JSON.stringify(retry.body));
  assert.equal(retry.body.reused,true);assert.equal(retry.body.original.documentId,first.body.original.documentId);
  const duplicate=await api('document','POST',{...payload,uploadToken:'cafe0000-0000-4000-8000-000000000002'});
  assert.equal(duplicate.status,409);assert.equal(duplicate.body.reason,'DUPLICATE_DOCUMENT');
  const separate=await api('document','POST',{...payload,uploadToken:'cafe0000-0000-4000-8000-000000000002',separateReason:'Отдельный экземпляр по подтверждённому основанию'});
  assert.equal(separate.status,201,JSON.stringify(separate.body));assert.notEqual(separate.body.original.documentId,first.body.original.documentId);
  const image=await api('document','POST',{file:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=',fileName:'Контрольный образ.png',mimeType:'image/png',metadata:{title:'Контрольный образ',kind:'other'}});
  assert.equal(image.status,201,JSON.stringify(image.body));
  const preview=await page.evaluate(async id=>{
   const response=await fetch('/api/document?scenario=training&year=2026&id='+id+'&version=1&preview=1');
   return {status:response.status,disposition:response.headers.get('content-disposition'),mime:response.headers.get('content-type')};
  },image.body.original.documentId);
  assert.equal(preview.status,200);assert.match(preview.disposition,/^inline;/);assert.equal(preview.mime,'image/png');
  assert.equal((await state()).state.operations.length,2);
  await page.close();
 }finally{await browser.close();}
});

test('Supplies refresh after partial XLSX import without losing remaining rows or duplicating mass',{timeout:60000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const {area,button,tab,state}=await open(browser,'ООО Проверка поставок',profiles.mixed);
  await tab('Поставки');
  await button('Импорт Excel').click();
  const panel=area.locator('.mx-journal-import');
  const cards=area.locator('.mx-supply-entry');
  const book={name:'Поставки.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
   buffer:draftXlsx([{name:'Данные журнала',rows:[
    ['Вид операции','Дата','Наименование','Код','Количество','Документ'],
    ['production','04.03.2026','Одеяла','13.92.11.110','1500','Выпуск XLSX'],
    ['packaging','2026-03-05','Поддоны деревянные','16.24.11.110','130','Упаковка XLSX']
   ]}])};
  const upload=()=>panel.locator('input[type=file]').setInputFiles(book);
  await upload();
  await button('Внести в журнал (2)',panel).waitFor();
  const rows=panel.getByRole('checkbox',{name:/Выбрать строку/});
  await rows.last().uncheck();
  await button('Внести в журнал (1)',panel).click();
  await cards.getByText('Одеяла',{exact:true}).first().waitFor();
  assert.equal(await rows.count(),1);
  const totals=area.locator('.mx-supply-overview strong');
  const values=async()=>(await totals.allTextContents()).map(text=>text.replace(/\s/g,''));
  assert.deepEqual(await values(),['1','1500кг','Неуказана']);
  await rows.first().check();
  await button('Внести в журнал (1)',panel).click();
  await cards.nth(1).waitFor();
  assert.deepEqual(await values(),['2','1500кг','130кг']);
  await button('Импорт Excel').click();
  await upload();
  await panel.getByText(/Отклонено строк: 2/).waitFor();
  assert.equal((await state()).state.operations.length,2);
 }finally{await browser.close();}
});


test('Utilization multi-site intake preserves independent masses and versions in PostgreSQL',{timeout:120000},async()=>{
 const pool=new Pool({connectionString:process.env.MIRLEX_STAGING_DATABASE_URL,
  ...(process.env.MIRLEX_STAGING_SCHEMA==='cabinet2_staging'?{options:'-c search_path=cabinet2_staging'}:{})});
 assert.equal((await pool.query('select current_database() as name')).rows[0].name,'mirlex_cabinet2_test');
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const {page,owner,tab,area,button}=await open(browser,'ООО Многоплощадочная утилизация',profiles.mixed);
  const api=(method,payload)=>page.evaluate(async({method,payload})=>{
   const response=await fetch('/api/act?scenario=training&year=2026',
    {method,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   return {status:response.status,body:await response.json()};
  },{method,payload});
  const quantities=['1000','1500','1200','1300','1700','1800','1500'];
  const products=['1000','1500','1200','1300','1700','1000','320.529'];
  const rows=quantities.map((acceptedKg,i)=>({
   id:'waste-'+(i+1),inputKind:'waste',inputName:'Учебный отход '+(i+1),
   inputCode:'43412004514',hazardClass:4,ropGroup:1,acceptedKg,
   productName:'Учебная продукция '+(i%4+1),productOkpd2:'20.16.51.110',
   standardDocument:'Учебное ТУ',productKg:products[i]
  }));
  const act={
   actNumber:'UTL-MULTISITE-2026',place:'Тестовый город',actDate:'2026-11-01',
   periodStart:'2026-10-01',periodEnd:'2026-10-31',
   executorIdentity:'Учебный утилизатор',executorInn:'1234567890',
   executorOgrn:'1234567890123',executorOkved:'38.32',executorOkato:'12345678',
   executorRegisteredAddress:'Тестовый адрес',executorRepresentative:'Представитель',
   executorAuthority:'Устав',licenseDetailsOrNotRequired:'Учебная лицензия',
   ownInfrastructure:false,registryNumber:'demo-registry',
   customerIdentity:'ООО Многоплощадочная утилизация',customerInn:'0199999992',
   customerOgrn:'1260199999993',customerOkved:'13.92',customerOkato:'12345678',
   customerRegisteredAddress:'Адрес испытания',customerRepresentative:'Эколог',
   customerAuthority:'Учебная доверенность',customerRole:'producer',
   contractNumber:'Демо-1',contractDate:'2026-09-10',
   sites:[
    {registrySiteId:'s1',siteAddress:'Тестовая площадка 1',siteCadastralNumber:'1:2:3:4',
     siteOktmo:'12345678',rows:rows.slice(0,4)},
    {registrySiteId:'s2',siteAddress:'Тестовая площадка 2',siteCadastralNumber:'1:2:3:5',
     siteOktmo:'12345678',rows:rows.slice(4)}
   ]
  };
  const sumMilli=items=>items.reduce((sum,value)=>{
   const [whole,fraction='']=value.split('.');
   return sum+BigInt(whole)*1000n+BigInt(fraction.padEnd(3,'0'));
  },0n);
  assert.equal(sumMilli(rows.map(row=>row.acceptedKg)),10000000n);
  assert.equal(sumMilli(rows.map(row=>row.productKg)),8020529n);
  const preview=await api('POST',{action:'preview',act});
  assert.equal(preview.status,200,JSON.stringify(preview.body));
  assert.equal(preview.body.status,'STAGING_ACT_PREVIEW');
  assert.equal(preview.body.creditedMass,null);
  assert.equal(preview.body.officialReportAllowed,false);
  const request={action:'save-intake',act,confirmationDigest:preview.body.confirmationDigest};
  const first=await api('POST',request);
  assert.equal(first.status,201,JSON.stringify(first.body));
  assert.equal(first.body.creditedMass,null);
  const retry=await api('POST',request);
  assert.equal(retry.status,200,JSON.stringify(retry.body));
  assert.equal(retry.body.id,first.body.id);
  assert.equal(retry.body.version,first.body.version);
  const {rows:saved}=await pool.query(
   'select version,snapshot from mirlex2_act_intake where organization_id=$1 and act_id=$2 order by version',
   [owner,first.body.id]);
  assert.equal(saved.length,1);
  assert.equal(saved[0].snapshot.status,'TECHNICAL_INTAKE');
  assert.equal(saved[0].snapshot.creditedMass,null);
  assert.equal(saved[0].snapshot.officialReportAllowed,false);
  assert.equal(saved[0].snapshot.act.sites.length,2);
  assert.deepEqual(saved[0].snapshot.act.sites.map(site=>site.rows.length),[4,3]);
  const storedRows=saved[0].snapshot.act.sites.flatMap(site=>site.rows);
  assert.deepEqual(storedRows.map(row=>row.id),rows.map(row=>row.id));
  assert.equal(sumMilli(storedRows.map(row=>row.acceptedKg)),10000000n);
  assert.equal(sumMilli(storedRows.map(row=>row.productKg)),8020529n);
  await page.reload();await tab('Утилизация');
  const actCard=area.locator('.mx-act-register-card').filter({hasText:act.actNumber});
  await actCard.locator('summary').click();
  await actCard.getByRole('button',{name:'Архивировать акт',exact:true}).click();
  await button('Подтвердить архивирование').click();
  const actArchive=area.locator('details.mx-accounting-archive');
  await actArchive.getByText('Архив удалённых актов (1)',{exact:true}).waitFor();
  await actArchive.locator(':scope > summary').click();
  const archivedAct=actArchive.locator('.mx-compact-registry-card');
  await archivedAct.waitFor();
  assert.equal(await archivedAct.locator(':scope > input[type=checkbox]').count(),1);
  assert.equal(await archivedAct.locator(':scope > .mx-nom-card-actions').getByRole('button',{name:'Восстановить акт'}).count(),1);
  await actArchive.getByLabel('Выбрать архивные акты').check();
  await actArchive.getByRole('button',{name:'Восстановить выбранные акты'}).click();
  await button('Подтвердить восстановление').click();
  await area.getByText('Архив удалённых актов (0)',{exact:true}).waitFor();
  const foreign=await open(browser,'ООО Независимая утилизация',profiles.mixed);
  const foreignRead=await foreign.page.evaluate(async id=>{
   const response=await fetch('/api/act-intake?scenario=training&year=2026&id='+id+'&version=1&format=json');
   return response.status;
  },first.body.id);
  assert.equal(foreignRead,404);
  await foreign.page.close();
  await page.close();
 }finally{await browser.close();await pool.end();}
});

test('Complex calculation register, nomenclature cleanup and compact document controls',{timeout:90000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,nav,button,tab,go,state}=await open(browser,'ООО Комплекс расчёта',profiles.mixed);
  const api=(path,method='GET',data,year=2026)=>page.evaluate(async({path,method,data,year})=>{
   const response=await fetch('/api/'+path+(path.includes('?')?'&':'?')+'scenario=training&year='+year,
    {method,...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
   return {status:response.status,body:await response.json()};
  },{path,method,data,year});
  await tab('Номенклатура');
  await button('Добавить позицию').click();
  const form=area.locator('.mx-nom-compact-form');
  await form.locator('[name=name]').fill(blanket);
  const lookup=area.locator('.mx-nom-form-lookup');await lookup.locator('summary').click();
  await lookup.locator('input[type=search]').fill('13.92.11.110');
  await lookup.getByRole('button',{name:'Найти в справочнике'}).click();
  const check=lookup.getByRole('checkbox').first();await check.check();
  assert.equal(await form.locator('[name=code]').inputValue(),'13.92.11.110');
  await check.uncheck();assert.equal(await form.locator('[name=code]').inputValue(),'');
  await check.check();
  const packaging=form.locator('.mx-nom-packaging');
  await packaging.locator('summary').click();
  await packaging.getByRole('button',{name:'Добавить упаковку',exact:true}).click();
  await packaging.getByLabel('Поиск упаковки по ПП № 2414').fill('PETE 33');
  const material=packaging.getByLabel('Материал и группа по ПП № 2414');
  assert.equal(await material.locator('option').count(),2);
  await material.selectOption({index:1});
  await packaging.getByText('PET или PETE · 01 или 1',{exact:true}).waitFor();
  await packaging.getByLabel('Обозначение по перечню').selectOption({index:1});
  await packaging.getByText('Дополнительная маркировка (необязательно)',{exact:true}).click();
  await packaging.getByLabel('Маркировка на упаковке',{exact:true}).fill('PET 01');
  await packaging.getByRole('button',{name:'Сохранить упаковку'}).click();
  await button('Сохранить позицию').click();await page.getByText('Позиция сохранена.').waitFor();
  const position=(await state()).nomenclature[0];
  assert.equal((await state()).state.operations.length,0);
  assert.equal(position.details.packaging[0].group,33);
  await area.locator('.mx-nomenclature-card summary').getByText(/Упаковка: Группа N 33 «Упаковка из полиэтилентерефталата бесцветная и голубая»/).waitFor();
  await area.locator('.mx-nom-total summary').click();await area.locator('.mx-nom-total').getByRole('button',{name:new RegExp('13.92.11.110')}).waitFor();
  const duplicate=await api('nomenclature','PUT',{name:blanket,code:'13.92.11.110',type:'production',version:0});
  assert.equal(duplicate.status,409);
  const unused=await api('nomenclature','PUT',{name:'Независимая позиция для очистки',code:'17.23.13.140',type:'production',version:0});
  assert.equal(unused.status,201);
  await page.reload();await tab('Номенклатура');
  await area.getByRole('searchbox').first().fill('Независимая позиция');
  assert.equal(await area.locator('.mx-nomenclature-card').count(),1);
  await area.locator('.mx-nomenclature-card').getByRole('button',{name:'Архивировать позицию'}).click();
  await button('Подтвердить архивирование').click();
  const archive=area.locator('.mx-nom-archive');await archive.waitFor();await archive.locator(':scope > summary').click();
  await archive.getByRole('button',{name:'Очистить архив'}).click();
  await area.locator('.mx-registry-confirm').getByRole('button',{name:'Подтвердить очистку',exact:true}).click();
  await archive.waitFor({state:'hidden'});
  assert.equal((await state()).nomenclature.length,1);
  await tab('Документы');await button('Загрузка').click();
  await area.getByLabel('Первичный документ').setInputFiles({name:'Накладная комплекс.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n% complex fixture\n%%EOF')});
  await button('Сохранить документы').click();await page.getByText('Сохранено документов: 1.').waitFor();
  await button('Реестр документов').click();
  const registry=area.locator('.mx-doc-registry-reference');await registry.waitFor();
  assert.equal(await area.locator('.mx-doc-archive').count(),0);
  const original=page.waitForEvent('download');await registry.getByRole('link',{name:'Скачать оригинал Накладная комплекс.pdf'}).click();
  assert.equal((await original).suggestedFilename(),'Накладная комплекс.pdf');
  await area.getByLabel('Вид реестра').selectOption('Таблица');
  await area.getByRole('row').filter({hasText:'Накладная комплекс.pdf'}).waitFor();
  await area.getByLabel('Выбрать Накладная комплекс.pdf').check();
  await button('Редактировать выбранные').waitFor();await button('Удалить выбранные').waitFor();
  const navGeometry=()=>nav.locator('button').evaluateAll(elements=>elements.map(e=>{const r=e.getBoundingClientRect();return [r.width,r.height];}));
  const documentGeometry=await navGeometry();await tab('Поставки');assert.deepEqual(await navGeometry(),documentGeometry);
  await area.getByRole('button',{name:/^＋ Добавить(?: операцию)?$/}).click();
  await area.getByLabel('Сохранённая позиция').selectOption(position.id);
  for(const [key,value] of Object.entries({date:'2026-03-02',quantity:'1000',reference:'Расчёт комплекс № 1'}))await area.locator('input[name='+key+']').fill(value);
  await button(/^Сохранить (?:операцию|запись)$/).click();await page.getByText('Операция сохранена.').waitFor();
  const calculated=await state();
  assert.equal(calculated.calculation.requiredKg,300);
  assert.ok(BigInt(calculated.calculation.feeKopecks)>0n);
  await go('calculation');
  const card=area.locator('.mx-calc-position');assert.equal(await card.count(),1);
  assert.equal(await card.getAttribute('open'),null);
  await area.locator('.mx-calc-category').first().locator(':scope > summary').click();
  await card.locator(':scope > summary').click();
  await card.getByRole('link',{name:'ПП № 2414'}).waitFor();
  await card.getByText('30 %',{exact:true}).waitFor();
  assert.ok(calculated.calculation.positions[0].feeMassKg);
  await button('Экосбор').click();
  await area.locator('.mx-calc-category').first().locator(':scope > summary').click();
  await card.locator(':scope > summary').click();
  await card.getByText('Масса для уплаты экосбора',{exact:true}).waitFor();
  for(const width of [390,777,1366]){
   await page.setViewportSize({width,height:900});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Calculation fits '+width);
   if(process.env.MIRLEX_SCREENSHOTS)await page.screenshot({path:join(process.env.MIRLEX_SCREENSHOTS,'calculation-'+width+'.png'),fullPage:true});
  }
  await button('Сохранить версию').click();await page.getByText('Версия расчёта сохранена.').waitFor();
  const saved=await api('calculation?version=1');
  assert.equal(saved.status,200);assert.equal(saved.body.calculation.feeKopecks,calculated.calculation.feeKopecks);
  assert.equal((await api('calculation?version=1','GET',undefined,2027)).status,404);
  assert.equal((await state()).history.length,0);assert.equal((await state()).calculationHistory.length,1);
  const exportFile=page.waitForEvent('download');await area.locator('.mx-calc-toolbar').getByRole('link',{name:'Скачать Excel'}).click();
  assert.match((await exportFile).suggestedFilename(),/mirlex-calculation-2026\.xlsx/);
  const change=await state();const row=change.nomenclature.find(item=>item.id===position.id);
  const archived=await api('nomenclature','PUT',{action:'archive',items:[{id:row.id,version:row.version}]});
  assert.equal(archived.status,200);
  const blocked=await api('nomenclature','PUT',{action:'purge',items:[{id:row.id,version:row.version+1}]});
  assert.equal(blocked.status,409);assert.equal(blocked.body.reason,'NOMENCLATURE_LINKED');
  await page.reload();await go('calculation');await area.locator('.mx-calc-category').first().locator(':scope > summary').click();await area.locator('.mx-calc-position > summary').click();
  await button('Открыть исходные операции').click();await area.getByRole('heading',{name:'Операции из выбранного источника'}).waitFor();
  assert.equal((await state()).state.operations.length,1);
  // A stale client cannot save a different calculation, and the original saved
  // revision remains unchanged after a journal correction.
  const before=await state(),operation=before.state.operations[0];
  const corrected=await api('operation','PUT',{...operation,quantity:'2000',version:before.state.version});
  assert.equal(corrected.status,200,JSON.stringify(corrected.body));
  const stale=await api('calculation','POST',{version:1,digest:before.calculationDigest});
  assert.equal(stale.status,409);
  await page.reload();await go('calculation');
  assert.equal((await state()).calculation.requiredKg,600);
  await button('Сохранить версию').click();await page.getByText('Версия расчёта сохранена.').waitFor();
  assert.equal((await state()).calculationHistory.length,2);
  assert.deepEqual((await api('calculation?version=1')).body,saved.body);
  const second=await api('calculation?version=2');assert.equal(second.body.calculation.requiredKg,600);
  const other=await open(browser,'ООО Другая организация расчёт',profiles.mixed);
  const foreign=await other.page.evaluate(async()=> (await fetch('/api/calculation?scenario=training&year=2026&version=1')).status);
  assert.equal(foreign,404);await other.page.close();
  await go('reports');assert.equal(await area.getByText('MIRLEX_CALCULATION',{exact:true}).count(),0);
 }finally{await browser.close();}
});

test('Approved calculation layout: groups, disclosure, rates and payment balance',{timeout:60000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,button,go,state}=await open(browser,'ООО Расчёт интерфейс',profiles.mixed);
  const entry=async(type,code,name,reference,quantity)=>{
   const version=(await state()).state.version;
   const reply=await page.evaluate(async data=>{
    const response=await fetch('/api/operation?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
    return {status:response.status,body:await response.json()};
   },{type,code,name,date:'2026-03-01',reference,quantity,version});
   assert.equal(reply.status,200,JSON.stringify(reply.body));
  };
  await entry('production','13.92.11.110',blanket,'Выпуск А','1000');
  await entry('production','13.92.11.120','Пледы дорожные','Выпуск Б','2000');
  await entry('packaging','16.24.11.110','Поддоны деревянные','Выпуск упаковки','2000');
  await entry('payment','','Платёж','Платёж № 1','10');
  const model=await state();
  assert.ok(model.calculation.positions.length>=3);
  assert.ok(model.calculation.feeKopecks);
  await page.reload();await go('calculation');
  const categories=area.locator('.mx-calc-totals > details');
  assert.equal(await categories.count(),2);
  const goods=categories.nth(0),pack=categories.nth(1);
  assert.equal(await goods.getAttribute('open'),null);
  assert.equal(await pack.getAttribute('open'),null);
  await goods.locator(':scope > summary').click();
  await pack.locator(':scope > summary').click();
  assert.equal(await goods.locator('.mx-calc-position').count(),1);
  assert.equal(await pack.locator('.mx-calc-position').count(),1);
  const goodsGroup=goods.locator('.mx-calc-position');
  await goodsGroup.locator(':scope > summary').click();
  await goodsGroup.getByText('Номенклатура (2)',{exact:true}).click();
  await goodsGroup.locator('.mx-calc-source').getByText('Пледы дорожные',{exact:true}).waitFor();
  await goodsGroup.locator('.mx-calc-source').getByText(blanket,{exact:true}).waitFor();
  await goods.getByText('Общая масса',{exact:true}).click();
  await goods.getByRole('button',{name:'РОП-Учёт → Журнал',exact:true}).first().waitFor();
  await goods.getByRole('button',{name:'Посмотреть сумму экосбора'}).click();
  await goods.locator(':scope > summary').click();
  await pack.locator(':scope > summary').click();
  await pack.locator('.mx-calc-position > summary').click();
  const group=model.calculation.positions.find(p=>p.groupType!=='product');
  const norm=pack.locator('.mx-calc-field').filter({has:page.getByText('Норматив утилизации',{exact:true})});
  await norm.getByText('75 %',{exact:true}).waitFor();
  await norm.getByRole('link',{name:/451-ФЗ/}).waitFor();
  await pack.locator('.mx-calc-rate-history > summary').click();
  await pack.getByText('2027 год',{exact:true}).waitFor();
  assert.match(await pack.locator('.mx-calc-current-year').innerText(),new RegExp(String(model.calculationBaseRates[group.group][2026]).replace(/(\d)(?=(\d{3})+$)/g,'$1\\s?')));
  await pack.getByRole('link',{name:'ПП № 1041'}).first().waitFor();
  const payment=area.locator('.mx-calc-payment');
  await payment.locator(':scope > summary').click();
  await payment.getByText('Платежи без сверки с источником',{exact:true}).click();
  await payment.getByText('Платёж № 1',{exact:true}).waitFor();
  await payment.locator('.mx-calc-source').getByText(/10,00/).waitFor();
  await area.locator('.mx-calc-toolbar').getByRole('link',{name:'Скачать Excel'}).waitFor();
  await button('Сохранить версию').waitFor();
  for(const width of [390,777,1366]){
   await page.setViewportSize({width,height:900});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Calculation fits '+width);
   if(process.env.MIRLEX_SCREENSHOTS)await area.screenshot({path:join(process.env.MIRLEX_SCREENSHOTS,'approved-fee-'+width+'.png')});
  }
  assert.equal(await button('Нормативная база').count(),0);
  await button('Утилизация').click();
  assert.equal(await goods.getAttribute('open'),null);
  assert.deepEqual((await state()).calculation,model.calculation);
 }finally{await browser.close();}
});

test('Manual acceptance fixes: local validation, compact calendar, catalogue search and linked persistence',{timeout:90000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,button,tab,state,go}=await open(browser,'ООО Приёмочные исправления',profiles.mixed);
  await tab('Номенклатура');await button('Добавить позицию').click();
  const nom=area.locator('.mx-nom-compact-form');
  await button('Сохранить позицию').click();
  assert.ok(await nom.locator('[aria-invalid=true]').count());
  await nom.locator('[name=name]').fill(blanket);
  await nom.locator('[name=code]').fill('13.92.11.110');
  await nom.locator('[name=unitMassKg]').fill('0.125');
  const packagePanel=nom.locator('.mx-nom-packaging');
  await packagePanel.locator('summary').first().click();await button('Добавить упаковку').click();
  await packagePanel.getByLabel('Поиск упаковки по ПП № 2414').fill('01 PETE 33');
  const material=packagePanel.getByLabel('Материал и группа по ПП № 2414');
  assert.equal(await material.locator('option').count(),2);
  await material.selectOption({index:1});
  await packagePanel.getByLabel('Обозначение по перечню').selectOption({index:1});
  await button('Сохранить упаковку').click();await button('Сохранить позицию').click();
  await page.getByText('Позиция сохранена.').waitFor();
  const position=(await state()).nomenclature[0];
  assert.equal((await state()).state.operations.length,0);
  await tab('Документы');await button('Загрузка').click();
  await area.getByLabel('Первичный документ').setInputFiles({name:'УПД приёмка.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n% acceptance fixture\n%%EOF')});
  await button('Сохранить документы').click();await page.getByText('Сохранено документов: 1.').waitFor();
  await button('Реестр документов').click();await button('Изменить документ').click();
  const edit=area.locator('.mx-doc-edit-form');
  await edit.locator('[name=number]').fill('УПД-101');
  await edit.locator('[name=kind]').selectOption('delivery');
  await page.setViewportSize({width:390,height:844});
  const calendar=edit.locator('.mx-accounting-calendar-popup');
  await calendar.locator('summary').click();
  const bounds=await calendar.locator('.mx-calendar-compact-panel').boundingBox();
  assert.ok(bounds.width<=300&&bounds.x>=0&&bounds.x+bounds.width<=390+1);
  await calendar.getByPlaceholder('ДД.ММ.ГГГГ').fill('01.03.2026');
  await calendar.getByRole('button',{name:'Применить дату'}).click();
  await button('Сохранить реквизиты').click();await page.getByText('Обработано документов: 1.').waitFor();
  const original=(await state()).documentRegistry[0];
  assert.equal(original.number,'УПД-101');assert.equal(original.date,'2026-03-01');
  await page.setViewportSize({width:1100,height:850});
  await tab('Поставки');await area.getByRole('button',{name:/^＋ Добавить(?: операцию)?$/}).click();
  const supply=area.locator('.mx-journal-editor');
  await button('Сохранить операцию').click();
  assert.ok(await supply.locator('[aria-invalid=true]').count());
  const lookup=supply.locator('.mx-catalog-search');await lookup.locator('..').locator('summary').click();
  await lookup.getByRole('searchbox').fill('13.92.11.110');await lookup.getByRole('button',{name:'Найти в справочнике'}).click();
  await lookup.getByRole('checkbox').first().check();
  assert.equal((await state()).state.operations.length,0);
  await supply.getByLabel('Сохранённая позиция').selectOption(position.id);
  await supply.getByLabel('Количество единиц').fill('8000');
  assert.equal(await supply.locator('[name=quantity]').inputValue(),'1000');
  await supply.getByText(/Упаковка: Полиэтилентерефталат/).waitFor();
  await supply.getByRole('button',{name:/Добавить упаковку: Полиэтилентерефталат/}).click();
  const draft=supply.getByRole('group',{name:'Упаковка'});
  assert.notEqual(await draft.getByLabel('Материал и группа по ПП № 2414').inputValue(),'');
  await draft.getByRole('button',{name:/Отмена/}).click();
  await supply.locator('[name=documentId]').selectOption(original.id);
  await button('Снять привязку документа').click();assert.equal(await supply.locator('[name=documentId]').inputValue(),'');
  await supply.locator('[name=documentId]').selectOption(original.id);
  await supply.locator('[name=date]').fill('2026-03-02');
  await button('Сохранить операцию').click();await page.getByText('Операция сохранена.').waitFor();
  const result=await state();
  assert.equal(result.state.operations.length,1);assert.equal(result.state.operations[0].quantity,'1000');assert.equal(result.state.operations[0].documentId,original.id);
  await tab('Журнал');assert.equal((await state()).state.operations.length,1);
  await tab('Платежи');await button('Ручной ввод').click();
  await area.getByLabel('Назначение платежа').fill('Экологический сбор');
  await area.locator('[name=date]').fill('2026-04-04');
  await area.locator('[name=reference]').fill('ПП-1');
  await area.locator('[name=quantity]').fill('100,25');
  await button('Сохранить операцию').click();await page.getByText('Операция сохранена.').waitFor();
  await area.locator('.mx-registry-entry summary').click();
  await area.getByText('Платёж внесён в журнал. Для проверенного остатка требуется сопоставление с платёжным источником; отдельное ручное подтверждение не предусмотрено.',{exact:true}).waitFor();
  await tab('Журнал');assert.equal((await state()).state.operations.length,2);
  await tab('Документы');await button('Реестр документов').click();
  // Linked original is protected. A second unlinked original can be cleared without deleting its bytes.
  await button('Загрузка').click();
  await area.getByLabel('Первичный документ').setInputFiles({name:'Лишний.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n% unused fixture\n%%EOF')});
  await button('Сохранить документы').click();await page.getByText('Сохранено документов: 1.').waitFor();
  await button('Реестр документов').click();
  const extra=area.locator('.mx-doc-registry-reference').filter({hasText:'Лишний.pdf'});
  await extra.getByRole('button',{name:'Архивировать документ'}).click();
  await area.locator('.mx-registry-confirm').getByRole('button',{name:'Подтвердить архивирование',exact:true}).click();
  const archive=area.locator('.mx-doc-archive');await archive.waitFor();await archive.locator('summary').first().click();
  await archive.getByRole('button',{name:'Очистить архив'}).click();
  await area.locator('.mx-registry-confirm').getByRole('button',{name:'Подтвердить очистку',exact:true}).click();
  await archive.waitFor({state:'hidden'});
  let hidden=(await state()).documentRegistry.find(doc=>doc.fileName==='Лишний.pdf');
  assert.equal(hidden.cleared,true);assert.equal(hidden.archived,true);
  await area.getByText('История скрытых документов',{exact:true}).click();
  const history=area.getByText('История скрытых документов',{exact:true}).locator('..');
  const retained=history.locator('article').filter({hasText:'Лишний.pdf'});
  const retainedDownload=page.waitForEvent('download');await retained.getByRole('link',{name:'Скачать оригинал'}).click();assert.equal((await retainedDownload).suggestedFilename(),'Лишний.pdf');
  await retained.getByRole('button',{name:'Восстановить документ'}).click();
  await area.locator('.mx-registry-confirm').getByRole('button',{name:'Подтвердить восстановление',exact:true}).click();
  await page.getByText('Обработано документов: 1.').waitFor();
  hidden=(await state()).documentRegistry.find(doc=>doc.fileName==='Лишний.pdf');assert.equal(hidden.archived,false);assert.equal(hidden.cleared,false);
  assert.equal((await state()).documentRegistry.find(doc=>doc.id===original.id).archived,false);
  await go('calculation');assert.equal(await button('Нормативная база').count(),0);
  // A shared classification code is not an identity link; the original linked row remains protected.
  const call=(data)=>page.evaluate(async data=>{const response=await fetch('/api/nomenclature?scenario=training&year=2026',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});return {status:response.status,body:await response.json()};},data);
  assert.equal((await call({name:'Другая позиция',code:position.code,type:position.type,version:0})).status,201);
  const independent=(await state()).nomenclature.find(item=>item.name==='Другая позиция');
  assert.equal((await call({action:'archive',items:[{id:independent.id,version:independent.version}]})).status,200);
  assert.equal((await call({action:'purge',items:[{id:independent.id,version:independent.version+1}]})).status,200);
  assert.equal((await call({action:'archive',items:[{id:position.id,version:position.version}]})).status,200);
  assert.equal((await call({action:'purge',items:[{id:position.id,version:position.version+1}]})).status,409);
 }finally{await browser.close();}
});

test('Calculation 2027: period, full packaging norm, coefficient and Excel download',{timeout:60000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,button,go}=await open(browser,'ООО Приёмка расчёта 2027',profiles.mixed);
  await page.locator('#period').selectOption('2027');
  const model=()=>page.evaluate(async()=>await (await fetch('/api/state?scenario=training&year=2027')).json());
  await page.waitForFunction(()=>document.querySelector('#period').value==='2027'&&!document.querySelector('#period').disabled);
  const api=async data=>{
   const version=(await model()).state.version;
   const reply=await page.evaluate(async data=>{
    const response=await fetch('/api/operation?scenario=training&year=2027',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
    return {status:response.status,body:await response.json()};
   },{...data,version});
   assert.equal(reply.status,200,JSON.stringify(reply.body));
  };
  await api({type:'eaeu',code:'',packagingMark:'PET/1',packagingGroup:33,name:'Полиэтилентерефталат',date:'2027-03-01',reference:'Поставка ПЭТ',quantity:'1000'});
  const data=await model();
  await page.reload();await go('calculation');
  if(data.calculation.asOf<'2027-03-01'){
   assert.equal(data.calculation.feeKopecks,null);
   await area.getByText(/Запланировано: товары 0 кг, упаковка 1.?000 кг/).waitFor();
   return;
  }
  assert.equal(data.calculation.positions[0].group,33);
  assert.equal(data.calculation.positions[0].normPercent,100);
  assert.equal(data.calculation.positions[0].baseRubPerTonne,4965);
  assert.equal(data.calculation.positions[0].coefficient,2);
  assert.equal(data.calculation.feeKopecks,'993000');
  await button('Экосбор').click();
  const pack=area.locator('.mx-calc-totals > details').nth(1);
  await pack.locator(':scope > summary').click();
  const group=pack.locator('.mx-calc-position');
  await group.locator(':scope > summary').click();
  await group.getByText('Упаковка из полиэтилентерефталата бесцветная и голубая',{exact:true}).first().waitFor();
  const norm=group.locator('.mx-calc-field').filter({has:page.getByText('Норматив утилизации',{exact:true})});
  await norm.getByText('100 %',{exact:true}).waitFor();
  await norm.getByRole('link',{name:/89-ФЗ/}).waitFor();
  const coeff=group.locator('.mx-calc-field').filter({has:page.getByText('Повышающий коэффициент',{exact:true})});
  await coeff.getByText('2',{exact:true}).waitFor();
  assert.equal(await coeff.getByRole('link',{name:'ПП № 1041'}).getAttribute('href'),data.calculation.positions[0].coefficientBasis.url);
  assert.equal(await coeff.getByRole('link',{name:'ПП № 1041'}).getAttribute('target'),'_blank');
  await area.locator('.mx-calc-payment > summary').getByText(/9.930,00/).waitFor();
  assert.equal(await button('Нормативная база').count(),0);
  assert.equal(await area.locator('.mx-calc-category input:not([type=hidden])').count(),0);
  const exported=page.waitForEvent('download');await area.locator('.mx-calc-toolbar').getByRole('link',{name:'Скачать Excel'}).click();
  assert.match((await exported).suggestedFilename(),/mirlex-calculation-2027\.xlsx/);
 }finally{await browser.close();}
});

test('Supply archive compact cards preserve linked packaging, history and selection',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,button,tab,state}=await open(browser,'ООО Архив поставок',profiles.mixed);
  page.setDefaultTimeout(7000);
  const entry=async data=>{
   const version=(await state()).state.version;
   const reply=await page.evaluate(async data=>{
    const response=await fetch('/api/operation?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
    return {status:response.status,body:await response.json()};
   },{date:'2026-03-01',version,...data});
   assert.equal(reply.status,200,JSON.stringify(reply.body));
   return reply.body.state.operations.at(-1);
  };
  const goods=await entry({type:'production',code:'13.92.11.110',name:blanket,reference:'УПД Архив А',quantity:'1000'});
  const pack=await entry({type:'packaging',code:'16.24.11.110',name:'Поддоны деревянные',reference:goods.reference,quantity:'100',packagingParentId:goods.id});
  const other=await entry({type:'production',code:'13.92.11.120',name:'Пледы дорожные',reference:'УПД Архив Б',quantity:'2000'});
  const before=await state();
  await page.reload();await tab('Поставки');
  const archive=area.locator('.mx-supply-archive');
  const active=area.locator('.mx-supply-entry').filter({hasText:blanket});
  await active.getByRole('button',{name:'Архивировать',exact:true}).click();
  const confirm=button('Подтвердить архивирование');
  assert.equal(await confirm.evaluate(e=>Boolean(e.closest('dialog[open].mx-registry-confirm'))),true);
  await button('Отмена').click();
  assert.ok(!(await state()).state.operations.some(op=>op.archived));
  await active.getByRole('button',{name:'Архивировать',exact:true}).click();
  await confirm.click();
  await archive.locator(':scope > summary').filter({hasText:/\(1\)/}).waitFor();
  let model=await state();
  assert.deepEqual(model.state.operations.filter(op=>op.archived).map(op=>op.id).sort(),[goods.id,pack.id].sort());
  assert.notEqual(model.calculation.feeKopecks,before.calculation.feeKopecks);
  await archive.locator(':scope > summary').click();
  const card=archive.locator('.mx-supply-entry');
  assert.equal(await card.count(),1);
  assert.equal(await card.locator(':scope > input[type=checkbox]').count(),1);
  assert.equal(await card.locator(':scope > .mx-nom-card-actions').count(),1);
  assert.ok(await card.evaluate(e=>e.classList.contains('mx-compact-registry-card')));
  assert.equal(await card.locator('details').first().getAttribute('open'),null);
  const summary=card.locator(':scope > details > summary');
  assert.match(await summary.innerText(),/01\.03\.2026/);
  assert.match(await summary.innerText(),/Упаковка: 100 кг/);
  assert.equal(await card.getByRole('button',{name:'Восстановить',exact:true}).count(),1);
  assert.equal(await card.getByRole('button',{name:'Изменить',exact:true}).count(),0);
  assert.equal(await card.getByRole('button',{name:'Архивировать',exact:true}).count(),0);
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:900});
   const box=await card.boundingBox(),workspace=await area.boundingBox();
   assert.ok(box.x>=workspace.x&&box.x+box.width<=workspace.x+workspace.width+1);
   await summary.click();
   await card.getByText('Первичный документ: УПД Архив А',{exact:true}).waitFor();
   await card.getByText(/Поддоны деревянные.*100 кг/).waitFor();
   assert.equal(await card.getByRole('button',{name:'История изменений'}).isVisible(),true);
   assert.ok(await card.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
   if(process.env.MIRLEX_SCREENSHOTS&&width===390)await card.screenshot({path:join(process.env.MIRLEX_SCREENSHOTS,'supply-archive-expanded-390.png')});
   await summary.click();
   if(process.env.MIRLEX_SCREENSHOTS&&width!==320){
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({path:join(process.env.MIRLEX_SCREENSHOTS,'supply-archive-'+width+'.png')});
   }
  }
  await summary.click();
  await card.getByRole('button',{name:'История изменений'}).click();
  await button('Закрыть историю').waitFor();
  assert.ok(await area.getByRole('cell',{name:'Архив',exact:true}).count());
  await button('Закрыть историю').click();
  await card.getByRole('button',{name:'Восстановить',exact:true}).click();
  await button('Подтвердить восстановление').click();
  await archive.locator(':scope > summary').filter({hasText:/\(0\)/}).waitFor();
  assert.equal((await state()).calculation.feeKopecks,before.calculation.feeKopecks);
  // Archive both independent roots and restore via bulk selection.
  await area.getByLabel('Выбрать все',{exact:true}).check();
  await button('Архивировать выбранные').click();await confirm.click();
  await archive.locator(':scope > summary').filter({hasText:/\(2\)/}).waitFor();
  if(await archive.getAttribute('open')===null)await archive.locator(':scope > summary').click();
  assert.equal(await archive.locator('.mx-supply-entry').count(),2);
  await archive.getByLabel('Выбрать все архивные записи').check();
  assert.equal(await archive.locator('.mx-nom-selection > button').count(),3);
  assert.equal(await archive.locator('.mx-compact-registry-card > input:checked').count(),2);
  if(process.env.MIRLEX_SCREENSHOTS)await archive.screenshot({path:join(process.env.MIRLEX_SCREENSHOTS,'supply-archive-selected.png')});
  await archive.getByRole('button',{name:'Восстановить выбранные'}).click();
  await button('Подтвердить восстановление').click();
  await archive.locator(':scope > summary').filter({hasText:/\(0\)/}).waitFor();
  await page.reload();await tab('Поставки');
  model=await state();
  assert.equal(model.calculation.feeKopecks,before.calculation.feeKopecks);
  assert.deepEqual(model.state.operations.map(op=>[op.id,op.quantity,op.packagingParentId,Boolean(op.archived)]),
   before.state.operations.map(op=>[op.id,op.quantity,op.packagingParentId,Boolean(op.archived)]));
  assert.equal(model.state.operations.find(op=>op.id===other.id).quantity,'2000');
  // Clearing an archive removes its cards, not the operation or its history.
  await active.getByRole('button',{name:'Архивировать',exact:true}).click();
  await confirm.click();
  await archive.locator(':scope > summary').filter({hasText:/\(1\)/}).waitFor();
  if(await archive.getAttribute('open')===null)await archive.locator(':scope > summary').click();
  const archivedModel=await state();
  const erase=card.getByRole('button',{name:'Удалить из архива',exact:true});
  await erase.click();
  await page.keyboard.press('Escape');
  assert.equal((await state()).state.version,archivedModel.state.version);
  await erase.click();await button('Подтвердить очистку').click();
  await archive.locator(':scope > summary').filter({hasText:/\(0\)/}).waitFor();
  model=await state();
  assert.equal(model.calculation.feeKopecks,archivedModel.calculation.feeKopecks);
  assert.equal(model.state.operations.length,before.state.operations.length);
  assert.ok(model.state.operations.find(op=>op.id===goods.id).archiveCleared);
  assert.ok(model.state.operations.find(op=>op.id===pack.id).archiveCleared);
  assert.ok(!model.state.operations.find(op=>op.id===other.id).archived);
  const history=await page.evaluate(async id=>(await (await fetch('/api/operation-history?scenario=training&year=2026&id='+id)).json()).history,goods.id);
  assert.ok(history.some(item=>item.snapshot.archiveCleared));
  const invalid=await page.evaluate(async data=>(await fetch('/api/journal-status?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(data)})).status,{version:model.state.version,action:'hide-archived',ids:[other.id]});
  assert.equal(invalid,409);
  assert.equal((await state()).state.version,model.state.version);
  const otherCard=area.locator('.mx-supply-entry').filter({hasText:'Пледы дорожные'});
  await otherCard.getByRole('button',{name:'Архивировать',exact:true}).click();await confirm.click();
  await archive.locator(':scope > summary').filter({hasText:/\(1\)/}).waitFor();
  if(await archive.getAttribute('open')===null)await archive.locator(':scope > summary').click();
  await archive.getByLabel('Выбрать все архивные записи').check();
  await archive.getByRole('button',{name:'Удалить выбранные из архива'}).click();await button('Подтвердить очистку').click();
  await archive.locator(':scope > summary').filter({hasText:/\(0\)/}).waitFor();
  // Restore from the historical journal, then verify the clear-all control.
  const restore=await page.evaluate(async data=>(await fetch('/api/journal-status?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(data)})).status,{version:(await state()).state.version,action:'restore',ids:[goods.id,pack.id,other.id]});
  assert.equal(restore,200);
  await page.reload();await tab('Поставки');
  await area.getByLabel('Выбрать все',{exact:true}).check();
  await button('Архивировать выбранные').click();await confirm.click();
  await archive.locator(':scope > summary').filter({hasText:/\(2\)/}).waitFor();
  if(await archive.getAttribute('open')===null)await archive.locator(':scope > summary').click();
  await archive.getByRole('button',{name:'Очистить архив'}).click();await button('Подтвердить очистку').click();
  await archive.locator(':scope > summary').filter({hasText:/\(0\)/}).waitFor();
  await page.reload();await tab('Поставки');
  await archive.locator(':scope > summary').filter({hasText:/\(0\)/}).waitFor();
  model=await state();
  assert.ok(model.state.operations.every(op=>op.archived&&op.archiveCleared));
  assert.deepEqual(model.state.operations.map(op=>[op.id,op.quantity,op.packagingParentId]),before.state.operations.map(op=>[op.id,op.quantity,op.packagingParentId]));
  t.diagnostic('Individual and bulk archive/restore/clear; history, linked packaging, fee, active row guard and 4 viewport widths verified');
 }finally{await browser.close();}
});

test('Shared cabinet fields, filters and compact calendar use one geometry',{timeout:90000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,tab,button,go,state}=await open(browser,'ООО Единые поля',profiles.mixed);
  page.setDefaultTimeout(7000);
  const screens=[];
  const validate=async label=>{
   for(const width of [390,777,1366]){
    await page.setViewportSize({width,height:900});
    const defects=await area.evaluate(root=>{
     const visible=e=>e.getClientRects().length&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0;
     return [...root.querySelectorAll('select:not([multiple]):not([size]),input[type=search],input.mx-date-text')].filter(visible).flatMap(e=>{
      const r=e.getBoundingClientRect(),s=getComputedStyle(e);
      const issues=[];
      if(r.height>41||r.height<27)issues.push('height='+r.height);
      if(r.left< -1||r.right>innerWidth+1)issues.push('overflow='+r.right);
      if(e.tagName==='SELECT'&&CSS.supports('appearance:base-select')&&(s.display!=='flex'||s.whiteSpace!=='nowrap'))issues.push('picker layout='+s.display);
      return issues.length?[{name:e.name||e.getAttribute('aria-label')||e.placeholder,issues}]:[];
     });
    });
    assert.deepEqual(defects,[],label+' @ '+width);
    if(process.env.MIRLEX_SCREENSHOTS&&width===390&&['Документы: загрузка','Документы: реквизиты','Поставки: форма','Номенклатура: форма'].includes(label))
     await page.screenshot({path:join(process.env.MIRLEX_SCREENSHOTS,label.replace(': ','-')+'-390.png'),fullPage:true});
   }
   screens.push(label);
  };
  await go('organization');await validate('Организация');
  await go('accounting');await tab('Номенклатура');await validate('Номенклатура');
  await button('Добавить позицию').click();await validate('Номенклатура: форма');
  await tab('Документы');await button('Загрузка').click();await validate('Документы: загрузка');
  const select=area.locator('select[name=uploadKind]');
  await select.selectOption('delivery');assert.equal(await select.inputValue(),'delivery');
  await area.getByLabel('Первичный документ').setInputFiles({name:'УПД единые поля.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n% form UI fixture\n%%EOF')});
  const queue=area.locator('.mx-doc-upload-row');
  await queue.getByText('Реквизиты документа',{exact:true}).click();
  await validate('Документы: реквизиты');
  await page.setViewportSize({width:390,height:900});
  const calendar=queue.locator('.mx-accounting-calendar-popup');
  await calendar.locator('summary').click();
  const panel=calendar.locator('.mx-calendar-compact-panel');await panel.waitFor();
  const rect=await panel.boundingBox();assert.ok(rect.width<=300&&rect.x>=0&&rect.x+rect.width<=391&&rect.y>=0&&rect.y+rect.height<=901);
  await panel.getByPlaceholder('ДД.ММ.ГГГГ').fill('01.03.2026');
  await panel.getByRole('button',{name:'Применить дату'}).click();
  assert.equal(await queue.locator('input[name=date]').inputValue(),'2026-03-01');
  await button('Сохранить документы').click();await page.getByText('Сохранено документов: 1.').waitFor();
  assert.equal((await state()).documentRegistry[0].date,'2026-03-01');
  await button('Реестр документов').click();await validate('Документы: фильтры');
  await button('Договоры').click();await button('Добавить договор').click();await validate('Договоры: форма');
  const dates=area.locator('.mx-accounting-calendar-popup');
  await dates.nth(0).locator('summary').click();
  await dates.nth(1).locator('summary').click();
  assert.equal(await area.locator('.mx-accounting-calendar-popup[open]').count(),1);
  await page.keyboard.press('Escape');
  assert.equal(await area.locator('.mx-accounting-calendar-popup[open]').count(),0);
  for(const name of ['Поставки','Экспорт','Вторсырьё','Утилизация','Платежи','Журнал']){
   await tab(name);await validate(name+': фильтры');
   if(['Экспорт','Платежи','Утилизация'].includes(name))await button('Ручной ввод').click();
   else {
    const add=area.getByRole('button',{name:/^(＋ Добавить(?: операцию)?|Добавить запись)$/});
    if(await add.count())await add.first().click();
   }
   await validate(name+': форма');
  }
  await go('calculation');await validate('Расчёт');
  await go('reports');await validate('Отчётность');
  t.diagnostic('Checked at 390/777/1366 px: '+screens.join(', '));
 }finally{await browser.close();}
});

test('Cabinet visual standard preserves shell geometry and common section rhythm',{timeout:90000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,tab,go,state}=await open(browser,'ООО Визуальный стандарт',profiles.mixed);
  const before=await state();
  const checked=[];
  for(const width of [1366,777]){
   await page.setViewportSize({width,height:900});
   await go('accounting');await tab('Номенклатура');
   const geometry=()=>page.evaluate(()=>{
    const rect=e=>{const r=e.getBoundingClientRect();return [r.x,r.width,r.height].map(n=>Math.round(n*10)/10);};
    return {root:rect(document.querySelector('#mirlex-cabinet2')).slice(0,2),
     body:rect(document.querySelector('.mx-body')).slice(0,2),
     workspace:rect(document.querySelector('#workspace')).slice(0,2),
     main:[...document.querySelectorAll('.mx-main-nav button')].map(rect)};
   });
   const baseline=await geometry();
   const validate=async label=>{
    assert.deepEqual(await geometry(),baseline,label+' shell geometry '+width);
    const defects=await area.evaluate(root=>{
     const issues=[],visible=e=>e.getClientRects().length;
     const css=e=>getComputedStyle(e);
     const heading=root.querySelector(':scope > h2,:scope > .mx-line > h2,:scope > .mx-calc-heading > h2');
     if(!heading||css(heading).fontSize!=='22px'||css(heading).fontWeight!=='500')issues.push('section heading');
     if(css(root).rowGap!=='12px')issues.push('section gap='+css(root).rowGap);
     for(const nav of root.querySelectorAll(':scope > nav.mx-pills[aria-label]')){
      if(css(nav).gap!=='4px')issues.push(nav.getAttribute('aria-label')+' gap');
      for(const b of nav.querySelectorAll('button[aria-pressed]')){
       const s=css(b);
       if(s.fontSize!=='13px'||s.fontWeight!=='400'||s.minHeight!=='34px'||s.borderRadius!=='8px')
        issues.push(b.textContent+' tab typography '+[s.fontSize,s.fontWeight,s.minHeight,s.borderRadius]);
       if(b.getAttribute('aria-pressed')==='true'&&s.backgroundColor!=='rgb(60, 179, 113)')issues.push(b.textContent+' selected color');
      }
     }
     for(const card of root.querySelectorAll(':is(.mx-nom-stats,.mx-doc-stats,.mx-supply-overview,.mx-utilization-overview) > .mx-card')){
      if(!visible(card))continue;
      const s=css(card);
      if(s.borderRadius!=='8px'||s.padding!=='12px'||s.minHeight!=='84px')issues.push('stat card '+card.textContent);
     }
     return issues;
    });
    assert.deepEqual(defects,[],label+' @ '+width);
    if(process.env.MIRLEX_SCREENSHOTS&&width===1366&&['Номенклатура','Документы','Поставки','Расчёт','Отчётность'].includes(label))
     await page.screenshot({path:join(process.env.MIRLEX_SCREENSHOTS,'standard-'+label+'.png')});
    checked.push(label+' @ '+width);
   };
   await go('organization');await validate('Организация');
   await go('overview');await validate('Обзор');
   await go('accounting');
   for(const name of all){
    await tab(name);
    if(name==='Документы')await area.getByRole('button',{name:/^Реестр документов/}).click();
    await validate(name);
   }
   await go('calculation');await validate('Расчёт');
   await go('reports');await validate('Отчётность');
   const inactive=area.locator('nav[aria-label="Подразделы отчётности"] button[aria-pressed=false]').first();
   const box=await inactive.boundingBox();await inactive.hover();
   assert.equal(await inactive.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(60, 179, 113)');
   assert.deepEqual(await inactive.boundingBox(),box);
  }
  assert.deepEqual((await state()).state.operations,before.state.operations);
  t.diagnostic('Visual standard and unchanged shell: '+checked.join(', '));
 }finally{await browser.close();}
});

// Stage 5: use the existing training profile and real PostgreSQL-backed records.
// Seed once; resizing and opening controls must not mutate accounting data.
test('Stage 5 responsive filled cabinet: 320, 390, 777, 1366 px',{timeout:150000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,tab,button,go,state}=await open(browser,'ООО Адаптивность кабинета',profiles.mixed);
  page.setDefaultTimeout(7500);
  const widths=[320,390,777,1366],checked=[],defects=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const longName='Комбинезоны мужские с нагрудниками и лямками (полукомбинезоны) производственные и профессиональные';
  const longReference='УПД № АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩ-123456789012345678901234567890 от 01.03.2026';
  const api=(path,method,data)=>page.evaluate(async({path,method,data})=>{
   const response=await fetch('/api/'+path+'?scenario=training&year=2026',{method,headers:{'content-type':'application/json'},body:JSON.stringify(data)});
   return {status:response.status,body:await response.json()};
  },{path,method,data});
  const entry=async data=>{
   const result=await api('operation','PUT',{date:'2026-03-01',version:(await state()).state.version,...data});
   assert.equal(result.status,200,JSON.stringify(result.body));return result.body.state.operations.at(-1);
  };
  const goods=await entry({type:'production',code:'14.12.12.120',name:longName,reference:longReference,quantity:'1000'});
  await entry({type:'packaging',code:'16.24.11.110',name:'Поддоны деревянные',reference:goods.reference,quantity:'100',packagingParentId:goods.id});
  const archived=await entry({type:'production',code:'13.92.11.120',name:'Пледы дорожные',reference:'Архив '+longReference,quantity:'2000'});
  await entry({type:'production',code:'13.92.11.110',name:blanket,reference:'Подтверждённая позиция для отображения расчёта',quantity:'1200'});
  await entry({type:'export',code:goods.code,name:goods.name,reference:'Вывоз '+longReference,quantity:'10',sourceOperationId:goods.id});
  await entry({type:'secondary',code:goods.code,name:goods.name,reference:'Материал '+longReference,quantity:'20',sourceOperationId:goods.id});
  await entry({type:'payment',code:'',name:'Платёж за экологический сбор',reference:longReference,quantity:'12345.67'});
  const act={actNumber:'UTL-2026-12345678901234567890',place:'Тестовый город',actDate:'2026-11-01',periodStart:'2026-10-01',periodEnd:'2026-10-31',
   executorIdentity:'Учебный утилизатор — '+longName,executorInn:'1234567890',executorOgrn:'1234567890123',executorOkved:'38.32',executorOkato:'12345678',
   executorRegisteredAddress:'Тестовый адрес',executorRepresentative:'Представитель',executorAuthority:'Устав',licenseDetailsOrNotRequired:'Учебная лицензия',
   ownInfrastructure:false,registryNumber:'demo-registry',customerIdentity:'ООО Адаптивность кабинета',customerInn:'0199999992',customerOgrn:'1260199999993',
   customerOkved:'13.92',customerOkato:'12345678',customerRegisteredAddress:'Адрес испытания',customerRepresentative:'Эколог',customerAuthority:'Учебная доверенность',customerRole:'producer',
   contractNumber:'Демо-1',contractDate:'2026-09-10',sites:[{registrySiteId:'s1',siteAddress:'Тестовая площадка',siteCadastralNumber:'1:2:3:4',siteOktmo:'12345678',rows:[
    {id:'waste-1',inputKind:'waste',inputName:'Учебный отход',inputCode:'43412004514',hazardClass:4,ropGroup:1,acceptedKg:'1000',productName:'Учебная продукция',productOkpd2:'20.16.51.110',standardDocument:'Учебное ТУ',productKg:'1000'}]}]};
  const preview=await api('act','POST',{action:'preview',act});assert.equal(preview.status,200,JSON.stringify(preview.body));
  const savedAct=await api('act','POST',{action:'save-intake',act,confirmationDigest:preview.body.confirmationDigest});assert.equal(savedAct.status,201,JSON.stringify(savedAct.body));
  await page.reload();await tab('Документы');await button('Загрузка').click();
  const filename='Накладная_1234567890123456789012345678901234567890.pdf';
  await area.getByLabel('Первичный документ').setInputFiles([
   {name:filename,mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n% responsive fixture\n%%EOF')},
   {name:'Архив_'+filename,mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n% archived responsive fixture\n%%EOF')}]);
  await button('Сохранить документы').click();await page.getByText('Сохранено документов: 2.').waitFor();
  await button('Реестр документов').click();
  await area.locator('.mx-doc-registry-reference').filter({hasText:'Архив_'+filename}).getByRole('button',{name:'Архивировать документ'}).click();
  await button('Подтвердить архивирование').click();
  await area.locator('.mx-doc-archive > summary').filter({hasText:/\(1\)/}).waitFor();
  await tab('Поставки');
  const active=area.locator('.mx-supply-entry').filter({hasText:'Пледы дорожные'});
  await active.getByRole('button',{name:'Архивировать',exact:true}).click();await button('Подтвердить архивирование').click();
  await area.locator('.mx-supply-archive > summary').filter({hasText:/\(1\)/}).waitFor();
  assert.ok((await state()).state.operations.find(op=>op.id===archived.id).archived);
  const before=await state();
  const viewport=async width=>{
   await page.setViewportSize({width,height:width<600?844:900});
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  };
  const validate=async(label,width,capture=false)=>{
   const issues=await page.locator('#mirlex-cabinet2').evaluate(root=>{
    const issues=[],limit=document.documentElement.clientWidth,box=root.getBoundingClientRect();
    if(document.documentElement.scrollWidth>limit+1)issues.push('document '+document.documentElement.scrollWidth+'/'+limit);
    if(box.right>limit+1||box.left< -1)issues.push('root '+box.right+'/'+limit);
    const visible=e=>{
     if(!e.getClientRects().length||getComputedStyle(e).visibility==='hidden'||e.getBoundingClientRect().width<=0)return false;
     for(let p=e.parentElement;p&&p!==root;p=p.parentElement)if(p.matches('details:not([open])')&&!p.querySelector(':scope > summary')?.contains(e))return false;
     return true;
    };
    // Explicit horizontally scrollable tables may exceed their inner viewport; the page itself must not.
    const inScroller=e=>{for(let p=e.parentElement;p&&p!==root;p=p.parentElement){if(['auto','scroll'].includes(getComputedStyle(p).overflowX)&&p.scrollWidth>p.clientWidth+1&&p.getBoundingClientRect().right<=limit+1)return true;}return false;};
    const id=e=>e.tagName+'.'+String(e.className).slice(0,100)+' '+(e.getAttribute('aria-label')||e.name||e.textContent||'').trim().slice(0,75);
    for(const e of root.querySelectorAll('button, input:not([type=hidden]), select, textarea, summary, a, .mx-compact-registry-card, .mx-card, dialog[open]')){
     if(!visible(e)||inScroller(e))continue;
     const r=e.getBoundingClientRect();
     if(r.left< -1||r.right>limit+1)issues.push('outside '+id(e)+' '+Math.round(r.left)+'..'+Math.round(r.right));
     if(e.matches('button,summary')&&e.scrollWidth>e.clientWidth+3)issues.push('clipped '+id(e)+' '+e.scrollWidth+'/'+e.clientWidth);
    }
    if(limit<=480)for(const e of root.querySelectorAll('.mx-date-text'))if(visible(e)){
     const css=getComputedStyle(e),canvas=document.createElement('canvas'),context=canvas.getContext('2d');
     context.font=css.font;const content=e.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);
     if(content+2<context.measureText('31.12.2026').width)issues.push('date text does not fit '+id(e)+' '+content);
    }
    if(limit<=480)for(const wrap of root.querySelectorAll('.mx-act-register-card .mx-scroll,.mx-doc-registry-list .mx-scroll'))if(visible(wrap)){
     const table=wrap.querySelector('table');if(table&&table.getBoundingClientRect().width<500)issues.push('compressed table '+id(wrap));
     if(wrap.getBoundingClientRect().right>limit+1||wrap.scrollWidth<=wrap.clientWidth||!['auto','scroll'].includes(getComputedStyle(wrap).overflowX))issues.push('table has no local scroll '+id(wrap));
     const old=wrap.scrollLeft;wrap.scrollLeft=wrap.scrollWidth;
     if(wrap.scrollWidth-wrap.clientWidth-wrap.scrollLeft>2)issues.push('last column inaccessible '+id(wrap));
     wrap.scrollLeft=old;
    }
    if(limit<=480)for(const card of root.querySelectorAll('.mx-compact-registry-card,.mx-doc-registry-reference,.mx-doc-contract-card')){
     const detail=card.querySelector(':scope > details');
     if(visible(card)&&detail&&visible(detail)&&detail.getBoundingClientRect().width<card.clientWidth*.8)issues.push('narrow card details '+id(card));
    }
    for(const e of root.querySelectorAll('.mx-calendar-compact-panel'))if(visible(e)){
     const r=e.getBoundingClientRect();if(r.left< -1||r.right>limit+1||r.top< -1||r.bottom>innerHeight+1)issues.push('calendar outside '+JSON.stringify([r.x,r.y,r.width,r.height]));
    }
    return [...new Set(issues)];
   });
   if(issues.length){defects.push({label,width,issues});t.diagnostic(label+' @ '+width+': '+JSON.stringify(issues));}
   if(capture&&process.env.MIRLEX_SCREENSHOTS){await mkdir(process.env.MIRLEX_SCREENSHOTS,{recursive:true});await page.screenshot({path:join(process.env.MIRLEX_SCREENSHOTS,'stage5-'+label+'-'+width+'.png'),fullPage:true});}
   checked.push(label+'@'+width);
  };
  const probe=async(label,capture=false)=>{for(const width of widths){await viewport(width);await validate(label,width,capture);}};
  const expanded=async(locator)=>{await locator.first().waitFor();if(await locator.first().getAttribute('open')===null)await locator.first().locator(':scope > summary').click();};
  await go('organization');await probe('organization');
  await go('overview');await probe('overview');
  await go('accounting');await tab('Номенклатура');
  await expanded(area.locator('.mx-nomenclature-card > details'));await probe('nomenclature',true);
  await expanded(area.locator('.mx-nom-extra'));await probe('nomenclature-filters');
  await button('Добавить позицию').click();await probe('nomenclature-form');
  await tab('Документы');await button('Реестр документов').click();
  await expanded(area.locator('.mx-document-register-card > details'));await probe('documents',true);
  await expanded(area.locator('.mx-doc-filters'));await probe('document-filters');
  await expanded(area.locator('.mx-doc-archive'));await expanded(area.locator('.mx-doc-archive .mx-document-register-card > details'));await probe('document-archive',true);
  await area.getByLabel('Вид реестра').selectOption('Таблица');await probe('document-table',true);
  await area.getByLabel('Вид реестра').selectOption('Карточки');
  await button('Договоры').click();await button('Добавить договор').click();await probe('contract-form');
  await tab('Поставки');await expanded(area.locator('.mx-supply-entry').filter({hasText:longName}).locator(':scope > details'));await probe('supplies',true);
  await expanded(area.locator('.mx-supply-options'));await probe('supply-filters');
  await expanded(area.locator('.mx-supply-archive'));await expanded(area.locator('.mx-supply-archive .mx-supply-entry > details'));await probe('archive',true);
  const card=area.locator('.mx-supply-entry').filter({hasText:longName}).first();
  for(const width of widths){await viewport(width);await card.getByRole('button',{name:'Архивировать',exact:true}).click();
   await validate('confirm',width,true);await button('Отмена').click();}
  await button('＋ Добавить операцию').click();await probe('supply-form');
  const calendarTrigger=area.locator('form .mx-accounting-calendar-popup > summary:visible').first();
  const calendar=calendarTrigger.locator('..');
  for(const width of widths){await viewport(width);await calendarTrigger.click();await calendar.locator('.mx-calendar-compact-panel').waitFor();await validate('calendar',width,true);await page.keyboard.press('Escape');}
  for(const section of ['Экспорт','Вторсырьё','Утилизация','Платежи','Журнал']){
   await tab(section);
   const mode=area.getByRole('button',{name:/^Реестр (экспорта|утилизации|платежей)/});if(await mode.count())await mode.first().click();
   if(section==='Утилизация')await expanded(area.locator('.mx-act-register-card > details'));
   else {
    const details=area.locator('.mx-registry-entry > details,.mx-compact-registry-card > details,.mx-jrn-saved-card > .mx-entry-more');if(await details.count())await expanded(details);
   }
   await probe('register-'+section,section==='Журнал'||section==='Утилизация');
   const extraSummary=area.locator('summary').filter({hasText:/^(Дополнительные фильтры|Фильтры и сортировка)$/});
   if(await extraSummary.count())for(const width of widths){await viewport(width);await expanded(extraSummary.first().locator('..'));
    await validate('filters-'+section,width,section==='Журнал');await extraSummary.first().click();}
   const manual=area.getByRole('button',{name:/^(Ручной ввод|＋ Добавить(?: операцию)?|Добавить запись)$/});
   if(await manual.count()){await manual.first().click();const add=area.locator('.mx-jrn-add-details > summary');if(await add.count())await add.first().click();await probe('form-'+section);}
  }
  await go('calculation');
  const categories=area.locator('.mx-calc-totals > details');
  await expanded(categories.nth(0));await expanded(categories.nth(1));
  const groups=area.locator('.mx-calc-position');
  assert.ok(await groups.count(),'Calculation fixture: '+JSON.stringify({positions:before.calculation.positions?.length,issues:before.calculation.issues}));
  await expanded(groups);await probe('calculation',true);
  await button('Экосбор').click();await expanded(categories.nth(0));await expanded(categories.nth(1));await expanded(groups);
  await expanded(area.locator('.mx-calc-payment'));await probe('eco-fee',true);
  await go('reports');await probe('reports');
  const report=area.locator('details.mx-report').first();await expanded(report);await probe('report-form',true);
  assert.deepEqual((await state()).state.operations,before.state.operations);
  assert.deepEqual((await state()).documentRegistry,before.documentRegistry);
  assert.deepEqual((await state()).nomenclature,before.nomenclature);
  assert.deepEqual((await state()).calculation,before.calculation);
  assert.deepEqual(errors,[]);
  t.diagnostic('Responsive states: '+checked.length+'; '+checked.join(', '));
  assert.deepEqual(defects,[],JSON.stringify(defects,null,2));
 }finally{await browser.close();}
});


// 29.12 manual acceptance, #1 only: removal of an empty saved organization,
// conservative protection of linked data and history, at all required widths.
test('Manual 29.12 item 1.1 guarded organization removal at four widths',{timeout:90000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const protectedOrg=await open(browser,'ООО Связанная организация',profiles.mixed,'work');
  const before=await protectedOrg.state();
  const api=(page,path,method,data,organizationId)=>page.evaluate(async({path,method,data,organizationId})=>{
   const r=await fetch('/api/'+path,{method,headers:{'content-type':'application/json','X-Mirlex-Organization':organizationId},body:JSON.stringify(data)});
   return {status:r.status,body:await r.json()};
  },{path,method,data,organizationId});
  // A record from a different reporting year must protect the profile even on the current year.
  const seeded=await api(protectedOrg.page,'operation?scenario=work&year=2027','PUT',
   {type:'production',date:'2027-01-01',name:blanket,code:'13.92.11.110',reference:'Защищённая запись',quantity:'20',version:before.state.version},before.profile.id);
  assert.equal(seeded.status,200,JSON.stringify(seeded.body));
  const protectedState=await protectedOrg.state();
  await protectedOrg.page.reload();
  await protectedOrg.go('organization');
  const widths=[320,390,777,1366];
  const geometry=async(page,dialog=false)=>{
   const selector=dialog?'dialog[open]':'.mx-org-remove';
   await page.locator(selector).waitFor();
   const box=await page.locator(selector).boundingBox(),width=page.viewportSize().width;
   assert.ok(box&&box.x>=0&&box.x+box.width<=width+1,JSON.stringify({box,width,dialog}));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
  };
  for(const width of widths){
   const app=await open(browser,'ООО Пустая организация '+width,profiles.mixed,'work');
   await app.page.setViewportSize({width,height:width<600?844:900});
   await app.go('organization');
   const original=await app.state();
   await geometry(app.page);
   await app.button('Удалить организацию из списка').click();await geometry(app.page,true);
   await app.button('Отмена').click();
   assert.deepEqual((await app.state()).profile,original.profile);
   const mismatched=await api(app.page,'state?scenario=work&year=2026','DELETE',{version:original.state.version},protectedState.profile.id);
   assert.equal(mismatched.status,409);
   const stale=await api(app.page,'state?scenario=work&year=2026','DELETE',{version:original.state.version-1},original.profile.id);
   assert.equal(stale.status,409);
   await app.button('Удалить организацию из списка').click();
   await app.button('Подтвердить удаление').click();
   await app.page.getByText('Организация удалена из списка. Связанные данные не удалялись.').waitFor();
   const removed=await app.state();
   assert.equal(removed.state.visited,false);assert.equal(removed.profile.name,'');assert.equal(removed.state.version,original.state.version+1);
   assert.deepEqual(removed.state.profileDetails,{});
   assert.equal(await app.page.locator('#scenario option[value=work]').textContent(),'Моя организация');
   await app.page.reload();
   await app.area.locator('input[name=name]').waitFor();
   assert.equal(await app.area.locator('input[name=name]').inputValue(),'');
   assert.equal(await app.page.getByRole('button',{name:'Удалить организацию из списка'}).count(),0);
   await app.page.close();

   await protectedOrg.page.setViewportSize({width,height:width<600?844:900});
   await geometry(protectedOrg.page);
   await protectedOrg.button('Удалить организацию из списка').click();await geometry(protectedOrg.page,true);
   await protectedOrg.button('Подтвердить удаление').click();
   await protectedOrg.page.getByText('Организация не удалена: с ней связаны записи учёта, документы, номенклатура или история. Данные сохранены.').waitFor();
   assert.deepEqual((await protectedOrg.state()).profile,protectedState.profile);
   assert.equal((await protectedOrg.state()).state.version,protectedState.state.version);
   t.diagnostic('Width '+width+': cancelled, removed empty card, blocked wrong organization/stale version and linked other-year data; no page overflow');
  }
  const otherYear=await protectedOrg.page.evaluate(async()=>await(await fetch('/api/state?scenario=work&year=2027')).json());
  assert.equal(otherYear.state.operations.length,1);assert.equal(otherYear.state.operations[0].quantity,'20');
  await protectedOrg.page.close();
 }finally{await browser.close();}
});

// Manual acceptance #2: mixed archival purge must not let a protected row
// block an independent row with the same classifier code.
test('Manual 29.12 item 1.2 mixed nomenclature archive at four widths',{timeout:90000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  for(const width of [320,390,777,1366]){
   const app=await open(browser,'ООО Смешанный архив '+width,profiles.mixed);
   const {page,area,tab,button,state}=app;
   const api=(path,data)=>page.evaluate(async({path,data})=>{
    const r=await fetch('/api/'+path+'?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
    return {status:r.status,body:await r.json()};
   },{path,data});
   const linkedPayload={type:'production',date:'2026-03-01',name:blanket,code:'13.92.11.110',reference:'Учебный УПД',quantity:'20',version:(await state()).state.version};
   assert.equal((await api('operation',linkedPayload)).status,200);
   const created=await api('nomenclature',{type:'production',code:linkedPayload.code,name:'Одеяло без операций '+width,version:0});
   assert.equal(created.status,201,JSON.stringify(created.body));
   let data=await state();
   const linked=data.nomenclature.find(item=>item.name===blanket),independent=data.nomenclature.find(item=>item.id===created.body.item.id);
   assert.ok(linked&&independent);
   const archived=await api('nomenclature',{action:'archive',items:[linked,independent].map(({id,version})=>({id,version}))});
   assert.equal(archived.status,200);
   const baseline=await state();
   await page.reload();await tab('Номенклатура');
   await page.setViewportSize({width,height:width<600?844:900});
   const archive=area.locator('.mx-nom-archive');
   await archive.locator(':scope > summary').click();
   await archive.locator('input[type=checkbox]').first().check();
   await button('Удалить выбранные навсегда').click();
   await button('Подтвердить очистку').click();
   await archive.getByText('Защищённые позиции оставлены в архиве:').waitFor();
   await archive.getByText(blanket+' · '+linked.code+' — Связана с операцией сводного журнала.',{exact:true}).waitFor();
   assert.equal(await archive.locator('.mx-nomenclature-card').count(),1);
   const final=await state();
   assert.equal(final.nomenclature.some(item=>item.id===independent.id),false);
   assert.equal(final.nomenclature.find(item=>item.id===linked.id).archived,true);
   assert.deepEqual(final.state.operations,baseline.state.operations);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   assert.ok(await archive.locator('.mx-nom-archive-feedback').isVisible());
   await page.reload();await tab('Номенклатура');
   assert.equal((await state()).nomenclature.some(item=>item.id===independent.id),false);
   t.diagnostic('Width '+width+': independent position removed, protected position retained and explained, journal unchanged');
   await page.close();
  }
 }finally{await browser.close();}
});

// Manual acceptance #3: opening the accounting section after reload must not
// reset the current subsection, including after saving a catalogue edit.
test('Manual 29.12 item 1.3 retain active accounting tab at four widths',{timeout:90000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  for(const width of [320,390,777,1366]){
   const {page,area,nav,tab,button,state}=await open(browser,'ООО Активная вкладка '+width,profiles.mixed);
   await page.setViewportSize({width,height:width<600?844:900});
   await tab('Номенклатура');
   await button('Добавить позицию').click();
   const form=area.locator('.mx-nom-compact-form');
   await form.locator('[name=type]').selectOption('production');
   await form.locator('[name=name]').fill(blanket);
   await form.locator('[name=code]').fill('13.92.11.110');
   await button('Сохранить позицию').click();
   await page.getByText('Позиция сохранена.').waitFor();
   assert.equal(await nav.getByRole('button',{name:'Номенклатура',exact:true}).getAttribute('aria-pressed'),'true');
   await page.reload();
   await area.locator('.mx-nomenclature-card').filter({hasText:blanket}).waitFor();
   assert.equal(await nav.getByRole('button',{name:'Номенклатура',exact:true}).getAttribute('aria-pressed'),'true');
   await area.getByRole('button',{name:'Изменить позицию'}).first().click();
   await form.locator('[name=unitMassKg]').fill('0,35');
   await button('Сохранить позицию').click();
   await page.getByText('Позиция сохранена.').waitFor();
   assert.equal(await nav.getByRole('button',{name:'Номенклатура',exact:true}).getAttribute('aria-pressed'),'true');
   await page.reload();
   await area.locator('.mx-nomenclature-card').filter({hasText:blanket}).waitFor();
   assert.equal(await nav.getByRole('button',{name:'Номенклатура',exact:true}).getAttribute('aria-pressed'),'true');
   assert.equal(Number((await state()).nomenclature[0].unitMassKg),0.35);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': save, edit, reload preserve nomenclature and its data');
   await page.close();
  }
 }finally{await browser.close();}
});

// Manual acceptance #4: search stored positions and the existing legal catalogue
// independently; exercise code, name, marking, and an intentionally delayed legal response.
test('Manual 29.12 item 1.4 independent ROP catalogue search at four widths',{timeout:90000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,tab}=await open(browser,'ООО Раздельный поиск',profiles.mixed);
  await tab('Номенклатура');
  const extra=area.locator('.mx-nom-extra');
  await extra.locator(':scope > summary').click();
  const lookup=extra.locator('.mx-catalog-search'),query=lookup.getByRole('searchbox');
  const results=lookup.locator('[role=status]'),find=lookup.getByRole('button',{name:'Найти в справочнике'});
  const scope=extra.locator('select[name=catalogType]');
  const search=async term=>{await query.fill(term);await find.click();await results.locator('table').waitFor()};
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:width<600?844:900});
   await scope.selectOption('production');await search('13 92 11 110');
   await results.getByText('13.92.11.110',{exact:true}).first().waitFor();
   await search('одеяла');
   await results.getByText('Одеяла (кроме электрических одеял)',{exact:true}).first().waitFor();
   await scope.selectOption('eaeu');
   assert.equal(await results.locator('table').count(),0);
   await search('6301 20 900 0');
   await results.getByText('6301209000',{exact:true}).first().waitFor();
   await search('PAP');
   assert.ok(await results.getByText(/^PAP\//).count());
   await search('PAP 20');
   await results.getByText('PAP/20',{exact:true}).first().waitFor();
   await query.fill('неттакойпозиции999');await find.click();
   await results.getByText('В выбранной области справочника совпадений нет.').waitFor();
   await query.fill('');assert.equal(await results.textContent(),'');
   // Clear while a real matching response is in flight.
   let release;
   const hold=new Promise(resolve=>{release=resolve;});
   let routed;
   const seen=new Promise(resolve=>{routed=resolve;});
   const handler=async route=>{const response=await route.fetch();routed();await hold;await route.fulfill({response});};
   await page.route('**/api/catalog?*',handler);
   await query.fill('PAP');await find.click();await seen;
   await query.fill('');release();
   await page.waitForTimeout(100);await page.unroute('**/api/catalog?*',handler);
   assert.equal(await results.textContent(),'');assert.equal(await find.isEnabled(),true);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': searches by OKPD/name/TNVED/PAP/full mark, clear and delayed response; no page overflow');
  }
  await page.close();
 }finally{await browser.close();}
});

// Manual acceptance #5: user-facing Russian nomenclature labels, backward
// compatible parser and exact Excel values. Only the changed export is exercised.
test('Manual 29.12 item 1.5 Russian nomenclature Excel round trip',{timeout:90000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,tab,state}=await open(browser,'ООО Номенклатура Excel',profiles.mixed);
  const api=(path,data)=>page.evaluate(async({path,data})=>{
   const r=await fetch('/api/'+path+'?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
   return {status:r.status,body:await r.json()};
  },{path,data});
  const examples=[
   ['production','13.92.11.110','Одеяло Учебное','Производство товаров'],
   ['packaging','16.24.11.110','Поддоны Учебные','Производство упаковки'],
   ['eaeu','6301209000','Одеяло ЕАЭС','Поставка из ЕАЭС'],
   ['nonEaeu','6301209000','Одеяло вне ЕАЭС','Поставка вне ЕАЭС']
  ];
  for(const [type,code,name] of examples){
   const r=await api('nomenclature',{type,code,name,article:'A-1',unitMassKg:'0,123456789',characteristics:'Учебные характеристики',version:0});
   assert.equal(r.status,201,JSON.stringify(r.body));
  }
  await page.reload();await tab('Номенклатура');
  const readExcel=require('read-excel-file/node').default;
  const {readNomenclatureWorkbook}=await import('../server/work-file-import.mjs');
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:width<600?844:900});
   const pending=page.waitForEvent('download');
   await area.getByRole('link',{name:'Экспорт Excel'}).click();
   const download=await pending,bytes=await readFile(await download.path());
   const rows=await readExcel(bytes),parsed=await readNomenclatureWorkbook(bytes);
   for(const [type,code,name,label] of examples){
    const row=rows.find(row=>row[0]===name),candidate=parsed.find(row=>row.name===name);
    assert.ok(row&&candidate);assert.equal(row[1],code);assert.equal(row[2],label);
    assert.equal(candidate.type,type);assert.equal(candidate.unitMassKg,'0.123456789');
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': real Excel download; Russian type labels and reverse parser preserve all four types, codes and 9-digit mass');
  }
  const old=draftXlsx([{name:'Номенклатура',rows:[['Наименование','Код','Тип'],...examples.map(([type,code,name])=>[name,code,type])]}]);
  assert.deepEqual((await readNomenclatureWorkbook(old)).map(row=>row.type),examples.map(row=>row[0]));
  assert.equal((await state()).nomenclature.length,4);
  await page.close();
 }finally{await browser.close();}
});

// Manual acceptance #6: regular-weight document names in the existing cards/table/archive.
test('Manual 29.12 item 1.6 document filenames regular at four widths',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,tab,button,state}=await open(browser,'ООО Документы шрифт',profiles.mixed);
  const api=(path,method,data)=>page.evaluate(async({path,method,data})=>{
   const r=await fetch('/api/'+path+'?scenario=training&year=2026',{method,headers:{'content-type':'application/json'},body:JSON.stringify(data)});
   return {status:r.status,body:await r.json()};
  },{path,method,data});
  for(const name of ['Учебная_накладная_с_длинным_названием_123456789012345678901234567890.pdf','Архив_учебный.pdf']){
   const r=await api('document','POST',{file:Buffer.from('%PDF-1.4\n% '+name+'\n%%EOF').toString('base64'),fileName:name,mimeType:'application/pdf'});
   assert.equal(r.status,201,JSON.stringify(r.body));
  }
  const doc=(await state()).documentRegistry.find(item=>item.fileName==='Архив_учебный.pdf');
  assert.equal((await api('document-registry','PUT',{action:'archive',items:[{id:doc.id,revision:doc.revision}]})).status,200);
  await page.reload();await tab('Документы');await button('Реестр документов').click();
  const archive=area.locator('.mx-doc-archive');
  await archive.locator(':scope > summary').click();
  const labels=area.locator('.mx-doc-card-title strong');
  const check=async()=>{
   const styles=await labels.evaluateAll(elements=>elements.map(e=>getComputedStyle(e).fontWeight));
   assert.deepEqual(styles,['400','400']);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
  };
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:width<600?844:900});
   await check();
   assert.equal(await area.locator('.mx-doc-registry-reference:not(.mx-compact-registry-card) button[aria-label="Изменить документ"]').count(),1);
   await area.getByLabel('Вид реестра').selectOption('Таблица');await check();
   await area.getByLabel('Вид реестра').selectOption('Карточки');
   t.diagnostic('Width '+width+': regular weight 400 in cards, archive and table; existing tools and page geometry retained');
  }
  await page.close();
 }finally{await browser.close();}
});

// Manual acceptance #7: hidden is a retained state, not permanent deletion.
// Seed with existing mutations; inspect the changed explanation, history and tools only.
test('Manual 29.12 item 1.7 hidden document history at four widths',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,tab,button,state}=await open(browser,'ООО История скрытых',profiles.mixed);
  const api=(path,method,data)=>page.evaluate(async({path,method,data})=>{
   const r=await fetch('/api/'+path+'?scenario=training&year=2026',{method,headers:{'content-type':'application/json'},body:JSON.stringify(data)});
   return {status:r.status,body:await r.json()};
  },{path,method,data});
  const r=await api('document','POST',{file:Buffer.from('%PDF-1.4\n% hidden doc\n%%EOF').toString('base64'),fileName:'Документ_скрытый.pdf',mimeType:'application/pdf'});
  assert.equal(r.status,201);
  for(const action of ['archive','clear']){
   const doc=(await state()).documentRegistry[0];
   assert.equal((await api('document-registry','PUT',{action,items:[{id:doc.id,revision:doc.revision}]})).status,200);
  }
  const baseline=(await state()).documentRegistry;
  await page.reload();await tab('Документы');await button('Реестр документов').click();
  const retained=area.locator('.mx-doc-retained');
  await retained.locator(':scope > summary').click();
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:width<600?844:900});
   assert.ok(await retained.getByText(/не удалены навсегда/).isVisible());
   assert.ok(await retained.getByRole('link',{name:'Скачать оригинал'}).isVisible());
   assert.ok(await retained.getByRole('button',{name:'Восстановить документ'}).isVisible());
   await retained.getByRole('button',{name:'История версий'}).click();
   await area.getByRole('heading',{name:'История документа'}).waitFor();
   await area.getByRole('cell',{name:'Скрыт из архива',exact:true}).waitFor();
   assert.equal(await area.getByRole('heading',{name:'История документа'}).evaluate(el=>el===document.activeElement),true);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   await button('Закрыть историю').click();
   t.diagnostic('Width '+width+': explanation, original/history/restore tools, hidden history status, no overflow');
  }
  assert.deepEqual((await state()).documentRegistry,baseline);
  await page.close();
 }finally{await browser.close();}
});

// Manual acceptance #8/#14 and the previously unconfirmed test 12.
test('Manual 29.12 item 1.8 supply filters reset and edit at four widths',{timeout:90000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  for(const width of [320,390,777,1366]){
   const {page,area,tab,button,state}=await open(browser,'ООО Фильтры поставок '+width,profiles.mixed);
   const api=data=>page.evaluate(async data=>{
    const r=await fetch('/api/operation?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
    return {status:r.status,body:await r.json()};
   },data);
   const fixture={type:'production',date:'2026-03-01',name:blanket,code:'13.92.11.110',reference:'Учебный УПД-42',quantity:'20',version:(await state()).state.version};
   assert.equal((await api(fixture)).status,200);
   const initial=(await state()).state.operations[0];
   await page.reload();await tab('Поставки');await page.setViewportSize({width,height:width<600?844:900});
   const filter=area.locator('select[name=journal-type]');
   const count=area.locator('.mx-supply-filter-result [role=status]');
   await filter.selectOption('packaging');
   assert.equal(await count.textContent(),'Найдено: 0 из 1');
   await area.getByText('Операций по выбранным условиям нет. Сбросьте фильтры, чтобы показать все поставки.').waitFor();
   await button('Сбросить фильтры').click();
   assert.equal(await filter.inputValue(),'');assert.equal(await count.textContent(),'Найдено: 1 из 1');
   // The visible date filter and status use the same explicit reset.
   const options=area.locator('.mx-supply-options');await options.locator(':scope > summary').click();
   await options.getByLabel('Дата с',{exact:true}).fill('02.03.2026');
   assert.equal(await count.textContent(),'Найдено: 0 из 1');
   await button('Сбросить фильтры').click();
   assert.equal(await options.getByLabel('Дата с',{exact:true}).inputValue(),'');
   assert.equal(await count.textContent(),'Найдено: 1 из 1');
   await area.locator('.mx-supply-entry').getByRole('button',{name:'Изменить',exact:true}).click();
   const form=area.locator('.mx-journal-editor');
   await form.locator('input[name=quantity]').fill('40');
   await button(/^Сохранить (?:операцию|запись)$/).click();
   await page.getByText('Операция сохранена.').waitFor();
   let data=await state();
   assert.equal(data.state.operations.length,1);assert.equal(data.state.operations[0].id,initial.id);assert.equal(data.state.operations[0].quantity,'40');
   await area.locator('.mx-supply-entry').getByText(/Товары: 40 кг/).waitFor();
   await tab('Журнал');
   await area.locator('.mx-jrn-saved-card').filter({hasText:blanket}).getByText('40 кг',{exact:true}).waitFor();
   // A linked packaging row is searchable via the packaging filter, still one supply card.
   assert.equal((await api({type:'packaging',date:'2026-03-01',name:'Поддоны деревянные',code:'16.24.11.110',reference:'Учебный УПД-42',quantity:'5',packagingParentId:initial.id,version:data.state.version})).status,200);
   await page.reload();await tab('Поставки');await filter.selectOption('packaging');
   assert.equal(await count.textContent(),'Найдено: 1 из 1');
   assert.equal(await area.locator('.mx-supply-entry').count(),1);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': empty filtered result, reset including date; supply 20→40 keeps journal ID and quantity; linked packaging filter finds the group');
   await page.close();
  }
 }finally{await browser.close();}
});

// Manual acceptance #9/#11/#13: compact supply form keeps existing inputs and document linkage.
test('Manual 29.12 item 1.9 compact supply primary document at four widths',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,tab,button,state}=await open(browser,'ООО Форма поставок',profiles.mixed);
  const file=Buffer.from('%PDF-1.4\n% primary\n%%EOF').toString('base64');
  const seed=await page.evaluate(async file=>{
   const r=await fetch('/api/document?scenario=training&year=2026',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({file,fileName:'УПД-42.pdf',mimeType:'application/pdf',metadata:{kind:'delivery',number:'УПД-42',date:'2026-03-01',title:'УПД-42'}})});
   return r.status;
  },file);
  assert.equal(seed,201);
  const doc=(await state()).documentRegistry[0];
  await page.reload();await tab('Поставки');
  await button('＋ Добавить операцию').click();
  const form=area.locator('.mx-journal-editor'),primary=form.locator('.mx-supply-primary');
  assert.match(await form.locator('input[name=name]').getAttribute('placeholder'),/Например/);
  assert.equal(await form.locator('select[name=type]').evaluate(el=>el.closest('label').firstChild.textContent),'Вид создаваемой операции');
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:width<600?844:900});
   const grid=primary.locator('.mx-supply-primary-grid');
   const columns=await grid.evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length);
   assert.equal(columns,width<600?1:3);
   await primary.locator('select[name=documentId]').selectOption(doc.id);
   assert.equal(await primary.locator('input[name=reference]').inputValue(),'УПД-42');
   await primary.locator('.mx-accounting-calendar-popup > summary').click();
   const panel=primary.locator('.mx-calendar-compact-panel:visible');await panel.waitFor();
   const box=await panel.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=width+1);
   await page.keyboard.press('Escape');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': compact grid, saved document field populated, calendar on screen, no overflow');
  }
  assert.equal((await state()).state.operations.length,0);
  await page.close();
 }finally{await browser.close();}
});

// Manual acceptance #10/#12: significant precision retained; concise supply totals
// distinguish all active supplies from the calculation cut-off.
test('Manual 29.12 item 1.10 exact mass display and supply totals at four widths',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,tab,button,state}=await open(browser,'ООО Масса и показатели',profiles.mixed);
  const api=(path,data)=>page.evaluate(async({path,data})=>{
   const r=await fetch('/api/'+path+'?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
   return {status:r.status,body:await r.json()};
  },{path,data});
  for(const [name,mass] of [['Одеяло целая масса','20.000000000'],['Одеяло точная масса','0.123456789']]){
   const r=await api('nomenclature',{type:'production',name,code:'13.92.11.110',unitMassKg:mass,version:0});
   assert.equal(r.status,201,JSON.stringify(r.body));
  }
  const fixture={type:'production',name:blanket,code:'13.92.11.110',reference:'Поставка',quantity:'20',version:(await state()).state.version,date:'2026-03-01'};
  assert.equal((await api('operation',fixture)).status,200);
  assert.equal((await api('operation',{...fixture,reference:'План',quantity:'40',date:'2026-12-31',version:(await state()).state.version})).status,200);
  const baseline=await state();
  const whole=baseline.nomenclature.find(item=>item.name==='Одеяло целая масса'),precise=baseline.nomenclature.find(item=>item.name==='Одеяло точная масса');
  await page.reload();await tab('Поставки');
  await button('＋ Добавить операцию').click();
  const reuse=area.locator('select[name=nomenclatureId]'),hint=area.locator('.mx-reuse-hint'),overview=area.locator('.mx-supply-overview');
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:width<600?844:900});
   await reuse.selectOption(whole.id);
   await hint.getByText('Масса единицы: 20 кг. Укажите количество или фактическую массу.',{exact:true}).waitFor();
   await reuse.selectOption(precise.id);
   await hint.getByText('Масса единицы: 0,123456789 кг. Укажите количество или фактическую массу.',{exact:true}).waitFor();
   await overview.getByText('60 кг',{exact:true}).waitFor();
   assert.equal(await overview.locator(':scope > .mx-card').count(),3);
   assert.ok(await overview.getByText(/включая запланированные/).isVisible());
   const breakdown=overview.locator('.mx-supply-stat-details').first();
   if(await breakdown.getAttribute('open')===null)await breakdown.locator(':scope > summary').click();
   await breakdown.getByText(/Из них запланировано: 40 кг/).waitFor();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': no insignificant zeros and exact 9 decimals, 60 kg total with 40 planned disclosed');
  }
  assert.deepEqual((await state()).nomenclature,baseline.nomenclature);
  assert.deepEqual((await state()).state.operations,baseline.state.operations);
  await page.close();
 }finally{await browser.close();}
});

// Manual acceptance #15/#16: new manual payment has no arbitrary source-line
// input; an existing source line survives an edit. Only changed form behavior.
test('Manual 29.12 item 1.11 compact manual payment at four widths',{timeout:90000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  for(const width of [320,390,777,1366]){
   const {page,area,tab,button,state}=await open(browser,'ООО Компактный платёж '+width,profiles.mixed);
   await tab('Платежи');await page.setViewportSize({width,height:width<600?844:900});
   await button('Ручной ввод').click();
   const form=area.locator('.mx-payment-editor');
   assert.equal(await form.locator('input[name=sourceLine]').isVisible(),false);
   const grid=form.locator('.mx-payment-core');
   assert.equal(await grid.evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),width<600?1:2);
   await form.locator('input[name=name]').fill('Экологический сбор');
   await form.locator('input[name=quantity]').fill('10000,25');
   await form.locator('input[name=reference]').fill('ПП-'+width);
   await form.locator('.mx-date-text').first().fill('01.03.2026');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   await button(/^Сохранить (?:операцию|запись)$/).click();
   await page.getByText('Операция сохранена.').waitFor();
   const parsed=(await state()).state.operations[0];
   assert.equal(parsed.quantity,'10000.25');assert.equal(parsed.reference,'ПП-'+width);assert.equal(parsed.sourceLine,undefined);
   const paymentCard=area.locator('.mx-registry-entry').first();
   await paymentCard.locator(':scope > details > summary').click();
   assert.equal(await paymentCard.getByText(/Строка первичного документа/).count(),0);
   // A previous record with source provenance is not stripped when edited.
   const saved=await page.evaluate(async data=>{
    const r=await fetch('/api/operation?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
    return r.status;
   },{type:'payment',name:'Ранее внесённый платёж',date:'2026-03-02',reference:'ПП-источник-'+width,code:'',quantity:'500',sourceLine:'12',version:(await state()).state.version});
   assert.equal(saved,200);
   await page.reload();await tab('Платежи');
   await area.locator('.mx-registry-entry').filter({hasText:'ПП-источник-'+width}).getByRole('button',{name:'Изменить',exact:true}).click();
   assert.equal(await form.locator('input[name=sourceLine]').inputValue(),'12');
   assert.equal(await form.locator('input[name=sourceLine]').evaluate(el=>el.readOnly),true);
   await form.locator('input[name=quantity]').fill('600');
   await button(/^Сохранить (?:операцию|запись)$/).click();
   await page.getByText('Операция сохранена.').waitFor();
   const retained=(await state()).state.operations.find(op=>op.reference==='ПП-источник-'+width);
   assert.equal(retained.sourceLine,'12');assert.equal(retained.quantity,'600');
   t.diagnostic('Width '+width+': compact manual payment with no invented source row, exact kopecks, existing source line preserved');
   await page.close();
  }
 }finally{await browser.close();}
});

// Manual acceptance #21/#22: show the entered ledger total before opening
// calculation cards; do not imply that ordinary manual entries verify bank transfers.
test('Manual 29.12 item 1.12 recorded payment total and verified balance',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,tab,go,state}=await open(browser,'ООО Платёж и сверка',profiles.mixed);
  const api=data=>page.evaluate(async data=>{
   const r=await fetch('/api/operation?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
   return r.status;
  },data);
  assert.equal(await api({type:'production',date:'2026-03-01',name:blanket,code:'13.92.11.110',reference:'УПД-42',quantity:'1200',packagingStatus:'none',version:(await state()).state.version}),200);
  assert.equal(await api({type:'payment',date:'2026-03-02',name:'Экологический сбор',code:'',reference:'ПП-20',quantity:'20000',version:(await state()).state.version}),200);
  const baseline=await state();
  assert.equal(baseline.confirmedPaymentIds.length,0);
  await page.reload();await tab('Платежи');
  const registry=area.locator('.mx-registry-entry').first();
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:width<600?844:900});
   await registry.getByText('Внесён в учёт',{exact:true}).waitFor();
   await registry.locator(':scope > details > summary').click();
   await registry.getByText(/отдельное ручное подтверждение не предусмотрено/).waitFor();
   assert.equal(await registry.getByRole('button',{name:/Подтвердить плат[её]ж/}).count(),0);
   await go('calculation');
   await area.getByRole('button',{name:'Экосбор',exact:true}).click();
   const payment=area.locator('.mx-calc-payment');
   await payment.locator(':scope > summary').waitFor();
   assert.equal(await payment.getAttribute('open'),null);
   const entered=payment.locator(':scope > summary .mx-calc-field').filter({hasText:'Всего внесено платежей'});
   assert.ok(await entered.isVisible());assert.match(await entered.textContent(),/20[\s\u00a0\u202f]+000,00/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   await go('accounting');await tab('Платежи');
   t.diagnostic('Width '+width+': ledger payment visible in closed calculation card, no manual confirmation action');
  }
  const after=await state();
  assert.deepEqual(after.calculation,baseline.calculation);
  assert.deepEqual(after.state.operations,baseline.state.operations);
  await page.close();
 }finally{await browser.close();}
});

// Manual acceptance #17–19: an explicit apply/reset, compact desktop panel.
test('Manual 29.12 item 1.13 journal filter panel at four widths',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,tab,state}=await open(browser,'ООО Фильтры журнала',profiles.mixed);
  const api=data=>page.evaluate(async data=>(await fetch('/api/operation?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(data)})).status,data);
  assert.equal(await api({type:'production',date:'2026-03-01',name:blanket,code:'13.92.11.110',reference:'УПД-42',quantity:'1200',packagingStatus:'none',version:(await state()).state.version}),200);
  assert.equal(await api({type:'payment',date:'2026-03-02',name:'Экологический сбор',code:'',reference:'ПП-20',quantity:'20000',version:(await state()).state.version}),200);
  const baseline=(await state()).state.operations;
  await page.reload();await tab('Журнал');
  const panel=area.locator('.mx-journal-filter-popover'),summary=panel.locator(':scope > summary'),fields=panel.locator('.mx-jrn-saved-filters');
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:width<600?844:900});
   await summary.click();
   await page.waitForFunction(()=>Boolean(document.querySelector('.mx-journal-filter-popover .mx-jrn-saved-filters').style.maxHeight));
   const metrics=await fields.evaluate(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,height:e.clientHeight,scroll:e.scrollHeight};});
   assert.ok(metrics.left>=-1&&metrics.right<=width+1,JSON.stringify(metrics));
   if(width===1366)assert.ok(metrics.scroll<=metrics.height+1,JSON.stringify(metrics));
   assert.ok(await summary.evaluate(e=>getComputedStyle(e,'::after').alignSelf==='center'));
   await panel.locator('select[name=journal-type]').selectOption('payment');
   await panel.getByRole('button',{name:'Применить',exact:true}).click();
   assert.equal(await panel.getAttribute('open'),null);
   assert.equal(await area.locator('.mx-jrn-saved-card').count(),1);
   await summary.click();
   await panel.getByRole('button',{name:'Сбросить фильтры',exact:true}).click();
   assert.equal(await panel.getAttribute('open'),null);
   assert.equal(await area.locator('.mx-jrn-saved-card').count(),2);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': apply/reset close, correct results; filter height '+metrics.height+'/'+metrics.scroll);
  }
  assert.deepEqual((await state()).state.operations,baseline);
  await page.close();
 }finally{await browser.close();}
});

// Manual test 19 had not been accepted: bulk archive/restore across registries.
test('Manual 29.12 item 1.14 bulk journal archival and restoration',{timeout:90000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,tab,button,state}=await open(browser,'ООО Массовый журнал',profiles.mixed);
  const api=data=>page.evaluate(async data=>(await fetch('/api/operation?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(data)})).status,data);
  assert.equal(await api({type:'production',date:'2026-03-01',name:blanket,code:'13.92.11.110',reference:'УПД-42',quantity:'1200',packagingStatus:'none',version:(await state()).state.version}),200);
  assert.equal(await api({type:'payment',date:'2026-03-02',name:'Экологический сбор',code:'',reference:'ПП-20',quantity:'20000.25',version:(await state()).state.version}),200);
  const fingerprint=operations=>operations.map(o=>[o.id,o.type,o.name,o.reference,o.quantity]).sort();
  const baseline=fingerprint((await state()).state.operations);
  await page.reload();await tab('Журнал');
  const cards=area.locator('.mx-jrn-saved-card');
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:width<600?844:900});
   await cards.first().waitFor();
   assert.equal(await cards.count(),2);
   await cards.first().locator('.mx-entry-more > summary').click();
   await cards.last().locator('.mx-entry-more > summary').click();
   assert.equal(await cards.locator('.mx-entry-more[open]').count(),2);
   await cards.first().locator('.mx-entry-more > summary').click();
   assert.equal(await cards.locator('.mx-entry-more[open]').count(),1);
   await area.getByLabel('Выбрать все найденные',{exact:true}).check();
   await button('Архивировать выбранные').click();await button('Подтвердить архивирование').click();
   await page.getByText('Перенесено в архив: 2.',{exact:true}).waitFor();
   assert.equal(await cards.count(),0);
   let after=await state();
   assert.ok(after.state.operations.every(o=>o.archived));assert.deepEqual(fingerprint(after.state.operations),baseline);
   await area.getByLabel('Показать архивные операции',{exact:true}).check();
   assert.equal(await cards.count(),2);
   assert.equal(await area.locator('.mx-jrn-saved-card.mx-entry-archived').count(),2);
   assert.equal(await cards.getByRole('button',{name:'Восстановить',exact:true}).count(),2);
   await area.getByLabel('Выбрать все найденные',{exact:true}).check();
   await button('Восстановить выбранные').click();await button('Подтвердить восстановление').click();
   await page.getByText('Восстановлено операций: 2.',{exact:true}).waitFor();
   after=await state();
   assert.ok(after.state.operations.every(o=>!o.archived));assert.deepEqual(fingerprint(after.state.operations),baseline);
   assert.equal(await cards.count(),2);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': two independent disclosures, bulk archive/restore, preserved IDs and exact quantities');
  }
  await tab('Поставки');await area.locator('.mx-supply-entry').getByText(/1[\s\u00a0\u202f]*200 кг/).first().waitFor();
  await tab('Платежи');await area.locator('.mx-registry-entry').getByText(/20[\s\u00a0\u202f]*000,25/).first().waitFor();
  await page.close();
 }finally{await browser.close();}
});

// Manual acceptance #24: a sub-kopeck exact fee must not vanish from preview.
test('Manual 29.12 item 1.15 exact group 10 preliminary fee',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,go,state}=await open(browser,'ООО Мониторы',profiles.mixed);
  const saved=await page.evaluate(async data=>(await fetch('/api/operation?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(data)})).status,
   {type:'production',date:'2026-03-01',name:'Мониторы, подключаемые к компьютеру',code:'26.20.17.110',reference:'УПД-10',quantity:'20',packagingStatus:'none',version:(await state()).state.version});
  assert.equal(saved,200);
  const baseline=(await state()).calculation;
  t.diagnostic(JSON.stringify({issues:baseline.issues,fee:baseline.feeKopecks,rounding:baseline.moneyRoundingReviewRequired,positions:baseline.positions,warning:baseline.reportWarning}));
  assert.equal(baseline.issues.length,0);
  assert.equal(baseline.positions.length,1);
  const p=baseline.positions[0];
  assert.equal(p.group,10);assert.equal(p.normPercent,35);assert.equal(p.baseRubPerTonne,32874);assert.equal(p.coefficient,1);
  assert.deepEqual(p.remainingKg,{numerator:'7',denominator:'1'});
  assert.equal(BigInt(p.accrued.numerator)*5n,115059n*BigInt(p.accrued.denominator));
  assert.equal(baseline.moneyRoundingReviewRequired,true);
  await page.reload();await go('calculation');
  await area.getByRole('button',{name:'Экосбор',exact:true}).click();
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:width<600?844:900});
   const goods=area.locator('.mx-calc-totals > .mx-calc-category').first();
   await goods.locator(':scope > summary').getByText('230,118 руб.',{exact:true}).waitFor();
   await goods.locator(':scope > summary').click();
   const group=goods.locator('.mx-calc-position');
   await group.locator(':scope > summary').getByText('230,118 руб.',{exact:true}).waitFor();
   await group.locator(':scope > summary').click();
   await group.getByText(/32[\s\u00a0\u202f]+874 руб\.\/т/).first().waitFor();
   await group.getByText('7 кг',{exact:true}).first().waitFor();
   assert.ok(await area.getByText(/предварительно.*округлен/i).first().isVisible());
   assert.equal(await area.getByRole('button',{name:'Сохранить версию',exact:true}).count(),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   await group.locator(':scope > summary').click();await goods.locator(':scope > summary').click();
   t.diagnostic('Width '+width+': exact preliminary fee 230.118 RUB, final release still guarded');
  }
  assert.deepEqual((await state()).calculation,baseline);
  await page.close();
 }finally{await browser.close();}
});

// Manual acceptance #20/#25–27: actual 1001 journal nomenclature positions,
// compact group summary, bounded rendering and the final position accessible.
test('Manual 29.12 item 1.16 calculation hierarchy at 1001 positions',{timeout:150000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,go,state}=await open(browser,'ООО Тысяча позиций',profiles.mixed);
  const post=payload=>page.evaluate(async payload=>{
   const r=await fetch('/api/journal-import?scenario=training&year=2026',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
   return {status:r.status,body:await r.json()};
  },payload);
  for(const [offset,count] of [[0,500],[500,500],[1000,1]]){
   const rows=Array.from({length:count},(_,index)=>{
    const i=offset+index+1;
    return ['production','2026-03-01','Мониторы учебная модель '+String(i).padStart(4,'0'),'26.20.17.110','20','УПД-'+i];
   });
   const payload={name:'Модели-'+offset+'.xlsx',file:draftXlsx([{name:'Журнал',rows:[['Вид операции','Дата','Наименование','Код','Количество','Документ'],...rows]}]).toString('base64')};
   const preview=await post(payload);
   assert.equal(preview.status,200,JSON.stringify(preview.body).slice(0,800));
   assert.equal(preview.body.summary.valid,count,JSON.stringify(preview.body.rows?.filter(r=>r.error).slice(0,3)));
   assert.ok(preview.body.proof);
   const saved=await post({...payload,proof:preview.body.proof});
   assert.equal(saved.status,200,JSON.stringify(saved.body));assert.equal(saved.body.count,count);
  }
  const baseline=await state();
  assert.equal(baseline.state.operations.length,1001);
  assert.equal(baseline.calculation.issues.length,0,JSON.stringify(baseline.calculation.issues.slice(0,5)));
  assert.equal(baseline.calculation.positions.length,1);
  assert.equal(baseline.calculation.positions[0].group,10);
  assert.equal(baseline.calculation.positions[0].remainingKg.numerator,'7007');
  assert.equal(baseline.calculation.positions[0].sourceIds.length,1001);
  await page.reload();await go('calculation');
  const goods=area.locator('.mx-calc-totals > .mx-calc-category').first();
  const group=goods.locator('.mx-calc-position').first();
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:width<600?844:900});
   await goods.locator(':scope > summary').click();await group.locator(':scope > summary').getByText(/7[\s\u00a0\u202f]+007 кг/).waitFor();
   await group.locator(':scope > summary').click();
   const nom=group.locator('.mx-calc-nomenclature');
   assert.equal(await nom.locator('.mx-calc-source').count(),0);
   await nom.locator(':scope > summary').click();
   await nom.locator('.mx-calc-source').first().waitFor();
   assert.equal(await nom.locator('.mx-calc-source').count(),50);
   await nom.getByRole('button',{name:'Далее',exact:true}).click();
   assert.equal(await nom.locator('.mx-calc-source').count(),50);
   const search=nom.getByRole('searchbox');
   await search.fill('Модель 1001'); // case-insensitive existing registry normalization
   assert.equal(await nom.locator('.mx-calc-source').count(),1);
   await nom.getByText('Мониторы учебная модель 1001',{exact:true}).waitFor();
   await nom.getByText('20 кг',{exact:true}).waitFor();
   await nom.getByText(/Группа № 10/).waitFor();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   await search.fill('');await nom.locator(':scope > summary').click();
   await group.locator(':scope > summary').click();await goods.locator(':scope > summary').click();
   // Fee view shows the same group's remaining mass and exact preliminary amount.
   await area.getByRole('button',{name:'Экосбор',exact:true}).click();
   await goods.locator(':scope > summary').click();
   await group.locator(':scope > summary').getByText(/7[\s\u00a0\u202f]+007 кг/).waitFor();
   assert.ok(await group.locator(':scope > summary').getByText(/Начислено экосбора/).isVisible());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   await area.getByRole('button',{name:'Утилизация',exact:true}).click();
   t.diagnostic('Width '+width+': 1001 actual distinct items, 50 rendered/page, exact 7007 kg and searchable model 1001');
  }
  const after=await state();
  assert.deepEqual(after.calculation,baseline.calculation);
  assert.deepEqual(after.state.operations,baseline.state.operations);
  await page.close();
 }finally{await browser.close();}
});

// Generated statutory HTML, not a new report-card UI or a repeated workflow test.
test('Manual 29.12 item 2.2 mass form HTML at four widths',{timeout:60000},async t=>{
 const {build750Draft}=await import('../core/pp750-report.mjs');
 const {print1990Or750Form}=await import('../core/pp1990-750-forms.mjs');
 const organization={id:'org',type:'legal',name:'ООО Учебный импорт',legalForm:'ООО',inn:'1234567890',kpp:'123456789',ogrn:'1234567890123',address:'Адрес испытания',registrationDocument:'Запись',okved:'22.22',okato:'12345678',oktmo:'12345678',phone:'123',preparerName:'Эколог',preparerPosition:'Специалист',roles:['importer']};
 const scope={organizationId:'org',year:2026,organization,attachments:[],serverEvidenceVerified:true};
 const item={...scope,id:'r',sourceRowId:'annual1',table:1,group:10,sourceVerified:true,experimentAnnualRouteVerified:true,origin:'import_non_eaeu',name:'Мониторы учебные с длинным наименованием',tnved:'8528000000',tnName:'Позиция',periodSplitVerified:true,normVerified:true,grossKg:'100',outsideExperimentKg:'50',experimentKg:'50',exportKg:'0',priorExportKg:'0',componentsKg:'0',selfComponentsKg:'0',transferredComponentsKg:'0',normPercent:35,prepaidKg:'5',paymentDocs:'Платеж',paymentEvidenceVerified:true};
 const draft=build750Draft({...scope,appendix:2,rows:[item]});
 const output=print1990Or750Form({status:'STAGING_PREPARED_REPORT',organizationId:'org',year:2026,formId:draft.formId,draft});
 assert.equal(output.status,'DOCUMENT_READY');
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();
  await page.setContent(output.content);
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:844});
   await page.getByText('Должность лица, заполняющего отчетность Специалист',{exact:true}).waitFor();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   const metrics=await page.locator('.mx-form-table-scroll').evaluateAll(elements=>elements.map(e=>{
    e.scrollLeft=e.scrollWidth;
    return {client:e.clientWidth,scroll:e.scrollWidth,right:e.scrollWidth-e.clientWidth-e.scrollLeft};
   }));
   assert.ok(metrics.every(e=>e.right<=2));
   if(width<600)assert.ok(metrics.every(e=>e.scroll>e.client));
   t.diagnostic('Width '+width+': complete fields, all columns accessible through local scroll');
  }
  await page.close();
 }finally{await browser.close();}
});

test('Manual 29.12 item 2.3 recycling report HTML at four widths',{timeout:60000},async t=>{
 const {build741Draft}=await import('../core/pp741-report.mjs');
 const {build742Draft}=await import('../core/pp742-report.mjs');
 const {build750Draft}=await import('../core/pp750-report.mjs');
 const {print1990Or750Form}=await import('../core/pp1990-750-forms.mjs');
 const {calculateBlock2Bundle}=await import('../core/block2-bundle.mjs');
 const {block2Fixture}=await import('../server/block2-integration-fixture.mjs');
 const {buildDraftRevision}=await import('../core/draft-revisions.mjs');
 const {exportPreparedReport}=await import('../core/prepared-report-export.mjs');
 const organization={id:'org',type:'legal',name:'ООО Учебный импорт',legalForm:'ООО',inn:'1234567890',kpp:'123456789',ogrn:'1234567890123',address:'Адрес испытания',registrationDocument:'Запись',okved:'22.22',okato:'12345678',oktmo:'12345678',phone:'123',preparerName:'Эколог',preparerPosition:'Специалист',roles:['producer','importer']};
 const scope={organizationId:'org',year:2026,organization,attachments:[],serverEvidenceVerified:true};
 const base={...scope,id:'r1',table:1,origin:'production_rf',name:blanket,okpd:'13.92.11.110',group:1,grossKg:'100000',normPercent:50,sourceVerified:true,classificationVerified:true,annual741RouteVerified:true,exportKg:'0',priorExportKg:'0',componentsKg:'0',defectiveKg:'0',secondaryProductKg:'0',selfComponentsKg:'0',transferredComponentsKg:'0',inputKg:'0',ownInputKg:'0',receivedInputKg:'0',sourceRefs:['invoice-1']};
 const massReport=build741Draft({...scope,appendix:1,rows:[base]});
 const f=block2Fixture(),calc=calculateBlock2Bundle({...f.trusted,priorExports:[],decisions:[],serverEvidenceVerified:true,allocationControl:{...f.trusted.allocationControl,serverReservationVerified:true}},f.trusted.rateData);
 const recycle={id:'recycle1',organizationId:'org',year:2026,group:1,table:1,massRowId:'r1',calculationRowId:'r1',sourceVerified:true,recyclingEvidenceVerified:true,currentKg:'4000',priorKg:'2000',priorReportVerified:true,selfRecycledKg:'0',contractRecycledKg:'4000',registryNumber:'registry',actRefs:'act1',contractRefs:'contract1',outputName:'Продукция',outputOkpd:'22.22.19',outputKg:'4000'};
 const annual=build742Draft({...scope,appendix:1,massReport,calculation:calc,rows:[recycle]});
 assert.equal(annual.status,'STAGING_REPORT_DRAFT',annual.reason);
 assert.ok(annual.tables[0].rows[0].groupTitle);
 const prepared={status:'STAGING_PREPARED_REPORT',organizationId:'org',year:2026,formId:annual.formId,sourceIds:['invoice-1'],officialReportAllowed:false,canFileWithAuthority:false,draft:annual};
 const revision={...buildDraftRevision({organizationId:'org',year:2026,reportId:'manual-742',sourceIds:prepared.sourceIds,body:prepared}),persisted:true};
 const report742=exportPreparedReport({prepared,revision,format:'html'});
 assert.equal(report742.status,'STAGING_EXPORT_PACKAGE',report742.reason);
 const mass750=build750Draft({...scope,appendix:2,rows:[{...base,id:'import',sourceRowId:'annual1',origin:'import_non_eaeu',experimentAnnualRouteVerified:true,tnved:'1234567890',tnName:'Позиция',periodSplitVerified:true,normVerified:true,grossKg:'100',outsideExperimentKg:'50',experimentKg:'50',normPercent:50,prepaidKg:'5',paymentDocs:'Платеж',paymentEvidenceVerified:true}]});
 const r={...scope,id:'u',sourceRowId:'import',table:1,group:1,sourceVerified:true,recyclingEvidenceVerified:true,currentKg:'30',priorKg:'5',priorReportVerified:true,selfRecycledKg:'0',contractRecycledKg:'30',registryNumber:'reg',actRefs:'act',contractRefs:'contract',outputName:'Продукция',outputOkpd:'22.22.19',outputKg:'30'};
 const rec750=build750Draft({...scope,appendix:3,massReport:mass750,rows:[r]});
 assert.equal(rec750.status,'STAGING_REPORT_DRAFT',rec750.reason);
 const report750=print1990Or750Form({status:'STAGING_PREPARED_REPORT',organizationId:'org',year:2026,formId:rec750.formId,draft:rec750});
 assert.equal(report750.status,'DOCUMENT_READY');
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();
  for(const [name,report] of [['742',report742],['750',report750]]){
   await page.setContent(report.content);
   for(const width of [320,390,777,1366]){
    await page.setViewportSize({width,height:844});
    assert.ok(await page.getByText('Раздел I. Общие сведения <1>',{exact:true}).isVisible());
    assert.ok(await page.getByText(/Должность лица, заполняющего отчетность/).first().isVisible());
    assert.ok(await page.getByText(/Группа № 1/).first().isVisible());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),name+' width '+width);
    const metrics=await page.locator('.mx-form-table-scroll').evaluateAll(elements=>elements.map(e=>{
     e.scrollLeft=e.scrollWidth;
     return {client:e.clientWidth,scroll:e.scrollWidth,right:e.scrollWidth-e.clientWidth-e.scrollLeft};
    }));
    assert.ok(metrics.length>0&&metrics.every(e=>e.right<=2));
    if(width<600)assert.ok(metrics.some(e=>e.scroll>e.client));
    t.diagnostic(name+' @ '+width+': section I, group name, locally accessible numbered columns');
   }
  }
  await page.close();
 }finally{await browser.close();}
});

test('Manual 29.12 item 2.4 fee report print layouts at four widths',{timeout:60000},async t=>{
 const {build741Draft}=await import('../core/pp741-report.mjs');
 const {build1990App1Draft,build1990App2Draft,PP1990_APP3_TABLES}=await import('../core/pp1990-report.mjs');
 const {annualImportReportEdition}=await import('../core/pp1990-edition.mjs');
 const {calculateBlock2Bundle}=await import('../core/block2-bundle.mjs');
 const {block2Fixture}=await import('../server/block2-integration-fixture.mjs');
 const {print1990Or750Form}=await import('../core/pp1990-750-forms.mjs');
 const rates=JSON.parse(await readFile(new URL('../data/pp1041.v2026-03-11.json',import.meta.url)));
 const organization={id:'org',type:'legal',name:'ООО Учебный импорт',legalForm:'ООО',inn:'1234567890',kpp:'123456789',ogrn:'1234567890123',address:'Адрес испытания',registrationDocument:'Запись',okved:'22.22',okato:'12345678',oktmo:'12345678',phone:'123',preparerName:'Эколог',preparerPosition:'Специалист',roles:['producer','importer']};
 const scope={organizationId:'org',year:2026,organization,attachments:[],serverEvidenceVerified:true};
 const base={...scope,id:'r1',table:1,origin:'production_rf',name:blanket,okpd:'13.92.11.110',group:1,grossKg:'100000',normPercent:50,sourceVerified:true,classificationVerified:true,annual741RouteVerified:true,exportKg:'0',priorExportKg:'0',componentsKg:'0',defectiveKg:'0',secondaryProductKg:'0',selfComponentsKg:'0',transferredComponentsKg:'0',inputKg:'0',ownInputKg:'0',receivedInputKg:'0',sourceRefs:['invoice-1']};
 const massReport=build741Draft({...scope,appendix:1,rows:[base]});
 const f=block2Fixture();
 const calculation=calculateBlock2Bundle({...f.trusted,priorExports:[],decisions:[],serverEvidenceVerified:true,rows:[{...f.trusted.rows[0],currentKg:'0',priorKg:'0'}],allocationControl:undefined},f.trusted.rateData);
 const fee1=build1990App1Draft({...scope,massReport,calculation,rows:[{massRowId:'r1',calculationRowId:'r1',table:1}]});
 assert.equal(fee1.status,'STAGING_REPORT_DRAFT',fee1.reason);
 assert.ok(fee1.tables[0].rows[0].groupTitle);
 const releaseDate='2026-09-10';
 const mass2=build741Draft({...scope,appendix:2,releaseDate,rows:[{...base,releaseDate,origin:'import_non_eaeu',tnName:'Позиция',tnved:'8528000000',group:10,name:'Мониторы',grossKg:'100',normPercent:35,preRelease741RouteVerified:true,shipment:{kind:'goods',productListed:true,classificationVerified:true}}]});
 assert.equal(mass2.status,'STAGING_REPORT_DRAFT',mass2.reason);
 const fee2=build1990App2Draft({...scope,massReport:mass2,rateData:rates,rows:[{massRowId:'r1',table:1,group:10,preReleasePaymentRouteVerified:true}]});
 assert.equal(fee2.status,'STAGING_REPORT_DRAFT',fee2.reason);
 assert.ok(fee2.tables[0].rows[0].groupTitle);
 // Print-only schema fixture for app.3: not a repeat of the accepted financial workflow.
 const fee3={formId:'PP1990_APP3',organizationId:'org',year:2026,organization,attachments:[],applicableEdition:annualImportReportEdition({year:2026,submissionDate:'2027-04-15'}),
  tables:PP1990_APP3_TABLES.map(table=>({...table,rows:[{id:'row-'+table.table,group:10,groupTitle:'Группа № 10 «Оборудование и инструменты»',cells:table.columns.map(c=>({...c,value:'графа-'+c.number}))}]}))};
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();
  for(const draft of [fee1,fee2,fee3]){
   const report=print1990Or750Form({status:'STAGING_PREPARED_REPORT',organizationId:'org',year:2026,formId:draft.formId,draft});
   assert.equal(report.status,'DOCUMENT_READY',report.reason);
   await page.setContent(report.content);
   if(draft===fee3)assert.match(report.content,/2027-01-01|31 декабря 2027 г\./);
   for(const width of [320,390,777,1366]){
    await page.setViewportSize({width,height:844});
    assert.ok(await page.getByText('Должность лица, заполняющего расчет Специалист',{exact:true}).isVisible());
    assert.ok(await page.getByText('Должностное лицо, ответственное за представление расчета (Ф.И.О.)',{exact:true}).isVisible());
    assert.ok(await page.getByText(/Группа №/).first().isVisible());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),draft.formId+' width '+width);
    const metrics=await page.locator('.mx-form-table-scroll').evaluateAll(elements=>elements.map(e=>{
     e.scrollLeft=e.scrollWidth;
     return {client:e.clientWidth,scroll:e.scrollWidth,right:e.scrollWidth-e.clientWidth-e.scrollLeft};
    }));
    assert.ok(metrics.length>0&&metrics.every(e=>e.right<=2));
    if(width<600)assert.ok(metrics.some(e=>e.scroll>e.client));
    t.diagnostic(draft.formId+' @ '+width+': complete fields, all columns accessible through local scroll');
   }
  }
  await page.close();
 }finally{await browser.close();}
});

test('Manual 29.12 item 2.5 export attachment form HTML at four widths',{timeout:60000},async t=>{
 const {build1486UnconfirmedDrafts}=await import('../core/pp1486-report.mjs');
 const {buildDraftRevision}=await import('../core/draft-revisions.mjs');
 const {exportPreparedReport}=await import('../core/prepared-report-export.mjs');
 const documents=['DT','CN23','STAT'].map(type=>({id:'doc-'+type,organizationId:'org',sourceLineKey:'row-'+type,
  type,destination:type==='STAT'?'EAEU':'NON_EAEU',actualExportDate:'2026-03-01',
  tnved:'3923210000',tnvedName:'Пакеты с длинным описанием',description:'Пакеты',
  declarationNumber:'DT-test',cn23RegistrationNumber:'CN23-test',postalTrackingNumber:'AB123456789RU',statFormRegistrationNumber:'STAT-test',
  netKg:'40.125',grossKg:'41.250',additionalUnitApplicable:false,thirdParty:false}));
 const result=build1486UnconfirmedDrafts({organizationId:'org',year:2026,documents});
 assert.equal(result.status,'STAGING_UNCONFIRMED_EXPORT_DRAFTS',result.reason);
 assert.equal(result.publicationAllowed,false);
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();
  for(const form of result.forms){
   const sourceIds=form.table.rows.map(row=>row.id),draft={formId:form.formId,year:2026,forms:[form],officialReportAllowed:false,canFileWithAuthority:false};
   const prepared={status:'STAGING_PREPARED_REPORT',organizationId:'org',year:2026,formId:form.formId,sourceIds,draft,officialReportAllowed:false,canFileWithAuthority:false};
   const revision={...buildDraftRevision({organizationId:'org',year:2026,reportId:form.formId,sourceIds,body:prepared}),persisted:true};
   const report=exportPreparedReport({prepared,revision,format:'html'});
   assert.equal(report.status,'STAGING_EXPORT_PACKAGE',report.reason);
   await page.setContent(report.content);
   for(const width of [320,390,777,1366]){
    await page.setViewportSize({width,height:844});
    assert.ok(await page.getByText(form.table.title,{exact:true}).isVisible());
    assert.ok(await page.getByText('40.125',{exact:true}).isVisible());
    assert.ok(await page.getByText(form.table.notes[0].text,{exact:true}).isVisible());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
    const metrics=await page.locator('.mx-form-table-scroll').evaluateAll(elements=>elements.map(e=>{
     e.scrollLeft=e.scrollWidth;
     return {client:e.clientWidth,scroll:e.scrollWidth,right:e.scrollWidth-e.clientWidth-e.scrollLeft};
    }));
    assert.ok(metrics.length>0&&metrics.every(e=>e.right<=2));
    if(width<600)assert.ok(metrics.some(e=>e.scroll>e.client));
    t.diagnostic(form.formId+' @ '+width+': official title, notes, original exact net mass, all columns accessible');
   }
  }
  await page.close();
 }finally{await browser.close();}
});

test('Manual 29.12 item 2.7 PP1991 production forms at four widths',{timeout:60000},async t=>{
 const {build1991DeclaredBalance,build1991DeclaredProduction}=await import('../core/pp1991-report.mjs');
 const {buildDraftRevision}=await import('../core/draft-revisions.mjs');
 const {exportPreparedReport}=await import('../core/prepared-report-export.mjs');
 const organization={id:'org',type:'legal',name:'ООО Учебное производство',legalForm:'ООО',inn:'1234567890',kpp:'123456789',ogrn:'1234567890123',address:'Адрес испытания',registrationDocument:'Запись',okved:'22.22',okato:'12345678',oktmo:'12345678',phone:'123',preparerName:'Эколог',preparerPosition:'Специалист',roles:['producer']};
 const scope={organizationId:'org',year:2026,organization,attachments:[]};
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();
  for(const procedure of ['ROP','SHARE']){
   const row={...scope,id:'a',sourceLineId:'a',productKey:'p',procedure,productName:'Продукция',productOkpd2:'22.22.19',secondaryName:'Сырье',secondaryOkpd2:'38.32.33',totalRawMassKg:'100.125',ropBaseMassKg:'19.500',totalUsedSecondaryKg:'30.125',eligibleUsedSecondaryKg:'20.125',usedEligibleSecondaryKg:'30.125',openingStockKg:'10',receivedKg:'30.125',otherInKg:'0',otherOutKg:'0',closingStockKg:'10'};
   const balance=build1991DeclaredBalance({...scope,procedure,rows:[row]});
   const draft=build1991DeclaredProduction({...scope,procedure,balance,applicationDate:procedure==='ROP'?'2027-03-15':'2026-12-29',technicalRevision:{formId:'PP1991_'+procedure+'_TECHNICAL',version:1,digest:'a'.repeat(64)}});
   assert.equal(draft.status,'STAGING_DECLARED_PRODUCTION_DRAFT',draft.reason);
   const sourceIds=['a'],prepared={status:'STAGING_PREPARED_REPORT',organizationId:'org',year:2026,formId:draft.formId,sourceIds,draft,officialReportAllowed:false,canFileWithAuthority:false};
   const revision={...buildDraftRevision({organizationId:'org',year:2026,reportId:draft.formId,sourceIds,body:prepared}),persisted:true};
   const report=exportPreparedReport({prepared,revision,format:'html'});
   assert.equal(report.status,'STAGING_EXPORT_PACKAGE',report.reason);
   await page.setContent(report.content);
   for(const width of [320,390,777,1366]){
    await page.setViewportSize({width,height:844});
    assert.ok(await page.getByText('Раздел I. Общие сведения <1>',{exact:true}).isVisible());
    assert.ok(await page.getByText('7. Идентификационный номер в реестре подтверждений',{exact:true}).isVisible());
    assert.ok(await page.getByText('100.125',{exact:true}).isVisible());
    if(procedure==='ROP')assert.ok(await page.locator('.mx-form-table-scroll tbody tr td:nth-child(3)').textContent()==='20');
    const metrics=await page.locator('.mx-form-table-scroll').evaluate(e=>{e.scrollLeft=e.scrollWidth;return {client:e.clientWidth,scroll:e.scrollWidth,right:e.scrollWidth-e.clientWidth-e.scrollLeft};});
    assert.ok(metrics.right<=2);
    if(width<600)assert.ok(metrics.scroll>metrics.client);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),procedure+' '+width);
    t.diagnostic(procedure+' '+width+': section I, exact raw mass, accessible columns');
   }
  }
  await page.close();
 }finally{await browser.close();}
});

test('Manual 29.12 item 2.7 ROP filing date editor accepts next calendar year',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const app=await open(browser,'ООО Дата заявления РОП',profiles.mixed);
  await app.go('reports');
  const card=app.area.locator('details.mx-report').filter({has:app.page.locator('summary').getByText('Подтверждение использования вторсырья для РОП',{exact:true})});
  if(await card.getAttribute('open')===null)await card.locator(':scope > summary').click();
  const date=card.locator('input[name=productionDate]');
  for(const width of [320,390,777,1366]){
   await app.page.setViewportSize({width,height:844});
   await date.fill('2027-03-15');
   assert.ok(await date.evaluate(e=>e.validity.valid));
   assert.equal(await date.inputValue(),'2027-03-15');
   assert.ok(await app.page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': next-year ROP application date accepted');
  }
  await app.page.close();
 }finally{await browser.close();}
});

test('Manual 29.12 item 2.8a organization signer fields persist separately at four widths',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const app=await open(browser,'ООО Подписант',profiles.mixed);
  await app.go('organization');
  for(const width of [320,390,777,1366]){
   await app.page.setViewportSize({width,height:844});
   const signer=app.area.locator('input[name=signerName]'),authority=app.area.locator('input[name=signerAuthority]');
   await signer.fill('Иванов Иван Иванович');await authority.fill('Доверенность № 7 от 01.12.2026');
   assert.ok(await signer.isVisible());assert.ok(await authority.isVisible());
   assert.ok(await app.page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': separate optional signer and authority inputs');
  }
  await app.area.getByRole('button',{name:'Сохранить и перейти к учёту'}).click();
  const saved=await app.state();
  assert.equal(saved.profile.signerName,'Иванов Иван Иванович');
  assert.equal(saved.profile.signerAuthority,'Доверенность № 7 от 01.12.2026');
  assert.equal(saved.profile.preparerName,'Эколог');
  await app.page.reload();await app.go('organization');
  assert.equal(await app.area.locator('input[name=signerName]').inputValue(),'Иванов Иван Иванович');
  assert.equal(await app.area.locator('input[name=signerAuthority]').inputValue(),'Доверенность № 7 от 01.12.2026');
  await app.page.close();
 }finally{await browser.close();}
});

test('Manual 29.12 item 2.8b actual import date appears only for imported supplies',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,tab,button,state}=await open(browser,'ООО Дата ввоза',profiles.mixed);
  await tab('Поставки');await button('＋ Добавить операцию').click();
  const form=area.locator('.mx-journal-editor'),type=form.locator('select[name=type]'),panel=form.locator('.mx-import-date');
  await type.selectOption('production');assert.equal(await panel.isVisible(),false);
  await type.selectOption('nonEaeu');
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:844});
   assert.ok(await panel.isVisible());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': separate import date control, no horizontal overflow');
  }
  const input={type:'nonEaeu',date:'2026-12-31',importDate:'2026-12-01',name:'Брюки',code:'6103490001',reference:'ДТ-импорт',quantity:'20',packagingStatus:'none',version:(await state()).state.version};
  const save=async input=>page.evaluate(async input=>{const r=await fetch('/api/operation?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(input)});return {status:r.status,result:await r.json()};},input);
  assert.equal((await save({...input,importDate:'2026-02-31'})).status,422);
  const saved=await save(input);assert.equal(saved.status,200,JSON.stringify(saved.result));
  const result=(await state()).state.operations[0];assert.equal(result.importDate,'2026-12-01');assert.equal(result.date,'2026-12-31');
  await page.reload();await tab('Поставки');
  await area.getByText('Брюки',{exact:true}).waitFor();
  await page.close();
 }finally{await browser.close();}
});

test('Manual 29.12 item 2.8c optional PP868 product and package fields persist',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,button,tab,state}=await open(browser,'ООО Сведения 868',profiles.mixed);
  await tab('Номенклатура');await button('Добавить позицию').click();
  const form=area.locator('.mx-nom-compact-form');
  await form.locator('[name=type]').selectOption('eaeu');
  await form.locator('[name=name]').fill(blanket);await form.locator('[name=code]').fill('6301209000');await form.locator('[name=unitMassKg]').fill('0.123456789');
  const main=form.locator(':scope > .mx-868-details');
  await main.locator('summary').click();
  await main.locator('[data-pp868=standard]').fill('ГОСТ 123');
  await main.locator('[data-pp868=trademark]').fill('Учебный знак');
  const packaging=form.locator('.mx-nom-packaging');
  await packaging.locator(':scope > summary').click();await button('Добавить упаковку').click();
  await packaging.getByLabel('Поиск упаковки по ПП № 2414').fill('PETE 33');
  const material=packaging.getByLabel('Материал и группа по ПП № 2414');await material.selectOption({index:1});
  await packaging.getByLabel('Обозначение по перечню').selectOption({index:1});
  await packaging.getByLabel('Масса упаковки на единицу продукции, кг').fill('0.012345678');
  const extra=packaging.locator('.mx-868-details');await extra.locator('summary').click();
  await extra.locator('[data-pp868=packPurpose]').selectOption('2');await extra.locator('[data-pp868=packType]').selectOption('14');
  await extra.locator('[data-pp868=packCharacteristics]').selectOption('1');
  await extra.locator('[data-pp868=bodyMassGrams]').fill('10.123456789');
  await extra.locator('[data-pp868=extraPresence]').selectOption('no');
  await extra.locator('[data-pp868=closurePresence]').selectOption('yes');
  await extra.locator('[data-pp868=closureType]').selectOption('11');await extra.locator('[data-pp868=closureName]').selectOption('2');
  await extra.locator('[data-pp868=closureMassGrams]').fill('2.222221211');
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:844});
   assert.equal(await extra.locator('[data-pp868=extraMassGrams]').isVisible(),false);
   assert.ok(await extra.locator('[data-pp868=closureMassGrams]').isVisible());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': conditional optional PP868 fields, exact decimals, no page overflow');
  }
  await button('Сохранить упаковку').click();await button('Сохранить позицию').click();
  await page.getByText('Позиция сохранена.').waitFor();
  const saved=(await state()).nomenclature[0];
  assert.equal(saved.details.pp868.trademark,'Учебный знак');
  assert.equal(saved.details.packaging[0].pp868.bodyMassGrams,'10.123456789');
  assert.equal(saved.details.packaging[0].pp868.closureMassGrams,'2.222221211');
  assert.equal(saved.details.packaging[0].unitMassKg,'0.012345678');
  assert.equal(saved.details.packaging[0].pp868.extraMassGrams,undefined);
  await page.reload();await tab('Номенклатура');await area.getByRole('button',{name:'Изменить позицию'}).first().click();
  await main.locator('summary').click();assert.equal(await main.locator('[data-pp868=trademark]').inputValue(),'Учебный знак');
  await packaging.locator(':scope > summary').click();await button('Редактировать упаковку').click();
  await extra.locator('summary').click();assert.equal(await extra.locator('[data-pp868=bodyMassGrams]').inputValue(),'10.123456789');
  assert.equal((await state()).state.operations.length,0);
  await page.close();
 }finally{await browser.close();}
});

test('Manual 29.12 item 2.9 PP868 saved drafts from actual imported supply and nomenclature',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,go,state}=await open(browser,'ООО Формы 868',profiles.mixed);
  const api=async(path,method,input,params='')=>page.evaluate(async({path,method,input,params})=>{
   const r=await fetch('/api/'+path+'?scenario=training&year=2026'+params,{method,...(input===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(input)})});
   return {status:r.status,result:await r.json()};
  },{path,method,input,params});
  const materials=(await state()).packagingMaterials;
  const index=materials.findIndex(p=>p.group===33);
  assert.ok(index>=0);
  const material=materials[index],referenceMarking='PET/1';
  const pack={group:33,materialName:material.name,referenceMarking,actualMarking:'PET 01',unitMassKg:'0.012345678',pp868:{packPurpose:'2',packType:'14',packCharacteristics:'1',bodyMassGrams:'10.123456789',extraPresence:'no',closurePresence:'yes',closureType:'11',closureName:'2',closureMassGrams:'2.222221211',tnved:'3923300000',tnName:'Бутыли',packOkpd:'22.22.14.130',packOkpdName:'Бутылки'}};
  const item={type:'eaeu',code:'6301209000',name:blanket,unitMassKg:'0.123456789',pp868:{trademark:'Учебный знак',standard:'ГОСТ 123',tnName:'Одеяла'},packaging:[pack],version:0};
  const n=await api('nomenclature','PUT',item);assert.equal(n.status,201,JSON.stringify(n.result));
  const o=await api('operation','PUT',{type:item.type,code:item.code,name:item.name,date:'2026-03-01',reference:'УПД-868',quantity:'1000',version:(await state()).state.version,packagingRows:[{materialIndex:index,materialName:material.name,materialGroup:33,referenceMarking,actualMarking:'PET 01',quantity:'100'}]});
  assert.equal(o.status,200,JSON.stringify(o.result));
  await page.reload();await go('reports');
  for(const [form,widths] of [['PP868_APP4',22],['PP868_APP5',9]]){
   const saved=await api('report','POST',undefined,'&form='+form);
   assert.equal(saved.status,201,JSON.stringify(saved.result));
   const draft=saved.result.prepared.draft;assert.equal(draft.tables[0].columns.length,widths);assert.equal(draft.tables[0].rows.length,1);assert.equal(draft.canFileWithAuthority,false);
   const fields=Object.fromEntries(draft.tables[0].rows[0].cells.map(c=>[c.key,c.value]));
   assert.equal(fields[form.endsWith('4')?'totalMassGrams':'unitMassKg'],form.endsWith('4')?'12.345678':'0.123456789');
   const html=await page.evaluate(async({form,version})=>{const r=await fetch('/api/report?scenario=training&year=2026&form='+form+'&version='+version+'&format=html&preview=1');return {status:r.status,content:await r.text()};},{form,version:saved.result.revision.version});
   assert.equal(html.status,200);const preview=await browser.newPage();await preview.setContent(html.content);
   for(const width of [320,390,777,1366]){
    await preview.setViewportSize({width,height:844});
    assert.ok(await preview.locator('.mx-form-table-scroll').count());
    assert.ok(await preview.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
    const metrics=await preview.locator('.mx-form-table-scroll').evaluateAll(nodes=>nodes.map(e=>{e.scrollLeft=e.scrollWidth;return e.scrollWidth-e.clientWidth-e.scrollLeft;}));
    assert.ok(metrics.every(v=>v<=2));
    t.diagnostic(form+' '+width+': authentic draft, all columns accessible');
   }
   await preview.close();
  }
  assert.equal((await state()).history.filter(x=>x.report_id.startsWith('PP868_')).length,2);
  await page.close();
 }finally{await browser.close();}
});

test('Manual 29.12 item 2.10 live normative preview updates from corrected organization and partial drafts',{timeout:90000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,go,state}=await open(browser,'ООО Текущий предпросмотр',profiles.mixed);
  const api=async(path,method,input,params='')=>page.evaluate(async({path,method,input,params})=>{
   const r=await fetch('/api/'+path+'?scenario=training&year=2026'+params,{method,...(input===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(input)})});
   return {status:r.status,result:await r.json()};
  },{path,method,input,params});
  const result=await api('operation','PUT',{type:'production',date:'2026-03-01',name:'Мониторы, подключаемые к компьютеру',code:'26.20.17.110',reference:'УПД-10',quantity:'20',packagingStatus:'none',version:(await state()).state.version});
  assert.equal(result.status,200,JSON.stringify(result.result));
  await page.reload();await go('reports');
  const group=area.locator('details.mx-report').filter({has:page.locator('summary').getByText('Отчётность о массе товаров и упаковки',{exact:true})}).first();
  if(await group.getAttribute('open')===null)await group.locator(':scope > summary').click();
  await group.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const card=group.locator('.mx-report-form-card').filter({has:page.locator('[data-report-form=PP741_APP1]')});
  if(await card.getAttribute('open')===null)await card.locator(':scope > summary').click();
  await card.getByText('Предпросмотр нормативной формы',{exact:true}).waitFor();
  await card.getByText('Подписант и основание полномочий',{exact:true}).waitFor();
  assert.ok(await card.locator('.mx-report-document table').count());
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:844});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   const scroll=card.locator('.mx-report-table-scroll:visible').first();
   assert.ok(await scroll.count());
   t.diagnostic('Width '+width+': live document and source correction link visible');
  }
  await card.getByRole('button',{name:'Организация →',exact:true}).last().click();
  await area.locator('input[name=signerName]').fill('Иванов Иван Иванович');await area.locator('input[name=signerAuthority]').fill('Устав');
  await area.getByRole('button',{name:'Сохранить и перейти к учёту'}).click();
  await area.getByRole('navigation',{name:'Подразделы учёта'}).waitFor();
  await go('reports');
  await card.getByText('Предпросмотр нормативной формы',{exact:true}).waitFor();
  assert.equal(await card.getByText('Подписант и основание полномочий',{exact:true}).count(),0);
  assert.match(await card.locator('.mx-report-document').textContent(),/Иванов Иван Иванович/);
  assert.equal((await state()).history.filter(x=>x.report_id==='PP741_APP1').length,0);
  // Remove one optional reporting requisite; source rows remain present in a partial draft.
  const snapshot=await state();
  const update=await api('state','PUT',{name:snapshot.profile.name,grossKg:'0',version:snapshot.state.version,profileDetails:{registrationDocument:''}});
  assert.equal(update.status,200);
  const partial=await api('report-preview','GET',undefined,'&form=PP741_APP1');
  assert.equal(partial.status,200,JSON.stringify(partial.result));
  assert.equal(partial.result.partial,true);
  assert.equal(partial.result.canSavePartial,true);
  assert.match(partial.result.html,/Мониторы/);
  assert.equal(partial.result.draft.tables[0].rows[0].cells.find(c=>c.key==='grossKg').value,'20');
  await page.reload();await go('reports');
  if(await group.getAttribute('open')===null)await group.locator(':scope > summary').click();
  if(await card.getAttribute('open')===null)await card.locator(':scope > summary').click();
  await card.getByText('Предпросмотр нормативной формы',{exact:true}).waitFor();
  assert.equal(await card.locator('[data-report-form=PP741_APP1]').getAttribute('data-report-available'),'false');
  assert.equal(await card.getByRole('button',{name:'Подготовить черновик',exact:true}).count(),0);
  assert.equal(await card.getByRole('button',{name:'Сохранить предварительный черновик',exact:true}).count(),1);
  const saved=await api('report-preview','POST',undefined,'&form=PP741_APP1');
  assert.equal(saved.status,201,JSON.stringify(saved.result));
  assert.equal(saved.result.prepared.draft.partial,true);assert.equal(saved.result.canFileWithAuthority,false);
  await page.close();
 }finally{await browser.close();}
});

test('Manual 29.12 item 3.1 exact journal quantities and normative rounding at four widths',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,tab,go,state,button}=await open(browser,'ООО Точная масса журнала',profiles.mixed);
  const api=async(path,data)=>page.evaluate(async({path,data})=>{const r=await fetch('/api/'+path+'?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(data)});return {status:r.status,result:await r.json()};},{path,data});
  const item={type:'production',name:'Мониторы, подключаемые к компьютеру',code:'26.20.17.110',unitMassKg:'0.123456789',version:0};
  const created=await api('nomenclature',item);assert.equal(created.status,201);
  await page.reload();await tab('Поставки');await button('＋ Добавить операцию').click();
  const reuse=area.locator('select[name=nomenclatureId]'),units=area.getByLabel('Количество единиц',{exact:true}),form=area.locator('.mx-journal-editor');
  await reuse.selectOption(created.result.item.id);
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:844});await units.fill('3');
   assert.equal(await form.locator('input[name=quantity]').inputValue(),'0.370370367');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': exact unit multiplication, no page overflow');
  }
  const input={type:item.type,date:'2026-03-01',name:item.name,code:item.code,reference:'УПД-1',quantity:'0,300000001',packagingStatus:'none',version:(await state()).state.version};
  const first=await api('operation',input);assert.equal(first.status,200,JSON.stringify(first.result));
  const second=await api('operation',{...input,quantity:'0.3',reference:'УПД-2',version:(await state()).state.version});assert.equal(second.status,200,JSON.stringify(second.result));
  const current=await state();
  assert.equal(current.state.operations[0].quantity,'0.300000001');
  assert.equal(current.record.grossKg,'0.600000001');
  assert.equal(current.massByKind.producedGoodsKg,'0.600000001');
  assert.equal(current.calculation.analyticalRequiredKgExact,'0.21000000035');
  assert.equal(current.calculation.positions[0].grossKg,'0.600000001');
  // Explicitly discard the unsaved editor, then inspect current exact values.
  page.on('dialog',dialog=>dialog.accept());await page.reload();await go('calculation');
  await area.getByText(/Точная аналитическая масса до вычетов: 0,21000000035 кг/).waitFor();
  await page.close();
 }finally{await browser.close();}
});

test('Manual 29.12 item 3.2 period-aware PP2414 search and amendment evidence at four widths',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,tab,button}=await open(browser,'ООО Перечень 1782',profiles.mixed);
  await tab('Номенклатура');await button('Добавить позицию').click();
  const form=area.locator('.mx-nom-compact-form');
  await form.locator('[name=type]').selectOption('production');await form.locator('[name=name]').fill('Котлы водогрейные центрального отопления для производства горячей воды или пара низкого давления');await form.locator('[name=code]').fill('25.21.12');
  await form.locator('.mx-nom-rop-listed').waitFor();
  // Dismiss unsaved catalogue form and switch year explicitly.
  page.on('dialog',dialog=>dialog.accept());const changed=page.waitForResponse(r=>r.url().includes('/api/state?')&&r.url().includes('year=2027'));await page.locator('#period').selectOption('2027');await changed;
  await tab('Номенклатура');await button('Добавить позицию').click();
  const edit=area.locator('.mx-nom-compact-form');
  await edit.locator('[name=type]').selectOption('production');await edit.locator('[name=name]').fill('Котлы водогрейные центрального отопления для производства горячей воды или пара низкого давления');await edit.locator('[name=code]').fill('25.21.12');
  await edit.locator('.mx-nom-rop-not_listed').waitFor();
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:844});assert.ok(await edit.locator('.mx-nom-rop-not_listed').isVisible());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': PP1782 exclusion in 2027 visible without overflow');
  }
  await edit.locator('[name=type]').selectOption('nonEaeu');await edit.locator('[name=name]').fill('Поддоны деревянные, включая поддоны с бортами');await edit.locator('[name=code]').fill('4415202000');
  await edit.locator('.mx-nom-rop-listed').waitFor();
  await edit.getByText('Основание по ПП № 2414',{exact:true}).click();
  await edit.getByText(/С 01.01.2027 для импортируемых деревянных паллет/).waitFor();
  await page.close();
 }finally{await browser.close();}
});

test('Manual 29.12 item 3.3 scoped payment evidence and reports cannot leak or remain stale',{timeout:90000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 const pool=new Pool({connectionString:process.env.MIRLEX_STAGING_DATABASE_URL});
 try{
  const a=await open(browser,'ООО Изоляция А',profiles.mixed);
  const api=(page,path,method,input,params='')=>page.evaluate(async({path,method,input,params})=>{
   const r=await fetch('/api/'+path+'?scenario=training&year=2026'+params,{method,...(input===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(input)})});
   return {status:r.status,result:await r.json()};
  },{path,method,input,params});
  const supply={type:'production',date:'2026-03-01',name:'Мониторы, подключаемые к компьютеру',code:'26.20.17.110',reference:'УПД-А-изолирован',quantity:'1000',packagingStatus:'none',version:(await a.state()).state.version};
  const first=await api(a.page,'operation','PUT',supply);assert.equal(first.status,200);
  const payment={type:'payment',code:'',date:'2026-12-01',name:'Платёж А',reference:'ПП-А-1',quantity:'50.25',version:(await a.state()).state.version};
  assert.equal((await api(a.page,'operation','PUT',payment)).status,200);
  const s=await a.state(),op=s.state.operations.find(o=>o.type==='payment'),owner=s.profile.id;
  assert.equal(s.confirmedPaymentIds.length,0);
  assert.equal((await pool.query('select current_database() as name')).rows[0].name,'mirlex_cabinet2_test');
  const receipt='bank-receipt-isolation',transaction='transaction-isolation';
  await pool.query('insert into mirlex2_pp1990_750_source values ($1,2026,$2,$3,true),($1,2026,$4,$3,true)',[owner,op.id,'v1',receipt]);
  await pool.query("insert into mirlex2_pp1990_750_snapshot values ($1,2026,'PP1990_APP1',$2,$3,true)",[owner,{[op.id]:'v1',[receipt]:'v1'},{confirmedPayments:[{organizationId:owner,reportYear:2026,operationId:op.id,reference:op.reference,paymentDate:op.date,documentId:receipt,transactionId:transaction,formId:'APP1_T1',purpose:'annual_fee',verified:true,accountingReconciled:true,kopecks:'5025'}]}]);
  const confirmed=await a.state();
  assert.deepEqual(confirmed.confirmedPaymentIds,[op.id]);
  assert.equal(confirmed.calculation.paymentBalance.remainingKopecks,String(BigInt(confirmed.calculation.feeKopecks)-5025n));
  const saved=await api(a.page,'report','POST',undefined,'&form=PP868_APP5');assert.equal(saved.status,201,JSON.stringify(saved.result));
  const revision=saved.result.revision.version;
  const b=await open(browser,'ООО Изоляция Б',profiles.mixed);
  const isolated=await b.state();assert.notEqual(isolated.profile.id,owner);
  assert.equal(isolated.state.operations.length,0);assert.equal(isolated.confirmedPaymentIds.length,0);
  assert.equal(isolated.history.some(x=>x.report_id==='PP868_APP5'),false);
  const foreign=await api(b.page,'report','GET',undefined,'&form=PP868_APP5&version='+revision+'&format=json');
  assert.ok(foreign.status>=400,JSON.stringify(foreign.result));
  const foreignPreview=await api(b.page,'report-preview','GET',undefined,'&form=PP868_APP5');
  assert.equal(foreignPreview.status,200);assert.equal(foreignPreview.result.sourceIds.length,0);
  assert.doesNotMatch(JSON.stringify(foreignPreview.result),/УПД-А-изолирован|Мониторы, подключаемые/);
  const stale=await api(a.page,'operation','PUT',{...payment,id:op.id,quantity:'51.25',version:confirmed.state.version});
  assert.equal(stale.status,200,JSON.stringify(stale.result));
  const edited=await a.state();
  assert.equal(edited.confirmedPaymentIds.length,0);
  assert.equal(edited.calculation.paymentBalance.remainingKopecks,edited.calculation.feeKopecks);
  assert.equal(edited.totals.payment,'51.25');
  const otherYear=await a.page.evaluate(async version=>{
   const r=await fetch('/api/report?scenario=training&year=2027&form=PP868_APP5&version='+version+'&format=json');return r.status;
  },revision);
  assert.ok(otherYear>=400);
  await a.page.reload();await a.go('calculation');await a.area.getByRole('button',{name:'Экосбор',exact:true}).click();
  for(const width of [320,390,777,1366]){
   await a.page.setViewportSize({width,height:844});
   assert.ok(await a.area.locator('.mx-calc-payment > summary').getByText(/51,25/).isVisible());
   assert.ok(await a.page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': updated recorded payment, stale bank match excluded');
  }
  await b.page.close();await a.page.close();
 }finally{await pool.end();await browser.close();}
});

test('Manual 29.12 item 3.4 standalone packaging source resolves directly from PP868 draft',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,tab,go,state,button}=await open(browser,'ООО Упаковка 868',profiles.mixed);
  await tab('Номенклатура');await button('Добавить позицию').click();
  const form=area.locator('.mx-nom-compact-form');
  await form.locator('[name=type]').selectOption('eaeu');await form.locator('[name=name]').fill('Гофрированный картон');await form.locator('[name=code]').fill('PAP/20');await form.locator('[name=unitMassKg]').fill('0.012345678');
  await form.locator('.mx-nom-rop-listed').waitFor();
  const extra=form.locator(':scope > .mx-868-details:visible');
  await extra.locator('summary').click();
  await extra.locator('[data-pp868=actualMarking]').fill('PAP 20');
  await extra.locator('[data-pp868=packPurpose]').selectOption('3');
  await extra.locator('[data-pp868=packType]').selectOption('20');await extra.locator('[data-pp868=packCharacteristics]').selectOption('6');
  await extra.locator('[data-pp868=bodyMassGrams]').fill('12.345678');
  await extra.locator('[data-pp868=extraPresence]').selectOption('no');await extra.locator('[data-pp868=closurePresence]').selectOption('no');
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:844});assert.ok(await extra.locator('[data-pp868=actualMarking]').isVisible());
   assert.equal(await extra.locator('[data-pp868=closureMassGrams]').isVisible(),false);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': direct conditional packaging details visible');
  }
  await button('Сохранить позицию').click();await page.getByText('Позиция сохранена.').waitFor();
  const item=(await state()).nomenclature[0];assert.equal(item.details.pp868Packaging.bodyMassGrams,'12.345678');
  const op=await page.evaluate(async version=>{
   const r=await fetch('/api/operation?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({type:'eaeu',date:'2026-03-01',name:'Гофрированный картон',code:'',packagingMark:'PAP/20',packagingGroup:46,actualMarking:'PAP 20',quantity:'100',reference:'УПД-868',version})});
   return {status:r.status,result:await r.json()};
  },(await state()).state.version);
  assert.equal(op.status,200,JSON.stringify(op.result));
  const result=await page.evaluate(async()=>{
   const r=await fetch('/api/report-preview?scenario=training&year=2026&form=PP868_APP4');return r.json();
  });
  assert.equal(result.draft.tables[0].rows[0].nomenclatureId,item.id);
  assert.equal(result.draft.tables[0].rows[0].cells.find(c=>c.key==='totalMassGrams').value,'12.345678');
  await page.reload();await go('reports');
  const group=area.locator('details.mx-report').filter({has:page.locator('summary').getByText('Сведения о товарах и упаковке',{exact:true})});
  await group.locator(':scope > summary').click();await group.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const card=group.locator('.mx-report-form-card').filter({has:page.locator('[data-report-form=PP868_APP4]')});
  if(await card.getAttribute('open')===null)await card.locator(':scope > summary').click();
  await card.getByRole('button',{name:'Открыть позицию номенклатуры',exact:true}).first().click();
  await area.locator('.mx-nom-compact-form').waitFor();
  assert.equal(await area.locator('.mx-nom-compact-form [name=name]').inputValue(),'Гофрированный картон');
  await page.close();
 }finally{await browser.close();}
});

test('Manual 29.12 item 3.5 preliminary metrics and exact fee in report preview at four widths',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,go,state}=await open(browser,'ООО Предварительные показатели',profiles.mixed);
  const scope=await state();
  const result=await page.evaluate(async version=>{
   const r=await fetch('/api/operation?scenario=training&year=2026',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({type:'production',date:'2026-03-01',name:'Мониторы, подключаемые к компьютеру',code:'26.20.17.110',reference:'УПД-10',quantity:'20',packagingStatus:'none',version})});
   return r.status;
  },scope.state.version);assert.equal(result,200);
  await page.reload();await go('reports');
  const g=area.locator('details.mx-report').filter({has:page.locator('summary').getByText('Отчётность о массе товаров и упаковки',{exact:true})}).first();
  await g.locator(':scope > summary').click();await g.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const c=g.locator('.mx-report-form-card').filter({has:page.locator('[data-report-form=PP741_APP1]')});
  if(await c.getAttribute('open')===null)await c.locator(':scope > summary').click();
  await c.locator('.mx-report-metrics').getByText('20 кг',{exact:true}).waitFor();
  await c.locator('.mx-report-metrics').getByText('35 %',{exact:true}).waitFor();
  await c.locator('.mx-report-metrics').getByText('7 кг',{exact:true}).waitFor();
  const fee=area.locator('details.mx-report').filter({has:page.locator('summary').getByText('Расчёт экологического сбора',{exact:true})}).first();
  await fee.locator(':scope > summary').click();await fee.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const f=fee.locator('.mx-report-form-card').filter({has:page.locator('[data-report-form=PP1990_APP1]')});
  if(await f.getAttribute('open')===null)await f.locator(':scope > summary').click();
  await f.locator('.mx-report-metrics').getByText('230,118 руб.',{exact:true}).waitFor();
  await f.getByText(/Правило округления окончательной суммы требует подтверждения/).waitFor();
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:844});assert.ok(await f.locator('.mx-report-metrics').isVisible());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': 20 kg / 35% / 7 kg and precise preliminary fee');
  }
  await page.close();
 }finally{await browser.close();}
});

test('Manual 29.12 item 3.7 PP1991 base automatically tracks linked production mass',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,tab,go,state,button}=await open(browser,'ООО Точная ведомость вторсырья',profiles.mixed);
  const api=(path,method,input,params='')=>page.evaluate(async({path,method,input,params})=>{
   const r=await fetch('/api/'+path+'?scenario=training&year=2026'+params,{method,...(input===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(input)})});return {status:r.status,result:await r.json()};
  },{path,method,input,params});
  const source={type:'production',date:'2026-03-01',name:blanket,code:'13.92.11.110',reference:'Ведомость',quantity:'19.500000001',packagingStatus:'none',version:(await state()).state.version};
  const created=await api('operation','PUT',source);assert.equal(created.status,200);
  const op=(await state()).state.operations[0];
  await page.reload();await tab('Журнал');await button('Добавить запись').click();
  await area.locator('.mx-jrn-add-details > summary').click();await area.locator('select[name=type]').selectOption('secondary');
  await area.locator('select[name=sourceOperationId]').selectOption(op.id);
  await area.locator('select[name=materialProcedure]').selectOption('ROP');
  const mass=area.locator('input[name=material_ropBaseMassKg]');
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:844});assert.equal(await mass.inputValue(),'19.500000001');
   assert.ok(await mass.evaluate(el=>el.readOnly));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': ROP base directly from source, read-only');
  }
  const input={type:'secondary',date:'2026-03-02',name:'Вторсырьё',code:'',reference:'Баланс',quantity:'3.123456789',sourceOperationId:op.id,version:(await state()).state.version,secondaryDetails:{procedure:'ROP',sourceLineId:'v1',secondaryName:'Вторсырьё',secondaryOkpd2:'38.32.33',totalRawMassKg:'10.123456789',ropBaseMassKg:'999',totalUsedSecondaryKg:'3.123456789',eligibleUsedSecondaryKg:'2.123456789',openingStockKg:'1',receivedKg:'3.123456789',otherInKg:'0',otherOutKg:'0',closingStockKg:'1'}};
  const saved=await api('operation','PUT',input);assert.equal(saved.status,200,JSON.stringify(saved.result));
  const balance=await api('report-preview','GET',undefined,'&form=PP1991_ROP_APP1');
  assert.equal(balance.status,200,JSON.stringify(balance.result));
  assert.equal(balance.result.draft.tables[0].rows[0].cells.find(c=>c.key==='ropBaseMassKg').value,'19.500000001');
  assert.equal((await state()).state.operations[1].secondaryDetails.ropBaseMassKg,undefined);
  const changed=await api('operation','PUT',{...source,id:op.id,quantity:'19.499999999',version:(await state()).state.version});
  assert.equal(changed.status,200,JSON.stringify(changed.result));
  const revised=await api('report-preview','GET',undefined,'&form=PP1991_ROP_APP1');
  assert.equal(revised.result.draft.tables[0].rows[0].cells.find(c=>c.key==='ropBaseMassKg').value,'19.499999999');
  assert.equal(revised.result.draft.canFileWithAuthority,false);
  await page.close();
 }finally{await browser.close();}
});

test('Manual 29.12 item 3.8 SHARE scope separate from ROP list at four widths',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,go,state}=await open(browser,'ООО Доля сырья',profiles.mixed);
  const api=(path,method,input,params='')=>page.evaluate(async({path,method,input,params})=>{
   const r=await fetch('/api/'+path+'?scenario=training&year=2026'+params,{method,...(input===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(input)})});return {status:r.status,result:await r.json()};
  },{path,method,input,params});
  const producer={type:'production',date:'2026-03-01',name:'Цемент общестроительный',code:'23.51.12',reference:'Ведомость',quantity:'100',packagingStatus:'none',version:(await state()).state.version};
  const source=await api('operation','PUT',producer);assert.equal(source.status,200,JSON.stringify(source.result));
  const op=(await state()).state.operations[0];
  const secondary={type:'secondary',date:'2026-03-02',name:'Зольное сырьё',code:'',reference:'Баланс',quantity:'10',sourceOperationId:op.id,version:(await state()).state.version,secondaryDetails:{procedure:'SHARE',sourceLineId:'share-1',secondaryName:'Зольное сырьё',secondaryOkpd2:'38.32.33',totalRawMassKg:'100',usedEligibleSecondaryKg:'10',openingStockKg:'1',receivedKg:'10',otherInKg:'0',otherOutKg:'0',closingStockKg:'1'}};
  const result=await api('operation','PUT',secondary);assert.equal(result.status,200,JSON.stringify(result.result));
  const preview=await api('report-preview','GET',undefined,'&form=PP1991_SHARE_APP1');assert.equal(preview.status,200);
  assert.ok(preview.result.draft.productBalances[0].scopeCandidates.some(c=>c.act==='2094-р'&&c.minPercent===2.5));
  assert.ok(preview.result.draft.productBalances[0].scopeCandidates.some(c=>c.act==='2330-р'&&c.minPercent===6));
  assert.equal(preview.result.draft.canFileWithAuthority,false);
  await page.reload();await go('reports');
  const group=area.locator('details.mx-report').filter({has:page.locator('summary').getByText('Подтверждение доли вторичного сырья',{exact:true})});
  await group.locator(':scope > summary').click();await group.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const card=group.locator('.mx-report-form-card').filter({has:page.locator('[data-report-form=PP1991_SHARE_APP1]')});
  if(await card.getAttribute('open')===null)await card.locator(':scope > summary').click();
  await card.getByText(/2094-р позиция 26/).waitFor();await card.getByText(/2330-р позиция 1/).waitFor();
  await card.getByText('Виды закупаемых товаров по ПП № 1224',{exact:true}).click();
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:844});assert.ok(await card.getByText(/Контейнеры и урны для мусора/).isVisible());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   t.diagnostic('Width '+width+': separate candidate lists, procurement categories without ROP entitlement');
  }
  await page.close();
 }finally{await browser.close();}
});

// Final changed-chain check: exact decimal XLSX ingestion -> analytical mass -> statutory draft,
// not a repetition of the accepted 1.16 registry/pagination scenario.
test('Manual 29.12 final targeted exact large registry to current statutory draft',{timeout:150000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const {page,area,go,state}=await open(browser,'ООО Итоговый точный учёт',profiles.mixed);
  const api=(path,method,input,params='')=>page.evaluate(async({path,method,input,params})=>{
   const r=await fetch('/api/'+path+'?scenario=training&year=2026'+params,{method,...(input===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(input)})});
   return {status:r.status,result:await r.json()};
  },{path,method,input,params});
  for(const [offset,count] of [[0,500],[500,500],[1000,1]]){
   const rows=Array.from({length:count},(_,index)=>['production','2026-03-01','Мониторы точная модель '+(offset+index+1),'26.20.17.110','20.000000001','УПД-Т-'+(offset+index+1)]);
   const file=draftXlsx([{name:'Журнал',rows:[['Вид операции','Дата','Наименование','Код','Количество','Документ'],...rows]}]).toString('base64');
   const payload={name:'Точный-'+offset+'.xlsx',file};
   const preview=await api('journal-import','POST',payload);assert.equal(preview.status,200,JSON.stringify(preview.result).slice(0,800));
   assert.equal(preview.result.summary.valid,count);
   const saved=await api('journal-import','POST',{...payload,proof:preview.result.proof});assert.equal(saved.status,200,JSON.stringify(saved.result).slice(0,800));
   assert.equal(saved.result.count,count);
  }
  const baseline=await state();
  assert.equal(baseline.state.operations.length,1001);
  assert.ok(baseline.state.operations.every(r=>r.quantity==='20.000000001'));
  assert.equal(baseline.calculation.analyticalRequiredKgExact,'7007.00000035035');
  assert.equal(baseline.calculation.positions[0].sourceIds.length,1001);
  const preview=await api('report-preview','GET',undefined,'&form=PP741_APP1');
  assert.equal(preview.status,200,JSON.stringify(preview.result).slice(0,800));
  assert.equal(preview.result.draft.tables[0].rows.reduce((sum,row)=>sum+Number(row.cells.find(c=>c.key==='grossKg').value),0),20020);
  assert.match(preview.result.html,/Мониторы/);
  await page.reload();await go('reports');
  const group=area.locator('details.mx-report').filter({has:page.locator('summary').getByText('Отчётность о массе товаров и упаковки',{exact:true})}).first();
  if(await group.getAttribute('open')===null)await group.locator(':scope > summary').click();
  const card=group.locator('.mx-report-form-card').filter({has:page.locator('[data-report-form=PP741_APP1]')});
  if(await card.getAttribute('open')===null)await card.locator(':scope > summary').click();
  await card.getByText('Предпросмотр нормативной формы',{exact:true}).waitFor();
  for(const width of [320,390,777,1366]){
   await page.setViewportSize({width,height:844});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
   const scroll=card.locator('.mx-report-table-scroll:visible').first();
   assert.ok(await scroll.count());
   const reachable=await scroll.evaluate(e=>{e.scrollLeft=e.scrollWidth;return e.scrollWidth-e.clientWidth-e.scrollLeft<=2;});
   assert.ok(reachable);
   t.diagnostic('Width '+width+': 1001 exact imports, statutory table accessible');
  }
  const saved=await api('report','POST',undefined,'&form=PP741_APP1');
  assert.equal(saved.status,201,JSON.stringify(saved.result).slice(0,800));
  assert.equal(saved.result.prepared.journalSources.length,1001);
  assert.equal(saved.result.canFileWithAuthority,false);
  const exported=await page.evaluate(async version=>{const r=await fetch('/api/report?scenario=training&year=2026&form=PP741_APP1&version='+version+'&format=xlsx');return {status:r.status,size:(await r.arrayBuffer()).byteLength};},saved.result.revision.version);
  assert.equal(exported.status,200);assert.ok(exported.size>1000);
  const after=await state();assert.deepEqual(after.state.operations,baseline.state.operations);
  assert.equal(after.calculation.analyticalRequiredKgExact,baseline.calculation.analyticalRequiredKgExact);
  await page.close();
 }finally{await browser.close();}
});
