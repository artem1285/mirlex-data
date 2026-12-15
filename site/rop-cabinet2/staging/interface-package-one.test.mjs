import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {draftXlsx} from '../core/draft-xlsx.mjs';

const {chromium}=await import(process.env.MIRLEX_PLAYWRIGHT_PACKAGE||'playwright');
const base=process.env.MIRLEX_STAGING_TEST_URL||'http://127.0.0.1:3000';
const captures=process.env.MIRLEX_SCREENSHOTS;

test('Package 1: accounting panes, period-scoped exports and nomenclature from journal', {timeout:45000}, async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const page=await browser.newPage({viewport:{width:1366,height:900}});
  page.setDefaultTimeout(7500);
  await page.goto(base);
  await page.locator('#scenario').selectOption('training');
  const area=page.locator('#workspace');
  const button=(name)=>area.getByRole('button',{name,exact:true});
  async function fill(values){
   for(const [key,value] of Object.entries(values))await area.locator('input[name="'+key+'"]').fill(value);
  }
  async function snapshot(name){
   for(const width of [1366,390]){
    await page.setViewportSize({width,height:900});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(captures){
     await mkdir(captures,{recursive:true});
     await page.screenshot({path:join(captures,name+'-'+width+'.png'),fullPage:true});
    }
   }
   await page.setViewportSize({width:1366,height:900});
  }
  const state=(year=2026)=>page.request.get(base+'/api/state?scenario=training&year='+year).then(res=>res.json());
  await fill({name:'ООО Учебный журнал',inn:'0199999992',kpp:'987654321',ogrn:'1260199999993',address:'Тестовый офис',preparerName:'Эколог'});
  await area.locator('input[value=production]').check();
  await button('Сохранить и перейти к учёту').click();
  await button('Журнал (0)').waitFor();
  assert.equal(await page.getByLabel('Отчётный год',{exact:true}).count(),1);
  assert.equal(await area.locator('input[type=file]').count(),0);
  await button('Ручной ввод').click();
  await area.locator('input[name=quantity]').waitFor();
  assert.equal(await area.getByLabel('Показать архивные операции').count(),0);
  const production={name:'Контрольный товар',code:'13.92.11.110',date:'2026-03-04',quantity:'120',reference:'Запись 1'};
  await fill({...production,code:'139211110'});
  assert.equal(await area.getByLabel('Код ОКПД 2',{exact:true}).inputValue(),production.code);
  const mass=area.getByLabel('Фактическая масса, кг',{exact:true});
  assert.equal(await mass.getAttribute('type'),'text');
  await mass.fill('120,5');
  assert.equal(await mass.evaluate(input=>input.checkValidity()),false);
  await mass.fill(production.quantity);
  await snapshot('manual');
  await button('Сохранить операцию').click();
  await button('Журнал (1)').waitFor();
  assert.equal((await state()).nomenclature[0].name,production.name);

  await button('Ручной ввод').click();
  await fill(production);
  await button('Сохранить операцию').click();
  await button('Закрыть предупреждение').click();
  assert.equal(await area.locator('input[name=name]').inputValue(),production.name);
  await button('Сохранить операцию').click();
  await button('Открыть существующую операцию').waitFor();
  await snapshot('duplicate-warning');
  await button('Открыть существующую операцию').click();
  await area.getByRole('heading',{name:'Операции из выбранного источника'}).waitFor();
  await area.getByText('Производство товаров · '+production.name,{exact:true}).waitFor();
  assert.equal((await state()).state.operations.length,1);
  await button('Показать весь журнал').click();

  await button('Импорт Excel').click();
  const header=['Вид операции','Дата','Наименование','Код','Количество','Документ'];
  const original=draftXlsx([{name:'Журнал',rows:[header,
   ['production','2026-03-05',production.name,'139211110','120','Запись 2'],
   ['production','2026-03-06','Вторая позиция',production.code,'200','Запись 3']]}]);
  await area.getByLabel('Книга Excel (.xlsx)').setInputFiles({name:'Учёт.xlsx',
   mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:original});
  await button('Внести в журнал (2)').waitFor();
  const summaries=area.locator('.mx-intake-stats article');
  assert.equal(await summaries.count(),4);
  assert.deepEqual(await summaries.locator('strong').allTextContents(),['2','2','0','0']);
  await snapshot('excel');
  const search=area.getByLabel('Поиск по строкам Excel');
  await search.fill('Вторая');
  assert.equal(await area.getByRole('row').count(),2);
  await search.clear();
  await button('Внести в журнал (2)').click();
  await button('Журнал (3)').waitFor();
  assert.equal((await state()).nomenclature.length,2);
  assert.equal((await state()).state.operations.find(op=>op.reference==='Запись 2').code,production.code);
  await snapshot('journal');
  const journal=await area.getByRole('link',{name:'Экспорт Excel'}).getAttribute('href');
  const exported=await page.request.get(new URL(journal,base).href);
  assert.equal(exported.status(),200);
  assert.equal((await exported.body()).subarray(0,2).toString(),'PK');
  const foreign=await browser.newPage();
  await foreign.goto(base);
  assert.equal((await foreign.request.get(new URL(journal,base).href)).status(),422);
  await foreign.close();
  await page.locator('#period').selectOption('2027');
  await button('Журнал (0)').waitFor();
  const next=await area.getByRole('link',{name:'Экспорт Excel'}).getAttribute('href');
  const empty=await page.request.get(new URL(next,base).href);
  assert.match(empty.headers()['content-disposition'],/journal-2027/);
  assert.ok((await empty.body()).length<(await exported.body()).length);
  await page.locator('#period').selectOption('2026');
  await button('Журнал (3)').waitFor();
  await button('Номенклатура').click();
  await area.getByLabel('Поиск по наименованию, артикулу и коду').fill(production.name);
  await area.locator('summary').getByText(production.name,{exact:true}).click();
  await area.getByText('Подпадает под РОП',{exact:true}).waitFor();
  await snapshot('nomenclature');
  await button('Документы').click();
  const files=area.getByLabel('Первичный документ');
  await files.setInputFiles(['Оригинал.pdf','Удалить.pdf'].map((name,index)=>({
   name,mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n% synthetic '+index+'\n%%EOF')
  })));
  await button('Удалить Удалить.pdf').click();
  await snapshot('documents-upload');
  await button('Сохранить документы').click();
  await page.getByText('Сохранено документов: 1.').waitFor();
  await button('Реестр документов').click();
  await area.getByLabel('Поиск по имени файла').fill('Оригинал');
  await area.locator('summary').getByText('Оригинал.pdf',{exact:true}).click();
  await area.getByRole('link',{name:'Скачать оригинал'}).waitFor();
  await area.getByLabel('Выбрать документы по фильтру').check();
  assert.equal(await area.getByRole('link',{name:'Скачать Оригинал.pdf'}).count(),1);
  const ownState=await state();
  const operation=ownState.state.operations.find(op=>op.reference===production.reference);
  const document=ownState.documents.find(doc=>doc.name==='Оригинал.pdf');
  await area.locator('summary').getByText('Оригинал.pdf',{exact:true}).click();
  await button('Связать с операцией').click();
  await area.getByLabel('Операция для привязки').selectOption(operation.id);
  await button('Открыть операцию для привязки').click();
  assert.equal(await area.locator('select[name=documentId]').inputValue(),document.id);
  await button('Сохранить операцию').click();
  await page.getByText('Операция сохранена.').waitFor();
  assert.equal((await state()).state.operations.find(op=>op.id===operation.id).documentId,document.id);
  await area.locator('summary').getByText('Оригинал.pdf',{exact:true}).click();
  await button('Открыть связанные операции (1)').waitFor();
  await snapshot('documents-register');
  await button('Договоры').click();
  await button('Добавить договор').waitFor();
  await snapshot('contracts');
  await button('Журнал').click();
  const originalOperation=area.locator('article').filter({hasText:'Производство товаров · '+production.name})
   .filter({hasText:production.date+' · '+production.reference});
  await originalOperation.getByRole('button',{name:'Изменить',exact:true}).click();
  const uploadField=area.getByLabel('Новый первичный документ');
  await uploadField.setInputFiles({name:'Из журнала.pdf',mimeType:'application/pdf',
   buffer:Buffer.from('%PDF-1.4\n% synthetic replacement\n%%EOF')});
  await button('Загрузить первичный документ').click();
  await area.getByText('Оригинал сохранён в реестре и выбран для операции.').waitFor();
  const uploaded=(await state()).documents.find(file=>file.name==='Из журнала.pdf');
  assert.equal(await area.locator('select[name=documentId]').inputValue(),uploaded.id);
  assert.equal(await area.locator('input[name=reference]').inputValue(),production.reference);
  await snapshot('journal-document-upload');
  await button('Сохранить операцию').click();
  await page.getByText('Операция сохранена.').waitFor();
  assert.equal((await state()).state.operations.find(op=>op.id===operation.id).documentId,uploaded.id);
  await originalOperation.getByRole('button',{name:'Изменить',exact:true}).click();
  await area.locator('select[name=documentId]').selectOption('');
  await button('Сохранить операцию').click();
  await page.getByText('Операция сохранена.').waitFor();
  const unlinked=await state();
  assert.equal(unlinked.state.operations.find(op=>op.id===operation.id).documentId,undefined);
  assert.ok(unlinked.documents.some(file=>file.id===uploaded.id));
  const history=await page.request.get(base+'/api/operation-history?scenario=training&year=2026&id='+operation.id);
  assert.equal(history.status(),200);
  assert.ok((await history.json()).history.some(item=>item.snapshot.documentId===uploaded.id));
  await button('Документы').click();
  await button('Реестр документов').click();
  await area.getByLabel('Поиск по имени файла').fill('Из журнала');
  await area.locator('summary').getByText('Из журнала.pdf',{exact:true}).waitFor();
  await button('Журнал').click();
  await originalOperation.getByRole('button',{name:'Изменить',exact:true}).click();
  await fill({sourceLine:'1'});
  await button('Сохранить операцию').click();
  await page.getByText('Операция сохранена.').waitFor();
  await button('Ручной ввод').click();
  await fill({...production,sourceLine:'1'});
  await button('Сохранить операцию').click();
  await button('Указать фактическую отдельную строку').click();
  const reason='Вторая позиция того же оригинала';
  await fill({distinctOperationReason:reason});
  await button('Сохранить операцию').click();
  await button('Открыть существующую операцию').waitFor();
  assert.equal((await state()).state.operations.length,3);
  await fill({sourceLine:'2'});
  await snapshot('distinct-operation-reason');
  await button('Сохранить операцию').click();
  await button('Журнал (4)').waitFor();
  await page.reload();
  await page.locator('#scenario').selectOption('training');
  await area.getByText('Причина самостоятельной операции · '+reason,{exact:true}).waitFor();
  const distinctCard=area.locator('article').filter({hasText:'Причина самостоятельной операции · '+reason});
  await distinctCard.getByRole('button',{name:'Изменить',exact:true}).click();
  await button('Создать договор').click();
  const contract=area.getByRole('dialog',{name:'Новый договор'});
  for(const [name,value] of Object.entries({number:'Д-14',date:'2026-03-01',start:'2026-03-01',end:'2026-12-31',
   partyName:'Испытательный контрагент',partyInn:'0199999992'}))
   await contract.locator('input[name="'+name+'"]').fill(value);
  await snapshot('journal-create-contract');
  await contract.getByRole('button',{name:'Сохранить договор',exact:true}).click();
  await page.getByText('Договор сохранён и выбран для операции.').waitFor();
  assert.equal(await area.locator('input[name=reference]').inputValue(),production.reference);
  const created=(await state()).contracts.find(entry=>entry.snapshot.number==='Д-14');
  assert.equal(await area.locator('select[name=contract]').inputValue(),created.id+':'+created.version);
  await button('Сохранить операцию').click();
  await page.getByText('Операция сохранена.').waitFor();
  assert.deepEqual((await state()).state.operations.find(op=>op.sourceLine==='2').contract,
   {id:created.id,version:created.version});

  const distinct=(await state()).state.operations.find(op=>op.sourceLine==='2');
  assert.equal(distinct.distinctOperationReason,reason);
  const distinctHistory=await page.request.get(base+'/api/operation-history?scenario=training&year=2026&id='+distinct.id);
  assert.equal(distinctHistory.status(),200);
  assert.equal((await distinctHistory.json()).history[0].snapshot.distinctOperationReason,reason);


 }finally{await browser.close();}
});
