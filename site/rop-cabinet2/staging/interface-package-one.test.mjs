import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {draftXlsx} from '../core/draft-xlsx.mjs';

const {chromium}=await import(process.env.MIRLEX_PLAYWRIGHT_PACKAGE||'playwright');
const base=process.env.MIRLEX_STAGING_TEST_URL||'http://127.0.0.1:3000';
const captures=process.env.MIRLEX_SCREENSHOTS;

test('Package 1: accounting panes, period-scoped exports and nomenclature from journal', {timeout:65000}, async()=>{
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
   for(const width of name==='manual'?[1366,777,390]:[1366,390]){
    await page.setViewportSize({width,height:900});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(captures){
     await mkdir(captures,{recursive:true});
     await page.screenshot({path:join(captures,name+'-'+width+'.png'),fullPage:true});
    }
   }
   await page.setViewportSize({width:1366,height:900});
  }
  const readInSession=(path,format='json',tab=page)=>tab.evaluate(async({path,format})=>{
   const response=await fetch(path);
   return {status:response.status,disposition:response.headers.get('content-disposition'),
    value:format==='json'?await response.json():Array.from(new Uint8Array(await response.arrayBuffer()))};
  },{path,format});
  const state=async(year=2026)=>{
   const {status,value}=await readInSession('/api/state?scenario=training&year='+year);
   assert.equal(status,200,'Не удалось прочитать состояние той же браузерной сессии: '+(value.reason??''));
   return value;
  };
  await fill({name:'ООО Учебный журнал',inn:'0199999992',kpp:'987654321',ogrn:'1260199999993',address:'Тестовый офис',preparerName:'Эколог'});
  await area.locator('input[value=production]').check();
  await button('Сохранить и перейти к учёту').click();
  await area.getByText('Найдено: 0',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Отчётный год',{exact:true}).count(),1);
  assert.equal(await area.locator('input[type=file]').count(),0);
  await button('Добавить запись').click();
  await area.locator('.mx-jrn-add-details > summary').click();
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
  await area.getByText('Календарь · Дата операции',{exact:true}).click();
  await area.locator('.mx-accounting-calendar-popup[open]').getByLabel('Дата в формате ДД.ММ.ГГГГ').fill('31.02.2026');
  await button('Применить дату').click();
  await area.getByText('Укажите действительную дату в формате ДД.ММ.ГГГГ.').waitFor();
  await area.getByRole('button',{name:'04.03.2026',exact:true}).click();
  assert.equal(await area.locator('input[name=date]').inputValue(),production.date);
  await area.locator('[name=primaryDocumentType]').selectOption('delivery');
  await fill({primaryDocumentDate:'2026-03-01'});
  page.once('dialog',dialog=>dialog.dismiss());
  await button('Загрузить Excel').click();
  assert.equal(await area.locator('input[name=name]').inputValue(),production.name);
  assert.equal(await area.locator('input[name=date]').inputValue(),'2026-03-04');
  assert.equal(await area.locator('.mx-jrn-local-date .mx-jrn-date-value').first().textContent(),'04.03.2026');
  assert.equal(await area.locator('.mx-jrn-local-date .mx-jrn-date-value').last().textContent(),'01.03.2026');
  for(const name of ['calendar','copy','upload','pencil']){
   const icon=area.locator('.mx-jrn-icon-'+name).first();
   assert.ok(await icon.isVisible(),'Иконка '+name+' не отображается');
   const box=await icon.boundingBox();
   assert.ok(box.width>=14&&box.height>=14,'Размер иконки '+name);
  }
  for(const name of ['documentId','contract']){
   const compact=area.locator('.mx-journal-compact-actions select[name="'+name+'"]');
   assert.equal(await compact.count(),1);
   const metrics=await compact.evaluate(el=>({height:el.getBoundingClientRect().height,padding:parseFloat(getComputedStyle(el).paddingLeft)}));
   assert.ok(metrics.height>=27&&metrics.height<=29,'Compact select height '+name+': '+metrics.height);
   if(name==='documentId')assert.ok(metrics.padding>=30,'Document icon requires text clearance');
  }
  await snapshot('manual');
  const firstOperation=page.waitForResponse(response=>response.request().method()==='PUT'&&
   new URL(response.url()).pathname==='/api/operation');
  await button(/^Сохранить (?:операцию|запись)$/).click();
  const saved=await firstOperation;
  assert.equal(saved.status(),200,await saved.text());
  await area.getByText('Найдено: 1',{exact:true}).waitFor();
  const firstState=await state();
  assert.equal(firstState.state.operations[0].primaryDocumentType,'delivery');
  assert.equal(firstState.state.operations[0].primaryDocumentDate,'2026-03-01');
  await area.getByLabel('Выбрать все найденные').check();
  assert.equal(await button('Редактировать выбранные').count(),0);
  await button('Изменить').click();
  assert.equal(await area.locator('.mx-jrn-saved-card + div .mx-journal-editor').count(),1);
  await area.locator('[name=primaryDocumentType]').selectOption('invoice');
  await button(/^Сохранить (?:операцию|запись)$/).click();
  await area.locator('.mx-journal-editor').waitFor({state:'detached'});
  assert.equal((await state()).state.operations[0].primaryDocumentType,'invoice');
  assert.ok(firstState.nomenclature.some(item=>item.type==='production'&&item.code===production.code&&item.name===production.name),
   'Журнал должен пополнить номенклатуру исходным наименованием и кодом товара');

  await button('Добавить запись').click();
  await area.locator('.mx-jrn-add-details > summary').click();
  await fill(production);
  await button(/^Сохранить (?:операцию|запись)$/).click();
  await button('Закрыть предупреждение').click();
  assert.equal(await area.locator('input[name=name]').inputValue(),production.name);
  await button(/^Сохранить (?:операцию|запись)$/).click();
  await button('Открыть существующую операцию').waitFor();
  await snapshot('duplicate-warning');
  await button('Открыть существующую операцию').click();
  await area.getByRole('heading',{name:'Операции из выбранного источника'}).waitFor();
  await area.getByText(production.name,{exact:true}).waitFor();
  assert.equal((await state()).state.operations.length,1);
  await button('Показать весь журнал').click();

  await button('Загрузить Excel').click();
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
  assert.ok(await area.locator('.mx-jrn-cloud-icon').isVisible());
  assert.equal(await area.locator('.mx-jrn-preview-heading').count(),2);
  await snapshot('excel');
  const search=area.getByLabel('Поиск по строкам Excel');
  await search.fill('Вторая');
  assert.equal(await area.locator('.mx-journal-preview-card').count(),1);
  await search.clear();
  await button('Внести в журнал (2)').click();
  await area.getByText('Найдено: 3',{exact:true}).waitFor();
  assert.equal((await state()).nomenclature.length,2);
  assert.equal((await state()).state.operations.find(op=>op.reference==='Запись 2').code,production.code);
  assert.equal(await area.locator('.mx-jrn-saved-card').count(),3);
  assert.equal(await area.locator('.mx-jrn-card-icon[aria-label="Изменить"]').count(),3);
  assert.equal(await area.locator('.mx-jrn-saved-filters .mx-jrn-date-value').count(),3);
  const advanced=area.locator('.mx-advanced');
  assert.equal(await advanced.evaluate(el=>el.open),false);
  await advanced.locator('summary').first().click();
  for(const name of ['Дата с','Дата по','Точная дата']){
   const date=advanced.locator('.mx-date-text[aria-label="'+name+'"]');
   await date.fill('29.02.2026');
   assert.equal(await date.evaluate(el=>el.checkValidity()),false);
   await date.fill('29022028');
   assert.equal(await date.inputValue(),'29.02.2028');
   await date.fill('05.03.2026');
   const calendar=date.locator('../..').locator('summary').first();
   const [field,icon]=await Promise.all([date.boundingBox(),calendar.boundingBox()]);
   assert.ok(icon.x>=field.x&&icon.x+icon.width<=field.x+field.width+1&&icon.y>=field.y-1&&icon.y+icon.height<=field.y+field.height+1,JSON.stringify({name,field,icon}));
   await calendar.click();
   await advanced.getByRole('button',{name:'05.03.2026',exact:true}).click();
  }
  for(const [key,value] of Object.entries({name:'Контрольный',okpd:'1392',group:'1',min:'120',max:'120',doc:'Запись 2',norm:'30'}))
   await advanced.locator('[name=filter-'+key+']').fill(value);
  for(const [key,value] of Object.entries({'journal-type':'production',kind:'goods',ropStatus:'listed'}))
   await advanced.locator('select[name="'+key+'"]').selectOption(value);
  await area.getByText('Найдено: 1',{exact:true}).waitFor();
  await advanced.locator('[name=filter-tn]').fill('6301');
  await area.getByText('Найдено: 0',{exact:true}).waitFor();
  await advanced.locator('[name=filter-tn]').clear();
  const match=area.locator('.mx-jrn-saved-card');
  await match.locator('summary.mx-jrn-rop-state').click();
  await match.getByText(/2026 · 30 %/).waitFor();
  await match.getByText(/группа 1 —/).waitFor();
  await area.getByLabel('Выбрать все найденные').check();
  const filtered=page.waitForRequest(r=>r.url().includes('accounting-export')&&r.method()==='POST');
  const filteredDownload=page.waitForEvent('download');
  await button('Скачать Excel').click();
  assert.deepEqual((await filtered).postDataJSON().ids,[(await state()).state.operations.find(op=>op.reference==='Запись 2').id]);
  assert.equal(await (await filteredDownload).failure(),null);
  await button('Сбросить фильтры').click();
  await area.getByText('Найдено: 3',{exact:true}).waitFor();
  const beforeArchive=(await state()).calculation.requiredKg;
  await area.getByLabel('Выбрать все найденные').check();
  await button('Архивировать выбранные').click();
  await button('Подтвердить архивирование').click();
  await area.getByText('Найдено: 0',{exact:true}).waitFor();
  assert.ok((await state()).state.operations.every(op=>op.archived));
  await area.getByLabel('Показать архивные операции').check();
  await area.getByLabel('Выбрать все найденные').check();
  await button('Восстановить выбранные').click();
  await button('Подтвердить восстановление').click();
  await area.getByText('Найдено: 3',{exact:true}).waitFor();
  assert.equal((await state()).calculation.requiredKg,beforeArchive);
  await snapshot('journal');
  const download=page.waitForEvent('download');
  await button('Скачать Excel').click();
  assert.equal((await download).suggestedFilename(),'mirlex-journal-2026.xlsx');
  const journal='/api/accounting-export?scenario=training&year=2026&register=journal';
  const exported=await readInSession(journal,'bytes');
  assert.equal(exported.status,200);
  assert.equal(Buffer.from(exported.value.slice(0,2)).toString(),'PK');
  const foreign=await browser.newPage();
  await foreign.goto(base);
  assert.equal((await readInSession(journal,'bytes',foreign)).status,422);
  await foreign.close();
  await page.locator('#period').selectOption('2027');
  await area.getByText('Найдено: 0',{exact:true}).waitFor();
  const next=journal.replace('2026','2027');
  const empty=await readInSession(next,'bytes');
  assert.equal(empty.status,200);
  assert.match(empty.disposition,/journal-2027/);
  assert.ok(empty.value.length<exported.value.length);
  await page.locator('#period').selectOption('2026');
  await area.getByText('Найдено: 3',{exact:true}).waitFor();
  await button('Номенклатура').click();
  assert.equal(await area.locator('.mx-nomenclature-card').count(),2);
  assert.equal(await area.locator('.mx-nom-card-actions .mx-jrn-icon-pencil').count(),2);
  assert.equal(await area.locator('.mx-nom-card-actions .mx-jrn-icon-trash').count(),2);
  const positionChecks=area.locator('.mx-nomenclature-card input[type=checkbox]');
  await positionChecks.first().check();
  await positionChecks.last().check();
  assert.ok(await button('Редактировать выбранные').isVisible());
  assert.ok(await button('Удалить выбранные').isVisible());
  assert.equal(await area.locator('.mx-nom-card-actions .mx-registry-delete').first().evaluate(el=>getComputedStyle(el,'::after').content),'none');
  for(const width of [1366,390]){
   await page.setViewportSize({width,height:900});
   const geometry=await area.locator('.mx-nomenclature-card').first().evaluate(card=>{
    const summary=card.querySelector('summary'),action=card.querySelector('.mx-nom-card-actions');
    const edge=card.getBoundingClientRect().right-parseFloat(getComputedStyle(summary,'::after').right);
    return {edge,actionRight:action.getBoundingClientRect().right};
   });
   assert.ok(geometry.edge>geometry.actionRight,'Disclosure must follow edit/delete actions');
  }
  await page.setViewportSize({width:1366,height:900});
  await snapshot('nomenclature-registry');
  await button('Снять выбор').click();
  await area.getByLabel('Поиск по наименованию, артикулу и коду').fill(production.name);
  await area.locator('summary').getByText(production.name,{exact:true}).click();
  await area.getByText('Подпадает под РОП',{exact:true}).waitFor();
  await snapshot('nomenclature');
  await area.locator('.mx-nom-classification').getByRole('heading',{name:'Основание',exact:true}).waitFor();
  await area.locator('.mx-nom-legal-position').getByText('Наименование по перечню',{exact:true}).waitFor();
  await snapshot('nomenclature-legal-detail');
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
  const originalCard=area.locator('.mx-doc-registry-reference').filter({hasText:'Оригинал.pdf'});
  if(!await originalCard.locator('details').evaluate(el=>el.open))await originalCard.locator('summary').click();
  await button('Связать с операцией').click();
  await area.getByLabel('Операция для привязки').selectOption(operation.id);
  await button('Открыть операцию для привязки').click();
  assert.equal(await area.locator('select[name=documentId]').inputValue(),document.id);
  await button(/^Сохранить (?:операцию|запись)$/).click();
  await page.getByText('Операция сохранена.').waitFor();
  assert.equal((await state()).state.operations.find(op=>op.id===operation.id).documentId,document.id);
  await area.locator('summary').getByText('Оригинал.pdf',{exact:true}).click();
  await button('Открыть связанные операции (1)').waitFor();
  await snapshot('documents-register');
  await button('Журнал').click();
  await button('Добавить запись').click();
  await area.locator('.mx-jrn-add-details > summary').click();
  await area.locator('select[name=documentId]').selectOption(document.id);
  assert.equal(await area.locator('input[name=reference]').inputValue(),production.reference);
  await fill({reference:'Реквизиты уточнены вручную'});
  await area.locator('select[name=documentId]').selectOption('');
  assert.equal(await area.locator('input[name=reference]').inputValue(),'Реквизиты уточнены вручную');
  await button('Отмена').click();
  await button('Документы').click();

  await button('Договоры').click();
  await button('Добавить договор').waitFor();
  await snapshot('contracts');
  await button('Журнал').click();
  const originalOperation=area.locator('article').filter({hasText:production.name})
   .filter({hasText:'Первичный документ · '+production.reference});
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
  async function saveDocumentLink(expectedId){
   const write=page.waitForResponse(response=>response.request().method()==='PUT'&&
    new URL(response.url()).pathname==='/api/operation'&&response.request().postDataJSON().id===operation.id);
   await button(/^Сохранить (?:операцию|запись)$/).click();
   const response=await write;
   assert.equal(response.status(),200,await response.text());
   assert.equal((await response.json()).state.operations.find(op=>op.id===operation.id).documentId,expectedId);
   await area.locator('.mx-journal-editor').waitFor({state:'detached'});
   await page.getByText('Операция сохранена.').waitFor();
  }
  await saveDocumentLink(uploaded.id);
  assert.equal((await state()).state.operations.find(op=>op.id===operation.id).documentId,uploaded.id);
  await originalOperation.getByRole('button',{name:'Изменить',exact:true}).click();
  await area.locator('select[name=documentId]').selectOption('');
  await saveDocumentLink(undefined);
  const unlinked=await state();
  assert.equal(unlinked.state.operations.find(op=>op.id===operation.id).documentId,undefined);
  assert.ok(unlinked.documents.some(file=>file.id===uploaded.id));
  const history=await readInSession('/api/operation-history?scenario=training&year=2026&id='+operation.id);
  assert.equal(history.status,200);
  assert.ok(history.value.history.some(item=>item.snapshot.documentId===uploaded.id));
  await button('Документы').click();
  await button('Реестр документов').click();
  await area.getByLabel('Поиск по имени файла').fill('Из журнала');
  await area.locator('summary').getByText('Из журнала.pdf',{exact:true}).waitFor();
  await button('Журнал').click();
  await originalOperation.getByRole('button',{name:'Изменить',exact:true}).click();
  if(!await area.locator('.mx-jrn-additional[open]').getByText('Дополнительные реквизиты',{exact:true}).count())
   await area.getByText('Дополнительные реквизиты',{exact:true}).click();
  await fill({sourceLine:'1'});
  const lineSaved=page.waitForResponse(response=>response.request().method()==='PUT'&&
   new URL(response.url()).pathname==='/api/operation');
  await button(/^Сохранить (?:операцию|запись)$/).click();
  assert.equal((await lineSaved).status(),200);
  await area.locator('.mx-journal-editor').waitFor({state:'detached'});
  assert.equal((await state()).state.operations.find(op=>op.id===operation.id).sourceLine,'1');
  await button('Добавить запись').click();
  await area.locator('.mx-jrn-add-details > summary').click();
  await area.locator('input[name=code]').waitFor();
  if(!await area.locator('.mx-jrn-additional[open]').getByText('Дополнительные реквизиты',{exact:true}).count())
   await area.getByText('Дополнительные реквизиты',{exact:true}).click();
  await fill({...production,sourceLine:'1'});
  await button(/^Сохранить (?:операцию|запись)$/).click();
  await button('Указать фактическую отдельную строку').click();
  const reason='Вторая позиция того же оригинала';
  await fill({distinctOperationReason:reason});
  await button(/^Сохранить (?:операцию|запись)$/).click();
  await button('Открыть существующую операцию').waitFor();
  assert.equal((await state()).state.operations.length,3);
  if(!await area.locator('.mx-jrn-additional[open]').getByText('Дополнительные реквизиты',{exact:true}).count())
   await area.getByText('Дополнительные реквизиты',{exact:true}).click();
  await fill({sourceLine:'2'});
  await snapshot('distinct-operation-reason');
  await button(/^Сохранить (?:операцию|запись)$/).click();
  await area.getByText('Найдено: 4',{exact:true}).waitFor();
  await page.reload();
  await page.locator('#scenario').selectOption('training');
  await area.locator('article').filter({hasText:reason}).locator('.mx-entry-more > summary').click();
  await area.getByText('Причина самостоятельной операции · '+reason,{exact:true}).waitFor();
  const distinctCard=area.locator('article').filter({hasText:'Причина самостоятельной операции · '+reason});
  await distinctCard.getByRole('button',{name:'Изменить',exact:true}).click();
  await button('＋ Добавить договор').click();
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
  const contractSaved=page.waitForResponse(response=>response.request().method()==='PUT'&&
   new URL(response.url()).pathname==='/api/operation');
  await button(/^Сохранить (?:операцию|запись)$/).click();
  assert.equal((await contractSaved).status(),200);
  await area.locator('.mx-journal-editor').waitFor({state:'detached'});
  await page.getByText('Операция сохранена.').waitFor();
  assert.deepEqual((await state()).state.operations.find(op=>op.sourceLine==='2').contract,
   {id:created.id,version:created.version});

  const distinct=(await state()).state.operations.find(op=>op.sourceLine==='2');
  assert.equal(distinct.distinctOperationReason,reason);
  const distinctHistory=await readInSession('/api/operation-history?scenario=training&year=2026&id='+distinct.id);
  assert.equal(distinctHistory.status,200);
  assert.equal(distinctHistory.value.history[0].snapshot.distinctOperationReason,reason);



  await page.locator('[data-section=organization]').click();
  await area.locator('input[value=eaeu]').check();
  const profileSaved=page.waitForResponse(response=>response.request().method()==='PUT'&&
   new URL(response.url()).pathname==='/api/state');
  await button('Сохранить и перейти к учёту').click();
  assert.equal((await profileSaved).status(),200);
  await area.getByRole('heading',{name:'Сводный журнал'}).waitFor();
  await button('Добавить запись').click();
  await area.locator('.mx-jrn-add-details > summary').click();
  await area.locator('select[name=type]').selectOption('eaeu');
  const before=await state();
  await fill({name:'Товар с комплектом упаковки',code:'6301100000',date:'2026-03-05',quantity:'120',reference:'Комплект № 14'});
  await area.locator('summary').getByText('Упаковка',{exact:true}).click();
  await area.locator('select[name=packagingGroup] option').filter({hasText:'Полипропилен'}).waitFor({state:'attached'});
  await area.getByText('Материалы упаковки до сохранения операции',{exact:true}).click();
  const panel=area.getByText('Материалы упаковки до сохранения операции',{exact:true}).locator('..');
  const fieldset=panel.locator('fieldset');
  async function material(materialName,mark,kg){
   await panel.getByRole('button',{name:'Добавить упаковку',exact:true}).click();
   const select=fieldset.getByLabel('Материал и группа по ПП № 2414');
   const option=await select.locator('option').filter({hasText:materialName}).first().getAttribute('value');
   await select.selectOption(option);
   await fieldset.getByLabel('Справочная маркировка').selectOption(mark);
   await fieldset.getByLabel('Масса материала, кг').fill(kg);
   await fieldset.getByLabel('Фактическая маркировка', {exact:false}).fill(mark);
   await fieldset.getByRole('button',{name:'Сохранить упаковку',exact:true}).click();
   assert.equal(await fieldset.isVisible(),false);
  }
  await material('Полипропилен','PP/5','40');
  await material('Полиэтилен высокой плотности','HDPE/2','8');
  await panel.getByText('Общая масса упаковки: 48 кг',{exact:true}).waitFor();
  await panel.getByRole('button',{name:'Редактировать',exact:true}).first().click();
  await fieldset.getByLabel('Масса материала, кг').fill('400');
  await fieldset.getByRole('button',{name:'Отмена',exact:true}).click();
  await panel.getByText('Общая масса упаковки: 48 кг',{exact:true}).waitFor();
  await panel.getByRole('button',{name:'Удалить',exact:true}).last().click();
  await panel.getByText('Общая масса упаковки: 40 кг',{exact:true}).waitFor();
  page.once('dialog',dialog=>dialog.accept());
  await panel.getByRole('button',{name:'Очистить',exact:true}).click();
  await panel.getByText('Общая масса упаковки: 0 кг',{exact:true}).waitFor();
  await material('Полипропилен','PP/5','40');
  await material('Полиэтилен высокой плотности','HDPE/2','8');
  const rejected=await page.evaluate(async({version,organizationId})=>{
   const {materials}=await (await fetch('/api/packaging-materials?scenario=training&year=2026')).json();
   const materialIndex=materials.findIndex(row=>row.markings.includes('PP')&&row.codes.includes('5'));
   const material=materials[materialIndex];
   const row={materialIndex,materialName:material.name,materialGroup:material.group,
    referenceMarking:'PP/5',actualMarking:'PP/5',quantity:'40'};
   const response=await fetch('/api/operation?scenario=training&year=2026',{method:'PUT',
    headers:{'Content-Type':'application/json','X-Mirlex-Organization':organizationId},
    body:JSON.stringify({version,type:'eaeu',date:'2026-03-05',quantity:'120',code:'6301100000',
     name:'Операция с ошибкой упаковки',reference:'Недопустимый комплект',packagingRows:[row,{...row,quantity:'0'}]})});
   return {status:response.status,reason:(await response.json()).reason};
  },{version:before.state.version,organizationId:before.profile.id});
  assert.deepEqual(rejected,{status:422,reason:'PACKAGING_MARKING_CONFLICT'});
  assert.deepEqual((await state()).state.operations,before.state.operations);
  assert.equal((await state()).state.version,before.state.version);
  await snapshot('journal-draft-packaging');
  await button(/^Сохранить (?:операцию|запись)$/).evaluate(control=>{control.click();control.click();});
  await area.getByText('Найдено: 7',{exact:true}).waitFor();
  const packed=await state();
  const parent=packed.state.operations.find(op=>op.reference==='Комплект № 14'&&!op.packagingParentId);
  const children=packed.state.operations.filter(op=>op.packagingParentId===parent.id);
  assert.deepEqual(children.map(child=>[child.actualMarking,child.quantity]).sort(),[['HDPE/2','8'],['PP/5','40']]);
  assert.equal(Number(packed.massByKind.packagingKg)-Number(before.massByKind.packagingKg),48);
  await area.locator('article').filter({hasText:'Товар с комплектом упаковки'}).filter({hasText:'Связанные строки упаковки'}).locator('.mx-entry-more > summary').click();
  await button('Связанные строки упаковки (2)').click();
  assert.equal(await area.locator('article').count(),2);
 }finally{await browser.close();}
});

test('Сводный журнал — компактные карточки, управление при прокрутке и возврат из архива',{timeout:120000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const page=await browser.newPage({viewport:{width:1366,height:900}});
  page.setDefaultTimeout(7500);
  const area=page.locator('#workspace'),cards=area.locator('.mx-jrn-saved-card');
  const button=name=>area.getByRole('button',{name,exact:true});
  const bar=area.locator('.mx-journal-sticky');
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  async function capture(state,scroll=false){
   for(const width of [390,777,1366]){
    await page.setViewportSize({width,height:width===390?844:900});
    await page.evaluate(()=>window.scrollTo(0,0));
    if(scroll){
     await cards.nth(12).evaluate(el=>el.scrollIntoView({block:'center'}));
     const rect=await bar.boundingBox();
     assert.ok(rect&&Math.abs(rect.y)<2&&rect.height<300,JSON.stringify({state,width,rect}));
     await button('Архивировать выбранные').click({trial:true});
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),state+' '+width);
    if(captures){
     await mkdir(captures,{recursive:true});
     await page.screenshot({path:join(captures,'journal-'+state+'-'+width+'.png'),fullPage:!scroll,animations:'disabled'});
    }
   }
  }
  await page.goto(base);
  await page.locator('#scenario').selectOption('training');
  for(const [name,value] of Object.entries({name:'ООО Учебный журнал',inn:'0199999992',kpp:'987654321',ogrn:'1260199999993',address:'Тестовый офис',preparerName:'Эколог'}))
   await area.locator('input[name="'+name+'"]').fill(value);
  for(const key of ['production','packaging','eaeu'])await area.locator('input[value="'+key+'"]').check();
  await button('Сохранить и перейти к учёту').click();
  await area.getByRole('heading',{name:'Сводный журнал'}).waitFor();
  assert.deepEqual(await area.locator('.mx-journal-tools button').allTextContents(),['Добавить запись','Загрузить Excel','Скачать Excel']);
  assert.equal(await area.getByText(/Очистить журнал за/).count(),0);
  await capture('01-empty');
  await button('Добавить запись').click();
  assert.equal(await area.locator('.mx-jrn-add-details').evaluate(el=>el.open),false);
  await area.locator('.mx-journal-editor').waitFor();
  await capture('02-create');
  await button('Отмена').click();
  const header=['Вид операции','Дата','Наименование','Код','Количество','Документ'];
  async function upload(rows){
   await button('Загрузить Excel').click();
   if(rows.length===3)await capture('03-upload');
   await area.getByLabel('Книга Excel (.xlsx)').setInputFiles({name:'Реестр.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer:draftXlsx([{name:'Журнал',rows:[header,...rows]}])});
   const save=button('Внести в журнал ('+rows.length+')');
   await save.waitFor();
   if(rows.length===3)await capture('04-preview');
   await save.click();
  }
  await upload([
   ['production','2026-03-16','Одеяла шерстяные','13.92.11.110','720','УПД № 38'],
   ['packaging','2026-03-14','Поддоны деревянные','16.24.11.110','180','УПД № 37'],
   ['eaeu','2026-03-12','Одеяло','6301209000','95','Накладная № 36']
  ]);
  await cards.nth(2).waitFor();
  assert.deepEqual(await cards.locator('time').allTextContents(),['16.03.2026','14.03.2026','12.03.2026']);
  assert.equal(await cards.locator('.mx-entry-more[open]').count(),0);
  const row=cards.first();
  await capture('05-list');
  await row.locator('.mx-entry-more > summary').click();
  await row.getByRole('link',{name:'Реестр.xlsx'}).waitFor();
  await capture('06-document');
  await row.locator('.mx-entry-more > summary').click();
  await row.locator('.mx-entry-review > summary').click();
  await row.getByText(/2026 · 30 %/).waitFor();
  await capture('07-status');
  await row.locator('.mx-entry-review > summary').click();
  await row.getByRole('button',{name:'Изменить'}).click();
  await area.locator('.mx-journal-classification').getByText('Подпадает под РОП',{exact:true}).waitFor();
  await capture('08-edit');
  await button('Отмена').click();
  const filters=area.locator('.mx-advanced');
  await filters.locator(':scope > summary').click();
  const order=filters.locator('[name=journal-order]');
  await order.selectOption('asc');
  assert.equal(await row.locator('time').innerText(),'12.03.2026');
  await capture('09-filters');
  await filters.locator('[name=filter-group]').fill('1');
  await capture('10-filtered');
  await button('Сбросить фильтры').click();
  await row.getByRole('button',{name:'История изменений'}).click();
  await area.getByRole('heading',{name:'История изменений'}).waitFor();
  await capture('11-history');
  await button('Журнал').click();
  await row.getByRole('button',{name:'Архивировать'}).click();
  await capture('12-confirm-one');
  await button('Отмена').click();
  await area.getByLabel('Выбрать все найденные').check();
  await capture('13-selected');
  await button('Архивировать выбранные').click();
  await capture('14-confirm');
  await button('Подтвердить архивирование').click();
  await area.getByText('Найдено: 0',{exact:true}).waitFor();
  await area.getByLabel('Показать архивные операции').check();
  await capture('15-archive');
  await area.getByLabel('Выбрать все найденные').check();
  await button('Восстановить выбранные').click();
  await capture('16-restore');
  await button('Подтвердить восстановление').click();
  await area.getByText('Найдено: 3',{exact:true}).waitFor();
  await capture('17-restored');
  const search=area.getByRole('searchbox');
  await search.fill('Поддоны');
  assert.equal(await cards.count(),1);
  await capture('19-search');
  await search.fill('Картон');
  assert.equal(await cards.count(),0);
  await capture('20-no-results');
  await search.clear();
  await row.getByRole('button',{name:'Архивировать'}).click();
  await button('Подтвердить архивирование').click();
  await area.getByText('Найдено: 2',{exact:true}).waitFor();
  await area.getByLabel('Показать архивные операции').check();
  await button('Восстановить').click();
  await capture('21-restore-one');
  await button('Подтвердить восстановление').click();
  await page.getByText('Восстановлено операций: 1.',{exact:true}).waitFor();
  await upload(Array.from({length:24},(_,i)=>['production','2026-03-10','Одеяла шерстяные','13.92.11.110',String(100+i),'УПД № '+(i+1)]));
  await cards.nth(26).waitFor();
  await area.getByLabel('Выбрать все найденные').check();
  await capture('18-scroll',true);
  await button('Архивировать выбранные').click();
  await button('Подтвердить архивирование').waitFor();
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
