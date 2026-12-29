import {checkSupply} from './check-supply.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {storedZip,draftXlsx} from '../core/draft-xlsx.mjs';
import {recognizeOrganizationText} from '../server/work-file-import.mjs';

const base=process.env.MIRLEX_STAGING_TEST_URL||'http://127.0.0.1:3000';
const {chromium}=await import(process.env.MIRLEX_PLAYWRIGHT_PACKAGE||'playwright');
const pageWidth=960;
async function checkIntakeWidths(page,control){
 for(const width of [1200,960,640,480,320]){
  await page.setViewportSize({width,height:800});
  const right=await control.evaluate(input=>input.getBoundingClientRect().right);
  const overall=await page.evaluate(()=>document.documentElement.scrollWidth);
  assert.ok(right<=width+1&&overall<=width+1,JSON.stringify({width,right,overall}));
 }
 await page.setViewportSize({width:pageWidth,height:800});
}
const header=['Вид операции','Дата','Наименование','Код','Количество','Документ'];
const production=['production','04.03.2026','Одеяла','13.92.11.110','1500','Накладная XLSX'];
const payment=['payment','2027-01-15','Платёж за 2026','','10.21','Поручение XLSX'];
const workbook=(...tables)=>({
 name:'Журнал.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
 buffer:draftXlsx(tables.map(rows=>({name:'Данные журнала',rows:[header,...rows]})))
});
const contentType='application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
const xmlParagraph=text=>'<w:p><w:r><w:t>'+text+'</w:t></w:r></w:p>';
const organizationDocx=(kpp='0199AB001')=>({
 name:'Карточка.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 buffer:storedZip([
  ['[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="'+contentType+'"/></Types>'],
  ['word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+
   '<w:tbl><w:tr><w:tc>'+xmlParagraph('Полное наименование')+'</w:tc><w:tc>'+xmlParagraph('ООО Карточка Word')+'</w:tc></w:tr></w:tbl>'+
   ['ИНН: 0199999992','КПП: '+kpp,'ОГРН: 1260199999993','Юридический адрес: Испытательный адрес'].map(xmlParagraph).join('')+
   '</w:body></w:document>']
 ])
});
const docx=organizationDocx();

test('Word labels preserve missing and conflicting requisites',()=>{
 const result=recognizeOrganizationText('ИНН: 0199999992\nКПП\t0199ab001\nИНН: 7707083893\nОКПО: 01234567');
 assert.deepEqual(result.fields,{kpp:'0199AB001',okpo:'01234567'});
 assert.match(result.warnings.inn,/разные значения/);
});

test('Word → Excel preview → journal → calculation → downloaded report, isolated PostgreSQL',{timeout:90000},async()=>{
 const options=process.env.MIRLEX_CHROMIUM_BINARY?{executablePath:process.env.MIRLEX_CHROMIUM_BINARY}:undefined;
 const browser=await chromium.launch(options);
 try{
  const context=await browser.newContext({viewport:{width:pageWidth,height:800}});
  const page=await context.newPage();
  page.setDefaultTimeout(7500);
  await page.goto(base);
  await page.locator('#scenario').selectOption('training');
  const area=page.locator('#workspace');
  const field=name=>area.locator('input[name="'+name+'"]');
  const button=(name,root=area)=>root.getByRole('button',{name,exact:true});
  const go=key=>page.locator('[data-section="'+key+'"]').click();
  async function sessionHeaders(tab){
   const cookie=(await tab.context().cookies()).find(item=>item.name==='mirlex_demo');
   assert.ok(cookie?.value);
   return {Cookie:'mirlex_demo='+cookie.value};
  }
  const readState=()=>page.evaluate(async()=>await (await fetch('./api/state?scenario=training&year=2026')).json());
  const word=area.getByLabel('Карточка предприятия Word');
  await button('Карточка Word').click();
  await word.setInputFiles({name:'Карточка.doc',mimeType:'application/msword',
   buffer:await readFile(new URL('./acceptance/fixtures/organization-card.doc',import.meta.url))});
  const uploadWord=async()=>{
   await button('Загрузить карточку').click();
   await area.getByText('Реквизиты подставлены.',{exact:false}).waitFor();
  };
  await uploadWord();
  assert.equal(await field('name').inputValue(),'ООО Двоичный Word');
  assert.equal(await button('Ручной ввод').getAttribute('aria-pressed'),'true');
  await field('name').fill('ООО Введённое вручную');
  await button('Карточка Word').click();
  await word.setInputFiles(organizationDocx('0199AB002'));
  await checkIntakeWidths(page,word);
  const conflict=page.waitForEvent('dialog');
  const attempt=button('Загрузить карточку').click();
  await (await conflict).dismiss();
  await attempt;
  assert.equal(await field('name').inputValue(),'ООО Введённое вручную');
  await word.setInputFiles(docx);
  await uploadWord();
  assert.equal(await field('name').inputValue(),'ООО Карточка Word');
  assert.equal(await area.getByRole('table').count(),0);
  assert.equal(await field('preparerName').inputValue(),'');
  assert.equal((await readState()).state.visited,false);
  for(const [name,value] of Object.entries({preparerName:'Испытатель',legalForm:'ООО',registrationDocument:'Лист записи',
   okved:'13.92',okato:'12345678',oktmo:'12345678',phone:'+70000000000',preparerPosition:'Эколог'}))
   await field(name).fill(value);
  await area.locator('input[value=production]').check();
  await area.locator('input[value=eaeu]').check();
  await context.setOffline(true);
  await button('Сохранить и перейти к учёту').click();
  await page.locator('#status').getByText('Нет связи с сервером. Повторите попытку.').waitFor();
  assert.equal(await field('name').inputValue(),'ООО Карточка Word');
  await context.setOffline(false);
  await button('Сохранить и перейти к учёту').click();
  await area.getByRole('heading',{name:'Сводный журнал'}).waitFor();
  assert.equal(await button('Экспорт').count(),0);
  await button('Поставки').waitFor();
  const importBox=area.locator('.mx-journal-import');
  const choose=async file=>{if(!await importBox.count())await button('Загрузить Excel').click();await importBox.getByLabel('Книга Excel (.xlsx)').setInputFiles(file);};

  await context.setOffline(true);
  await choose(workbook([production]));
  await importBox.getByText('Нет связи с сервером. Повторите попытку.').waitFor();
  await context.setOffline(false);
  const dropped=workbook([production,production,['export','2026-03-04','Вывоз','','1','Экспорт XLSX']]);
  await importBox.locator('.mx-journal-drop').evaluate((target,bytes)=>{
   const dataTransfer=new DataTransfer();
   dataTransfer.items.add(new File([new Uint8Array(bytes)],'Журнал.xlsx'));
   target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer}));
  },[...dropped.buffer]);
  await importBox.getByText('Дубль операции в журнале или файле.').waitFor();
  await checkIntakeWidths(page,importBox.getByLabel('Книга Excel (.xlsx)'));
  await importBox.getByText('Операция недоступна для выбранных видов деятельности.').waitFor();
  const selectAll=importBox.getByRole('checkbox',{name:'Выбрать все готовые'});
  const validRow=importBox.getByRole('checkbox',{name:/Выбрать строку/}).first();
  assert.equal(await validRow.isChecked(),true);
  assert.equal(await importBox.getByRole('checkbox',{name:/Выбрать строку/}).nth(1).isDisabled(),true);
  await selectAll.uncheck();
  assert.equal(await validRow.isChecked(),false);
  assert.equal(await importBox.getByRole('button',{name:/^Внести в журнал/}).isDisabled(),true);
  await validRow.check();
  assert.equal(await selectAll.isChecked(),true);
  await selectAll.uncheck();
  await selectAll.check();
  assert.equal(await validRow.isChecked(),true);
  assert.equal((await readState()).state.operations.length,0);
  const supply=['eaeu','2026-04-04','Поставка XLSX','6301100000','20','ДТ XLSX'];
  // A separate organization exercises a partial commit without changing the main fixture.
  const partial=await browser.newPage();
  try{
   await partial.goto(base);
   await partial.locator('#scenario').selectOption('training');
   const headers=await sessionHeaders(partial);
   const endpoint=resource=>new URL('./api/'+resource+'?scenario=training&year=2026',base).href;
   const {state:initial}=await (await partial.request.get(endpoint('state'),{headers})).json();
   const saved=await partial.request.put(endpoint('state'),{headers,data:{name:'ООО Частичный импорт',grossKg:'0',version:initial.version,
    profileDetails:{inn:'0199999992',kpp:'0199AB001',ogrn:'1260199999993',address:'Испытательный адрес',preparerName:'Эколог',activities:['production','eaeu']}}});
   assert.equal(saved.status(),200);
   const fixture=workbook([production,supply,['export','2026-03-04','Вывоз','','1','Экспорт XLSX']]);
   const payload={name:fixture.name,file:fixture.buffer.toString('base64')};
   const preview=await (await partial.request.post(endpoint('journal-import'),{headers,data:payload})).json();
   assert.ok(preview.selectionProof);
   assert.equal(preview.summary.valid,2);
   assert.equal(preview.summary.invalid,1);
   for(const row of preview.rows.slice(0,2)){
    const {type,name,code,packagingMark}=row.input;
    const manual=await partial.request.post(endpoint('rop-classification'),{headers,data:{type,name,code,packagingMark}});
    assert.equal(manual.status(),200);
    assert.deepEqual((await manual.json()).classification,row.classification);
   }
   for(const selectedRows of [[2],[0,0],[],[999]]){
    const rejected=await partial.request.post(endpoint('journal-import'),{headers,data:{...payload,proof:preview.selectionProof,selectedRows}});
    assert.equal(rejected.status(),422);
   }
   const result=await partial.request.post(endpoint('journal-import'),{headers,data:{...payload,proof:preview.selectionProof,selectedRows:[1]}});
   assert.equal(result.status(),200);
   assert.equal((await result.json()).count,1);
   const {state:after}=await (await partial.request.get(endpoint('state'),{headers})).json();
   assert.equal(after.operations.length,1);
   assert.equal(after.operations[0].reference,'ДТ XLSX');
   const key=JSON.stringify([preview.rows[0].sheet,preview.rows[0].row]);
   const edits={[key]:{quantity:'1555',reference:'Исправленная накладная'}};
   const renewed=await (await partial.request.post(endpoint('journal-import'),{headers,data:{...payload,edits}})).json();
   const tampered=await partial.request.post(endpoint('journal-import'),{headers,data:{...payload,edits:{[key]:{quantity:'999'}},proof:renewed.selectionProof,selectedRows:[0]}});
   assert.equal(tampered.status(),409);
   const imported=await partial.request.post(endpoint('journal-import'),{headers,data:{...payload,edits,proof:renewed.selectionProof,selectedRows:[0]}});
   assert.equal(imported.status(),200);
   const {state:updated}=await (await partial.request.get(endpoint('state'),{headers})).json();
   const corrected=updated.operations.find(op=>op.reference==='Исправленная накладная');
   assert.equal(corrected.quantity,'1555');
   assert.equal(corrected.workbookSource.row,preview.rows[0].row);
   const replayPreview=await (await partial.request.post(endpoint('journal-import'),{headers,data:payload})).json();
   assert.match(replayPreview.rows[0].error,/исходной книги уже импортирована/);
  }finally{await partial.close();}
  const custom={name:'Моя книга.xlsx',mimeType:workbook([production]).mimeType,buffer:draftXlsx([{name:'Мой лист',rows:[
   ['Операция','Дата выпуска','Товар','Код товара','Вес','Накладная','Примечание'],
   [...production,'Внутреннее примечание'],[...supply,'Б'],[...payment,'В']
  ]}])};
  await choose(custom);
  await importBox.getByText('Сопоставить столбцы Excel',{exact:true}).click();
  await importBox.getByLabel('Строка заголовков').selectOption('1');
  for(const [index,label] of header.entries())
   await importBox.getByLabel(label,{exact:true}).selectOption(String(index));
  await importBox.getByRole('button',{name:'Проверить сопоставление'}).click();
  await importBox.getByRole('button',{name:'Внести в журнал (3)',exact:true}).waitFor();
  await importBox.getByRole('checkbox',{name:/Выбрать строку/}).first().uncheck();
  await importBox.getByRole('button',{name:'Внести в журнал (2)',exact:true}).waitFor();
  await importBox.getByRole('button',{name:'Изменить строку',exact:true}).first().click();
  const edit=importBox.locator('form');
  await edit.getByLabel('Наименование',{exact:true}).fill('Уточнённая строка');
  await checkIntakeWidths(page,edit.getByLabel('Наименование',{exact:true}));
  await edit.getByRole('button',{name:'Проверить строку'}).click();
  const correctedRow=importBox.locator('.mx-journal-preview-card').filter({hasText:'Уточнённая строка'});
  await correctedRow.getByText('Подпадает под РОП',{exact:true}).waitFor();
  const correctedSelection=correctedRow.getByRole('checkbox');
  assert.equal(await correctedSelection.isChecked(),false);
  await correctedSelection.check();
  await correctedRow.getByText('Основание по ПП № 2414',{exact:true}).click();
  await correctedRow.getByText(/2026 · 30 %/).waitFor();
  await checkIntakeWidths(page,importBox.getByLabel('Книга Excel (.xlsx)'));
  page.once('dialog',dialog=>dialog.dismiss());
  await importBox.getByRole('button',{name:'Удалить строку',exact:true}).last().click();
  assert.equal(await importBox.getByRole('button',{name:'Удалить строку',exact:true}).count(),3);
  page.once('dialog',dialog=>dialog.accept());
  await importBox.getByRole('button',{name:'Удалить строку',exact:true}).last().click();
  await importBox.getByRole('button',{name:'Внести в журнал (2)',exact:true}).waitFor();
  page.once('dialog',dialog=>dialog.accept());
  await importBox.getByRole('button',{name:'Удалить выбранные строки'}).click();
  await importBox.getByText('В книге нет строк операций.').waitFor();
  await choose(workbook([production,supply],[payment]));
  await button('Отменить импорт',importBox).click();
  assert.equal((await readState()).state.operations.length,0);
  const pending=page.waitForResponse(response=>response.url().includes('/api/journal-import?'));
  await button('Предпросмотр',importBox).click();
  const proof=(await (await pending).json()).proof;
  await importBox.getByRole('checkbox',{name:/Выбрать строку/}).last().uncheck();
  await importBox.getByRole('button',{name:'Внести в журнал (2)',exact:true}).click();
  await page.getByText('Импортировано операций: 2.').waitFor();
  const remaining=importBox.getByRole('checkbox',{name:/Выбрать строку/});
  await remaining.first().waitFor();
  await page.waitForFunction(()=>document.querySelectorAll('.mx-journal-import input[aria-label^="Выбрать строку"]').length===1);
  assert.equal((await readState()).state.operations.length,2);
  assert.equal(await remaining.isChecked(),false);
  await remaining.check();
  await importBox.getByRole('button',{name:'Внести в журнал (1)',exact:true}).click();
  await page.getByText('Импортировано операций: 1.').waitFor();
  assert.equal(await importBox.getByRole('button',{name:/^Внести в журнал/}).count(),0,'Confirmed preview must not remain actionable');
  const headers=await sessionHeaders(page);
  const replay=await page.request.post(new URL('./api/journal-import?scenario=training&year=2026',base).href,
   {headers,data:{name:'Журнал.xlsx',file:workbook([production,supply],[payment]).buffer.toString('base64'),proof}});
  assert.equal(replay.status(),409);
  await page.reload();
  await area.locator('article').filter({hasText:'Накладная XLSX'}).getByText('04.03.2026').waitFor();
  const operation=area.locator('article').filter({hasText:'Накладная XLSX'});
  await operation.locator('.mx-entry-more > summary').click();
  const fileLink=operation.getByRole('link',{name:'Журнал.xlsx'});
  const originalUrl=new URL(await fileLink.getAttribute('href'),base).href;
  const original=await page.request.get(originalUrl,{headers});
  assert.deepEqual(await original.body(),workbook([production,supply],[payment]).buffer);
  const foreign=await browser.newPage();
  await foreign.goto(base);
  const foreignState=new URL('./api/state?scenario=training&year=2026',base).href;
  const foreignHeaders=await sessionHeaders(foreign);
  assert.notDeepEqual(foreignHeaders,headers);
  const {state:empty}=await (await foreign.request.get(foreignState,{headers:foreignHeaders})).json();
  const saved=await foreign.request.put(foreignState,{headers:foreignHeaders,data:{name:'ООО Другая организация',grossKg:'0',version:empty.version,
   profileDetails:{inn:'0199999992',kpp:'0199AB001',ogrn:'1260199999993',address:'Испытательный адрес',
    preparerName:'Эколог',activities:['production']}}});
  assert.equal(saved.status(),200);
  assert.equal((await foreign.request.get(originalUrl,{headers:foreignHeaders})).status(),404);
  await foreign.close();
  await button('История изменений',operation).click();
  await area.getByRole('cell',{name:'Накладная XLSX'}).waitFor();

  await choose(workbook([production]));
  await importBox.getByText('Дубль операции в журнале или файле.').waitFor();
  await go('organization');
  await area.locator('input[value=eaeu]').uncheck();
  await button('Сохранить и перейти к учёту').click();
  await button('Поставки').click();
  await checkSupply(area,'eaeu','2026-04-04','ДТ XLSX');
  await button('＋ Добавить операцию').click();
  assert.deepEqual(await area.locator('select[name=type] option').evaluateAll(options=>options.map(option=>option.value)),['production']);
  await button('Отмена').click();
  await go('overview');
  const period=page.locator('#period');
  await context.setOffline(true);
  await period.selectOption('2027');
  await page.locator('#status').getByText('Нет связи с сервером. Отчётный год не изменён.').waitFor();
  assert.equal(await period.inputValue(),'2026');
  await context.setOffline(false);
  const resumed=page.waitForResponse(response=>response.url().includes('/api/state?scenario=training&year=2027'));
  await period.selectOption('2027');
  const response=await resumed;
  assert.equal(response.status(),200);
  assert.equal((await response.json()).year,2027);
  await area.getByText(/2028 г\./).first().waitFor();
  await go('accounting');
  await button('Поставки').click();
  await area.getByText('Операций по выбранным условиям нет.').waitFor();
  await go('overview');
  await page.locator('#period').selectOption('2026');
  await area.getByText(/2027 г\./).first().waitFor();
  await go('accounting');
  await button('Поставки').click();
  const historicalSupply=area.locator('article').filter({hasText:'ДТ XLSX'});
  await button('Изменить',historicalSupply).click();
  await area.getByRole('textbox',{name:'Наименование'}).fill('Правка, которую отменили');
  await button('Отмена').click();
  await checkSupply(area,'eaeu','2026-04-04','ДТ XLSX');
  await button('Архивировать',historicalSupply).click();
  await button('Отмена').click();
  await button('Архивировать',historicalSupply).click();
  await button('Подтвердить архивирование').click();
  await button('Журнал').click();
  await area.getByRole('checkbox',{name:'Показать архивные операции'}).check();
  await area.locator('article').filter({hasText:'ДТ XLSX'}).getByText('04.04.2026').waitFor();
  await go('calculation');
  await area.getByRole('heading',{name:'РОП-Расчёт'}).waitFor();
  await area.getByText(/450 кг/).first().waitFor();
  await go('reports');
  await area.getByRole('heading',{name:'РОП-Отчётность'}).waitFor();
  const reportState=await readState();
  assert.ok(reportState.forms.includes('PP741_APP1'),JSON.stringify({
   forms:reportState.forms,issues:reportState.calculation.issues,warning:reportState.calculation.reportWarning
  }));
  await area.locator('details.mx-report > summary').getByText('Отчётность о массе товаров и упаковки',{exact:true}).click();
  await button('Подготовить черновик').click();
  await area.getByRole('heading',{name:'История черновиков'}).waitFor();
  const download=page.waitForEvent('download');
  await area.getByRole('link',{name:'HTML',exact:true}).first().click();
  assert.match((await download).suggestedFilename(),/\.html$/);
 }finally{await browser.close();}
});

test('Twenty batches of 500, concurrent tabs, lost response and journal performance',{timeout:150000},async t=>{
 const browser=await chromium.launch(process.env.MIRLEX_CHROMIUM_BINARY?{executablePath:process.env.MIRLEX_CHROMIUM_BINARY}:undefined);
 try{
  const context=await browser.newContext({viewport:{width:1200,height:800}});
  const first=await context.newPage();
  first.setDefaultTimeout(15000);
  await first.goto(base);
  await first.locator('#scenario').selectOption('training');
  const firstArea=first.locator('#workspace');
  for(const [name,value] of Object.entries({name:'ООО Большой журнал',inn:'0199999992',kpp:'987654321',
   ogrn:'1260199999993',address:'Испытательный адрес',preparerName:'Эколог',legalForm:'ООО',
   registrationDocument:'Лист записи',okved:'13.92',okato:'12345678',oktmo:'12345678',
   phone:'+70000000000',preparerPosition:'Эколог'}))await firstArea.locator('[name="'+name+'"]').fill(value);
  await firstArea.locator('[value=production]').check();
  await firstArea.locator('[value=packaging]').check();
  await firstArea.getByRole('button',{name:'Сохранить и перейти к учёту'}).click();
  await firstArea.getByRole('heading',{name:'Сводный журнал'}).waitFor();
  await firstArea.getByRole('button',{name:'Платежи',exact:true}).click();
  await firstArea.getByRole('button',{name:'＋ Добавить платёж',exact:true}).click();
  const amount=firstArea.locator('[name=quantity]');
  await amount.fill('99999999.99');
  assert.equal(await amount.evaluate(input=>input.checkValidity()),true);
  await amount.fill('100000000');
  assert.equal(await amount.evaluate(input=>input.validity.patternMismatch),true);
  await firstArea.getByRole('button',{name:'Отмена',exact:true}).click();
  await firstArea.getByRole('button',{name:'Журнал',exact:true}).click();
  const second=await context.newPage();
  second.setDefaultTimeout(15000);
  await second.goto(base);
  await second.locator('#scenario').selectOption('training');
  await second.locator('[data-section=accounting]').click();
  const importBox=page=>page.locator('.mx-journal-import');


  const metrics={};
  async function measure(key,operation){
   const start=performance.now();
   await operation();
   metrics[key]=Math.round(performance.now()-start);
  }
  const batch=(offset,length)=>workbook(Array.from({length},(_,index)=>{
   const n=String(offset+index+1).padStart(4,'0');
   return ['production','2026-03-01','Одеяла','13.92.11.110','10','Накладная '+n];
  }));
  async function preview(page,file){
   const box=importBox(page);
   if(!await box.count())await page.getByRole('button',{name:'Загрузить Excel',exact:true}).click();
   await box.getByLabel('Книга Excel (.xlsx)').setInputFiles(file);
  }
  const confirmed=page=>importBox(page).getByRole('button',{name:/^Внести в журнал/});
  await preview(first,batch(0,501));
  await importBox(first).getByText(/В книге больше 500 строк операций/).waitFor();
  assert.equal(await confirmed(first).count(),0);
  await measure('preview500',async()=>{
   await preview(first,batch(0,500));
   await confirmed(first).waitFor();
  });
  const box=importBox(first);
  await box.getByRole('button',{name:'Следующие строки'}).click();
  await box.getByText('Строки предпросмотра 51–100 из 500').waitFor();
  assert.equal(await box.getByText(/^Накладная 0051 · /).count(),1);
  assert.equal(await box.locator('.mx-journal-preview-card').count(),50);
  await checkIntakeWidths(first,box.getByLabel('Книга Excel (.xlsx)'));
  await preview(second,batch(500,500));
  await confirmed(second).waitFor();
  await measure('commit500',async()=>{
   await confirmed(first).evaluate(control=>{control.click();control.click();});
   await first.locator('#status').getByText('Импортировано операций: 500.').waitFor();
  });
  await confirmed(second).click();
  await importBox(second).getByText('Журнал изменился. Откройте предпросмотр заново.').waitFor();
  await preview(second,batch(500,500));

  const persisted=Promise.withResolvers();
  await second.route('**/api/journal-import?*',async route=>{
   if(!route.request().postDataJSON().proof){await route.continue();return;}
   try{
    const cookie=(await context.cookies()).find(item=>item.name==='mirlex_demo');
    const response=await route.fetch({headers:{...await route.request().allHeaders(),cookie:'mirlex_demo='+cookie.value}});
    persisted.resolve({status:response.status(),body:await response.json()});
    await route.abort('failed');
   }catch(error){persisted.reject(error);}
  });
  await confirmed(second).click();
  assert.deepEqual(await persisted.promise,{status:200,body:{count:500}});
  await importBox(second).getByText('Нет связи с сервером. Повторите попытку.').waitFor();
  await second.close();
  const cookie=(await context.cookies()).find(item=>item.name==='mirlex_demo');
  assert.ok(cookie?.value);
  const headers={Cookie:'mirlex_demo='+cookie.value};
  const api=(resource,options={})=>fetch(new URL('./api/'+resource,base),{...options,
   headers:{...headers,'Content-Type':'application/json'}});
  const importRoute='journal-import?scenario=training&year=2026';
  const post=data=>api(importRoute,{method:'POST',body:JSON.stringify(data)});
  await measure('18AdditionalBatches',async()=>{
   for(let offset=1000;offset<10000;offset+=500){
    const fixture=batch(offset,500);
    const data={name:'Партия '+offset+'.xlsx',file:fixture.buffer.toString('base64')};
    const prepared=await post(data);
    assert.equal(prepared.status,200);
    const {proof,summary}=await prepared.json();
    assert.equal(summary.valid,500);
    assert.ok(proof);
    const committed=await post({...data,proof});
    assert.equal(committed.status,200,await committed.clone().text());
    assert.equal((await committed.json()).count,500);
   }
  });
  const replayFixture=batch(0,500);
  const replay=await post({name:'Другая копия.xlsx',file:replayFixture.buffer.toString('base64')});
  assert.equal((await replay.json()).proof,null);
  const readState=()=>first.evaluate(async()=>await (await fetch('./api/state?scenario=training&year=2026')).json());
  await measure('open10000',async()=>{
   await first.reload();
   await firstArea.getByText('Найдено: 10000',{exact:true}).waitFor();
  });
  const snapshot=await readState();
  assert.equal(snapshot.state.operations.length,10000);
  assert.equal(new Set(snapshot.state.operations.map(row=>row.reference)).size,10000);
  assert.equal(snapshot.documents.length,20);
  const savedOriginals=new Map(snapshot.documents.map(item=>[item.id,item]));
  for(let offset=0;offset<10000;offset+=500){
   const {documentId}=snapshot.state.operations[offset];
   assert.ok(savedOriginals.has(documentId));
   assert.ok(snapshot.state.operations.slice(offset,offset+500).every(row=>row.documentId===documentId));
   const original=await api('document?scenario=training&year=2026&version=1&id='+documentId);
   assert.equal(original.status,200);
   assert.equal(createHash('sha256').update(Buffer.from(await original.arrayBuffer())).digest('hex'),
    createHash('sha256').update(batch(offset,500).buffer).digest('hex'));
  }
  assert.equal(await firstArea.locator('article').count(),50);
  await firstArea.getByLabel('Выбрать все найденные').check();
  await firstArea.getByText('Выбрано: 10000',{exact:true}).waitFor();
  await firstArea.getByRole('button',{name:'Далее',exact:true}).click();
  assert.equal(await firstArea.locator('article input:checked').count(),50);
  await firstArea.getByRole('button',{name:'Снять выбор',exact:true}).click();
  await measure('scroll10000',async()=>{
   await first.evaluate(async()=>{
    window.scrollBy(0,2000);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   });
   assert.ok(await first.evaluate(()=>scrollY)>0);
  });
  const search=firstArea.getByRole('searchbox');
  await measure('search10000',async()=>{
   await search.fill('Накладная 10000');
   await firstArea.getByText('01.03.2026',{exact:true}).waitFor();
   assert.equal(await firstArea.locator('article').count(),1);
  });
  await firstArea.getByText('Фильтры и сортировка',{exact:true}).click();
  const dateFilter=firstArea.locator('.mx-date-text[aria-label="Дата с"]');
  await measure('filter10000',async()=>{
   await dateFilter.fill('01.04.2026');
   await firstArea.getByText('Операций по выбранным условиям нет.').waitFor();
   await dateFilter.fill('');
  });
  await measure('edit10000',async()=>{
   await firstArea.getByRole('button',{name:'Изменить',exact:true}).click();
   await firstArea.locator('[name=type]').selectOption('packaging');
   await firstArea.locator('[name=code]').fill('16.24.11.110');
   await firstArea.locator('[name=quantity]').fill('11');
   await firstArea.getByRole('button',{name:'Сохранить операцию',exact:true}).click();
   await first.locator('#status').getByText('Операция сохранена.').waitFor();
  });
  const afterEdit=await readState();
  assert.equal(afterEdit.calculation.requiredKg,30005.25);
  const changed=afterEdit.state.operations.find(row=>row.reference==='Накладная 10000');
  assert.deepEqual([changed.type,changed.code,changed.quantity],['packaging','16.24.11.110','11']);
  assert.equal(changed.documentId,snapshot.state.operations.find(row=>row.reference==='Накладная 10000').documentId);
  await measure('calculation10000',async()=>{
   await first.locator('[data-section=calculation]').click();
   await firstArea.getByRole('heading',{name:'РОП-Расчёт'}).waitFor();
  });
  await first.locator('[data-section=reports]').click();
  await firstArea.locator('details.mx-report > summary').getByText('Отчётность о массе товаров и упаковки',{exact:true}).click();
  await measure('reportAndDownload10000',async()=>{
   const saved=first.waitForResponse(response=>response.url().includes('form=PP741_APP1')&&response.request().method()==='POST');
   await firstArea.getByRole('button',{name:'Подготовить черновик'}).click();
   const response=await saved;
   assert.equal(response.status(),201);
   const report=await response.json();
   const gross=report.prepared.draft.tables.flatMap(table=>table.rows)
    .reduce((sum,row)=>sum+Number(row.cells.find(cell=>cell.key==='grossKg')?.value??0),0);
   assert.equal(gross,100001);
   await firstArea.getByRole('heading',{name:'История черновиков'}).waitFor();
   const download=first.waitForEvent('download');
   await firstArea.getByRole('link',{name:'HTML',exact:true}).first().click();
   assert.match((await download).suggestedFilename(),/\.html$/);
  });
  const extra=batch(10000,1);
  const overflow=await post({name:'Лишняя строка.xlsx',file:extra.buffer.toString('base64')});
  const limit=await overflow.json();
  assert.equal(limit.proof,null);
  assert.match(limit.issue,/10000 операций/);
  assert.equal((await readState()).state.operations.length,10000);
  t.diagnostic(JSON.stringify({operations:10000,metricsMs:metrics}));
 }finally{await browser.close();}
});

test('Sign out and sign back in to the same isolated organization',{timeout:45000,
 skip:!process.env.MIRLEX_STAGING_DATABASE_URL?'Requires the existing isolated acceptance PostgreSQL':false},async()=>{
 const {execFileSync,spawn}=await import('node:child_process');
 const {randomBytes,randomUUID}=await import('node:crypto');
 const {once}=await import('node:events');
 const {mkdtemp,rm}=await import('node:fs/promises');
 const {createServer}=await import('node:https');
 const {join}=await import('node:path');
 const {tmpdir}=await import('node:os');
 const {fileURLToPath}=await import('node:url');
 const directory=await mkdtemp(join(tmpdir(),'mirlex-auth-fixture-'));
 let issuer,backend,browser;
 const organizationId=randomUUID();
 const issued=new Set();
 try{
  const key=join(directory,'private.pem'),cert=join(directory,'test.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1',
   '-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'ignore'});
  issuer=createServer({key:await readFile(key),cert:await readFile(cert)},async (req,res)=>{
   const token=req.headers.authorization?.replace(/^Bearer /,'');
   const send=(status,value)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(value));};
   if(req.method==='POST'&&req.url==='/api/test/auth/login'){
    const chunks=[];
    for await(const chunk of req)chunks.push(chunk);
    const credentials=JSON.parse(Buffer.concat(chunks).toString());
    if(credentials.email!=='stress@example.invalid'||credentials.password!=='synthetic test password')return send(401,{});
    const next=randomBytes(32).toString('hex');
    issued.add(next);
    return send(200,{session_token:next});
   }
   if(!issued.has(token))return send(401,{});
   if(req.url==='/api/test/organizations')return send(200,{organizations:[{id:organizationId}]});
   if(req.method==='POST'&&req.url==='/api/test/auth/logout'){issued.delete(token);return send(200,{});}
   return send(404,{});
  });
  issuer.listen(0,'127.0.0.1');
  await once(issuer,'listening');
  backend=spawn(process.execPath,[fileURLToPath(new URL('./server.mjs',import.meta.url)),'--port','0'],{
   env:{MIRLEX_STAGING_DATABASE_URL:process.env.MIRLEX_STAGING_DATABASE_URL,
    ...(process.env.MIRLEX_STAGING_SCHEMA?{MIRLEX_STAGING_SCHEMA:process.env.MIRLEX_STAGING_SCHEMA}:{}),
    MIRLEX_CABINET2_AUTH_ORIGIN:'https://127.0.0.1:'+issuer.address().port,
    MIRLEX_CABINET2_AUTH_ORGANIZATIONS:organizationId,NODE_EXTRA_CA_CERTS:cert},
   stdio:['ignore','pipe','pipe']
  });
  let logs='';
  backend.stderr.on('data',data=>{logs=(logs+data).slice(-2000);});
  const address=await new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>reject(Error('Local auth fixture did not start: '+logs)),12000);
   backend.once('exit',code=>{clearTimeout(timeout);reject(Error('Local auth fixture exited: '+code+' '+logs));});
   backend.stdout.on('data',data=>{
    const url=/MIRLEX staging listening on (127[.]0[.]0[.]1:\d+)/.exec(String(data));
    if(url){clearTimeout(timeout);resolve('http://'+url[1]);}
   });
  });
  browser=await chromium.launch(process.env.MIRLEX_CHROMIUM_BINARY?{executablePath:process.env.MIRLEX_CHROMIUM_BINARY}:undefined);
  const page=await browser.newPage();
  page.setDefaultTimeout(7500);
  await page.goto(address);
  const area=page.locator('#workspace');
  async function login(){
   await area.getByRole('heading',{name:'Вход в MIRLEX'}).waitFor();
   await area.getByLabel('Электронная почта MIRLEX').fill('stress@example.invalid');
   await area.getByLabel('Пароль MIRLEX').fill('synthetic test password');
   await area.getByRole('button',{name:'Войти',exact:true}).click();
   await page.getByRole('button',{name:'Выйти',exact:true}).waitFor();
  }
  await login();
  const field=name=>area.locator('input[name="'+name+'"]');
  const button=name=>area.getByRole('button',{name,exact:true});
  const readState=()=>page.evaluate(async()=>await (await fetch('/api/state?scenario=work')).json());
  const assertIncomplete=async details=>{
   const initial=await readState();
   const response=await page.request.put(address+'/api/state?scenario=work',{
    headers:{'X-Mirlex-Organization':initial.profile.id},
    data:{name:'ООО Не сохранять',grossKg:'0',version:initial.state.version,profileDetails:details}
   });
   assert.equal(response.status(),422);
   assert.deepEqual(Object.keys((await response.json()).fields).sort(),['address','kpp','preparerName']);
   assert.deepEqual((await readState()).state,initial.state);
  };
  await assertIncomplete({inn:'0199999992',ogrn:'1260199999993',activities:['production']});
  await button('Карточка Word').click();
  const file=area.getByLabel('Карточка предприятия Word');
  const importCard=async document=>{
   await button('Карточка Word').click();
   await file.setInputFiles(document);
   await button('Загрузить карточку').click();
   await area.getByText('Реквизиты подставлены.',{exact:false}).waitFor();
  };
  await importCard(docx);
  assert.equal(await field('name').inputValue(),'ООО Карточка Word');
  await area.locator('[value=production]').check();
  await button('Сохранить и перейти к учёту').click();
  assert.equal(await field('preparerName').getAttribute('aria-invalid'),'true');
  await area.locator('#organization-error-preparerName').getByText(/Заполните поле/).waitFor();
  assert.equal((await readState()).state.visited,false);
  assert.equal(await button('Ручной ввод').getAttribute('aria-pressed'),'true');
  await button('Карточка Word').click();
  await button('Удалить файл').click();
  assert.equal(await file.inputValue(),'');
  assert.equal(await field('name').inputValue(),'ООО Карточка Word');
  const replaced={name:'Другая.doc',mimeType:'application/msword',
   buffer:await readFile(new URL('./acceptance/fixtures/organization-card.doc',import.meta.url))};
  await importCard(replaced);
  assert.equal(await field('name').inputValue(),'ООО Двоичный Word');
  page.once('dialog',dialog=>dialog.accept());
  await button('Очистить поля').click();
  assert.equal(await field('name').inputValue(),'');
  assert.equal(await field('inn').inputValue(),'');
  await importCard(docx);
  assert.equal(await field('name').inputValue(),'ООО Карточка Word');
  assert.equal(await field('address').inputValue(),'Испытательный адрес');
  await field('name').fill('ООО Повторный вход');
  await field('preparerName').fill('Эколог');
  await area.locator('[value=production]').check();
  await area.locator('[value=packaging]').check();
  await area.getByRole('button',{name:'Сохранить и перейти к учёту'}).click();
  await area.getByRole('heading',{name:'Сводный журнал'}).waitFor();
  assert.equal(await page.locator('#scenario option:checked').textContent(),'ООО Повторный вход');
  await page.locator('[data-section=organization]').click();
  const persisted=await readState();
  assert.equal(persisted.profile.address,'Испытательный адрес');
  assert.equal(await page.locator('footer').getByText(/официальная подача закрыта/).count(),0);
  assert.equal(await area.getByRole('heading',{name:'Расчёт обязательств РОП',exact:true}).count(),0);
  await field('address').fill('г. Ор\uFFFDл');
  await button('Сохранить и перейти к учёту').click();
  await area.locator('#organization-error-address').getByText(/повреждённый символ/).waitFor();
  const invalid=await page.request.put(address+'/api/state?scenario=work',{
   headers:{'X-Mirlex-Organization':persisted.profile.id},
   data:{name:persisted.state.name,grossKg:'0',version:persisted.state.version,profileDetails:{address:'г. Ор\uFFFDл'}}
  });
  assert.equal(invalid.status(),422);
  assert.match((await invalid.json()).fields.address,/повреждённый символ/);
  page.once('dialog',dialog=>dialog.accept());
  await button('Очистить поля').click();
  assert.equal(await field('name').inputValue(),'');
  assert.equal(await field('inn').inputValue(),'');
  assert.deepEqual((await readState()).state,persisted.state);
  await button('Карточка Word').click();
  await importCard(docx);
  assert.equal(await field('preparerName').inputValue(),'Эколог');
  await area.locator('#organization-error-name').getByText(/отличается/).waitFor();
  await button('Карточка Word').click();
  await file.setInputFiles(organizationDocx('0199AB002'));
  await button('Загрузить карточку').click();
  await area.getByText('Реквизиты подставлены.',{exact:false}).waitFor();
  assert.equal(await button('Ручной ввод').getAttribute('aria-pressed'),'true');
  assert.equal(await field('kpp').inputValue(),'0199AB002');
  const discrepancy=area.getByRole('table');
  await discrepancy.getByText('0199AB001',{exact:true}).waitFor();
  await discrepancy.getByText('0199AB002',{exact:true}).waitFor();
  assert.equal(await field('name').inputValue(),'ООО Карточка Word');
  assert.deepEqual((await readState()).state,persisted.state);
  const linked=await page.evaluate(async()=>{
   const state=await (await fetch('/api/state?scenario=work')).json();
   const send=async(data,version)=>{
    const response=await fetch('/api/operation?scenario=work',{method:'PUT',headers:{
     'Content-Type':'application/json','X-Mirlex-Organization':state.profile.id
    },body:JSON.stringify({...data,version})});
    if(!response.ok)throw Error(await response.text());
    return response.json();
   };
   const product=await send({type:'production',date:'2026-03-04',name:'Одеяла',code:'13.92.11.110',
    quantity:'100',reference:'Товар для упаковки',sourceLine:'1'},state.state.version);
   const id=product.state.operations[0].id;
   const pack=await send({type:'packaging',date:'2026-03-04',name:'Поддоны деревянные',code:'16.24.11.110',
    quantity:'20',reference:'Упаковка для товара',packagingParentId:id,packagingGroup:48,materialReference:'FOR/50',
    actualMarking:'FOR 50'},product.state.version);
   const distinct=await send({type:'production',date:'2026-03-04',name:'Одеяла',code:'13.92.11.110',
    quantity:'30',reference:'Товар для упаковки',sourceLine:'2',distinctOperationReason:'Отдельная строка документа'},pack.state.version);
   return {id,packId:pack.state.operations.find(op=>op.packagingParentId===id).id,
    distinctId:distinct.state.operations.find(op=>op.sourceLine==='2').id};
  });
  await page.getByRole('button',{name:'Выйти',exact:true}).click();
  await area.getByRole('heading',{name:'Вход в MIRLEX'}).waitFor();
  assert.equal(issued.size,0);
  await login();
  assert.equal(issued.size,1);
  assert.equal(await page.locator('#scenario option:checked').textContent(),'ООО Повторный вход');
  await page.locator('[data-section=organization]').click();
  assert.equal(await area.locator('[name=name]').inputValue(),'ООО Повторный вход');
  assert.equal(await field('address').inputValue(),'Испытательный адрес');
  await page.locator('[data-section=calculation]').click();
  await area.getByRole('heading',{name:'РОП-Расчёт',exact:true}).waitFor();
  const after=await page.evaluate(async()=>await (await fetch('/api/state?scenario=work')).json());
  assert.equal(after.state.operations.find(item=>item.id===linked.distinctId).distinctOperationReason,'Отдельная строка документа');
  const persistedReason=await page.request.get(address+'/api/operation-history?scenario=work&year=2026&id='+linked.distinctId);
  assert.equal(persistedReason.status(),200);
  assert.equal((await persistedReason.json()).history[0].snapshot.distinctOperationReason,'Отдельная строка документа');
  const packaging=after.state.operations.find(item=>item.id===linked.packId);
  assert.equal(packaging.packagingParentId,linked.id);
  assert.equal(packaging.packagingMaterial.reference,'FOR/50');
  assert.equal(packaging.actualMarking,'FOR/50');
  assert.equal(packaging.quantity,'20');
  await page.locator('[data-section=accounting]').click();
  await area.locator('article').filter({hasText:'Связанные строки упаковки (1)'}).locator('.mx-entry-more > summary').click();
  await button('Связанные строки упаковки (1)').click();
  const linkedJournal=area.getByRole('heading',{name:'Операции из выбранного источника'});
  await linkedJournal.waitFor();
  await button('Изменить').click();
  await field('quantity').fill('26');
  await button('Отмена').click();
  assert.equal(await field('quantity').count(),0);
  assert.deepEqual((await readState()).state.operations,after.state.operations);

 }finally{
  await browser?.close();
  if(backend?.exitCode===null){const exited=once(backend,'exit');backend.kill();await exited;}
  if(issuer?.listening){issuer.closeAllConnections();issuer.close();await once(issuer,'close');}
  await rm(directory,{force:true,recursive:true});
 }
});
