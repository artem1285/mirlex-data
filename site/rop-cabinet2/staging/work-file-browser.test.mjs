import assert from 'node:assert/strict';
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
const docx={
 name:'Карточка.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 buffer:storedZip([
  ['[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="'+contentType+'"/></Types>'],
  ['word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+
   '<w:tbl><w:tr><w:tc>'+xmlParagraph('Полное наименование')+'</w:tc><w:tc>'+xmlParagraph('ООО Карточка Word')+'</w:tc></w:tr></w:tbl>'+
   ['ИНН: 0199999992','КПП: 0199AB001','ОГРН: 1260199999993','Юридический адрес: Испытательный адрес'].map(xmlParagraph).join('')+
   '</w:body></w:document>']
 ])
};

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
  await button('Загрузить карточку Word').click();
  await word.setInputFiles({name:'Карточка.doc',mimeType:'application/msword',
   buffer:await readFile(new URL('./acceptance/fixtures/organization-card.doc',import.meta.url))});
  await button('Предпросмотр').click();
  await area.getByRole('cell',{name:'ООО Двоичный Word'}).waitFor();
  await field('name').fill('ООО Введённое вручную');
  await word.setInputFiles(docx);
  await button('Предпросмотр').click();
  await area.getByRole('cell',{name:'ООО Карточка Word'}).waitFor();
  await checkIntakeWidths(page,word);
  assert.equal(await field('name').inputValue(),'ООО Введённое вручную');
  await button('Подставить распознанные реквизиты').click();
  await button('Оставить введённые данные').click();
  assert.equal(await field('inn').inputValue(),'');
  await button('Предпросмотр').click();
  await button('Подставить распознанные реквизиты').click();
  await button('Заменить реквизиты').click();
  assert.equal(await field('name').inputValue(),'ООО Карточка Word');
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
  await area.getByRole('heading',{name:'Журнал операций'}).waitFor();
  assert.equal(await button('Экспорт').count(),0);
  await button('Поставки').waitFor();
  const importBox=area.locator('summary').getByText('Импорт Excel в журнал',{exact:true}).locator('..');
  const choose=async file=>{await importBox.getByLabel('Книга Excel (.xlsx)').setInputFiles(file);await button('Предпросмотр',importBox).click();};
  await importBox.locator('summary').click();
  await context.setOffline(true);
  await choose(workbook([production]));
  await importBox.getByText('Нет связи с сервером. Повторите попытку.').waitFor();
  await context.setOffline(false);
  await choose(workbook([production,production,['export','2026-03-04','Вывоз','','1','Экспорт XLSX']]));
  await importBox.getByText('Дубль операции в журнале или файле.').waitFor();
  await checkIntakeWidths(page,importBox.getByLabel('Книга Excel (.xlsx)'));
  await importBox.getByText('Операция недоступна для выбранных видов деятельности.').waitFor();
  assert.equal(await button('Подтвердить импорт',importBox).count(),0);
  const supply=['eaeu','2026-04-04','Поставка XLSX','6301100000','20','ДТ XLSX'];
  await choose(workbook([production,supply],[payment]));
  await button('Отменить импорт',importBox).click();
  assert.equal((await readState()).state.operations.length,0);
  const pending=page.waitForResponse(response=>response.url().includes('/api/journal-import?'));
  await button('Предпросмотр',importBox).click();
  const proof=(await (await pending).json()).proof;
  await button('Подтвердить импорт',importBox).click();
  await page.getByText('Импортировано операций: 3.').waitFor();
  const headers=await sessionHeaders(page);
  const replay=await page.request.post(new URL('./api/journal-import?scenario=training&year=2026',base).href,
   {headers,data:{name:'Журнал.xlsx',file:workbook([production,supply],[payment]).buffer.toString('base64'),proof}});
  assert.equal(replay.status(),409);
  await page.reload();
  await area.getByText('2026-03-04 · Накладная XLSX').waitFor();
  const operation=area.locator('article').filter({hasText:'Накладная XLSX'});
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
  await importBox.locator('summary').click();
  await choose(workbook([production]));
  await importBox.getByText('Дубль операции в журнале или файле.').waitFor();
  await go('organization');
  await area.locator('input[value=eaeu]').uncheck();
  await button('Сохранить и перейти к учёту').click();
  await button('Поставки').click();
  await area.getByText('2026-04-04 · ДТ XLSX').waitFor();
  assert.equal(await button('＋ Добавить').isDisabled(),true);
  await go('overview');
  const period=area.getByLabel('Отчётный год');
  await context.setOffline(true);
  await period.selectOption('2027');
  await page.locator('#status').getByText('Нет связи с сервером. Отчётный год не изменён.').waitFor();
  assert.equal(await period.inputValue(),'2026');
  await context.setOffline(false);
  await period.selectOption('2027');
  await area.getByText(/2028 г\./).first().waitFor();
  await go('accounting');
  assert.equal(await button('Поставки').count(),0);
  await go('overview');
  await area.getByLabel('Отчётный год').selectOption('2026');
  await area.getByText(/2027 г\./).first().waitFor();
  await go('accounting');
  await button('Поставки').click();
  await button('Изменить').click();
  await area.getByRole('textbox',{name:'Наименование'}).fill('Правка, которую отменили');
  await button('Отмена').click();
  await area.getByText('2026-04-04 · ДТ XLSX').waitFor();
  await button('Архивировать').click();
  await button('Отмена').click();
  await button('Архивировать').click();
  await button('Подтвердить архивирование').click();
  await button('Журнал').click();
  await area.getByRole('checkbox',{name:'Показать архивные операции'}).check();
  await area.getByText('2026-04-04 · ДТ XLSX').waitFor();
  await go('calculation');
  await area.getByRole('heading',{name:'РОП-Расчёт'}).waitFor();
  await area.getByText(/450 кг/).first().waitFor();
  await go('reports');
  await area.getByRole('heading',{name:'РОП-Отчётность'}).waitFor();
  const reportState=await readState();
  assert.ok(reportState.forms.includes('PP741_APP1'),JSON.stringify({
   forms:reportState.forms,issues:reportState.calculation.issues,warning:reportState.calculation.reportWarning
  }));
  await area.locator('summary').getByText('Отчётность о массе товаров и упаковки',{exact:true}).click();
  await button('Подготовить черновик').click();
  await area.getByRole('heading',{name:'История черновиков'}).waitFor();
  const download=page.waitForEvent('download');
  await area.getByRole('link',{name:'HTML',exact:true}).first().click();
  assert.match((await download).suggestedFilename(),/\.html$/);
 }finally{await browser.close();}
});
