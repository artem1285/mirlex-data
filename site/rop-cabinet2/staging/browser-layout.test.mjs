import assert from 'node:assert/strict';
import {mkdtemp, mkdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

const {chromium, firefox, webkit, devices}=await import(process.env.MIRLEX_PLAYWRIGHT_PACKAGE||'playwright');
const base=process.env.MIRLEX_STAGING_TEST_URL||'http://127.0.0.1:3000';
const host=process.env.MIRLEX_TILDA_TEST_URL;
const captures=process.env.MIRLEX_SCREENSHOTS;
const sections=[
 ['organization','Организация'],['overview','Обзор'],['accounting','РОП-Учёт'],
 ['calculation','РОП-Расчёт'],['reports','РОП-Отчётность']
];
const widths=(process.env.MIRLEX_LAYOUT_WIDTHS||'1920,1440,1200,960,640,480,390,320').split(',').map(Number);
const formats=new Map([[390,'phone'],[768,'tablet'],[1366,'laptop'],[1920,'wide']]);
const engines={chromium,firefox,webkit};
const selected=(process.env.MIRLEX_BROWSER_ENGINES||'chromium').split(',');
const frameTitle='MIRLEX | Кабинет производителя и импортёра';
const launchOptions=engine=>engine==='chromium'&&process.env.MIRLEX_CHROMIUM_BINARY?
 {executablePath:process.env.MIRLEX_CHROMIUM_BINARY}:undefined;

async function visit(scope,key,title){
 const nav=scope.getByRole('navigation',{name:'Разделы кабинета',exact:true});
 await nav.locator('[data-section="'+key+'"]').click();
 await scope.getByRole('heading',{name:title,exact:true}).waitFor();
 assert.equal(await nav.getByRole('button').count(),5);
 assert.equal(await nav.locator('[aria-current=page]').getAttribute('data-section'),key);
}

async function checkFit(scope,width){
 const layout=await scope.locator('#mirlex-cabinet2').evaluate(root=>{
  const bounds=root.getBoundingClientRect();
  const viewport=document.documentElement.clientWidth;
  const visible=[...root.querySelectorAll('button,input,select,summary')].filter(el=>el.getClientRects().length);
  return {viewport,right:bounds.right,width:bounds.width,document:document.documentElement.scrollWidth,
   overflow:visible.filter(el=>{
    const rect=el.getBoundingClientRect();
    return rect.left<bounds.left-1||rect.right>bounds.right+1||el.scrollWidth>el.clientWidth+1;
   }).map(el=>el.textContent||el.name||el.id)};
 });
 assert.ok(layout.document<=width+1,JSON.stringify(layout));
 assert.ok(layout.right<=width+1,JSON.stringify(layout));
 assert.ok(layout.width<=1200,JSON.stringify(layout));
 assert.deepEqual(layout.overflow,[]);
}

async function checkHelp(page,scope){
 const help=scope.getByRole('button',{name:'Помощь'});
 await help.focus();
 await page.keyboard.press('Enter');
 await scope.getByRole('dialog',{name:'Путеводитель по РОП'}).waitFor();
 const guide=scope.getByRole('dialog',{name:'Путеводитель по РОП'});
 const typography=await guide.evaluate(el=>{
  const root=parseFloat(getComputedStyle(document.documentElement).fontSize);
  const size=selector=>parseFloat(getComputedStyle(el.querySelector(selector)).fontSize)/root;
  const control=el.querySelector('input[type=search]');
  const rect=el.getBoundingClientRect();
  return {title:size('h2'),topic:size('details > summary'),question:size('details details > summary'),body:size('details details p'),label:size('label'),caption:size(':scope > p'),input:size('input[type=search]'),button:size('button'),controlHeight:parseFloat(getComputedStyle(control).minHeight)/root,radius:parseFloat(getComputedStyle(control).borderRadius),fits:rect.left>=-1&&rect.top>=-1&&rect.right<=document.documentElement.clientWidth+1&&rect.bottom<=document.documentElement.clientHeight+1};
 });
 assert.equal(typography.title,1.375);
 assert.equal(typography.topic,1);
 for(const key of ['question','body','label','input','button'])assert.equal(typography[key],.875,key);
 assert.equal(typography.caption,.8125);
 assert.equal(typography.controlHeight,2.125);
 assert.equal(typography.radius,7);
 assert.equal(typography.fits,true);
 assert.equal(await scope.getByRole('searchbox').evaluate(el=>el===el.ownerDocument.activeElement),true);
 await page.keyboard.press('Tab');
 assert.equal(await scope.getByRole('dialog').evaluate(el=>el.contains(el.ownerDocument.activeElement)),true);
 await page.keyboard.press('Escape');
 await scope.getByRole('dialog').waitFor({state:'hidden'});
 await help.locator('xpath=self::*[@aria-expanded="false"]').waitFor();
 assert.equal(await help.evaluate(el=>el===el.ownerDocument.activeElement),true);
}

for(const engine of selected){
 assert.ok(Object.hasOwn(engines,engine),'Неизвестный браузер: '+engine);
 test(engine+' — '+widths.join(', ')+' CSS px, 5 разделов и мобильная ориентация',{timeout:240000},async()=>{
  const browser=await engines[engine].launch(launchOptions(engine));
  try{
   const desktop=await browser.newPage({viewport:{width:1280,height:900}});
   desktop.setDefaultTimeout(7500);
   const errors=[];
   desktop.on('pageerror',error=>errors.push(error.message));
   await desktop.goto(base);
   for(const width of widths){
    const viewport={width,height:width<600?844:1024};
    await desktop.setViewportSize(viewport);
    for(const [key,title] of sections){
     await visit(desktop,key,title);
     if(engine==='chromium'&&captures&&width!==390){
      await mkdir(captures,{recursive:true});
      await desktop.screenshot({path:join(captures,(formats.get(width)??'width-'+width)+'-'+key+'.png'),fullPage:true});
     }
     await checkFit(desktop,width);
     if(key==='organization'){
      const fields=desktop.locator('.mx-organization-fields');
      const tracks=await fields.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
      assert.equal(tracks,width>900?3:width>600?2:1);
      await desktop.getByRole('button',{name:'Поиск организации',exact:true}).click();
      const search=await desktop.getByRole('searchbox').boundingBox();
      const find=await desktop.getByRole('button',{name:'Найти',exact:true}).boundingBox();
      assert.ok(search.x+search.width<=find.x&&Math.abs(search.y+search.height-find.y-find.height)<=1);
      await checkFit(desktop,width);
      await desktop.getByRole('button',{name:'Ручной ввод',exact:true}).click();
     }

    }
   }
   const nav=desktop.getByRole('navigation',{name:'Разделы кабинета',exact:true});
   const first=nav.locator('[data-section=organization]');
   const second=nav.locator('[data-section=overview]');
   await first.focus();
   await desktop.keyboard.press('Tab');
   assert.equal(await second.evaluate(el=>el===el.ownerDocument.activeElement),true);
   await desktop.keyboard.press('Enter');
   await desktop.getByRole('heading',{name:'Обзор',exact:true}).waitFor();
   await checkHelp(desktop,desktop);
   assert.deepEqual(errors,[]);
   const mobileOptions=engine==='firefox'?{hasTouch:true,deviceScaleFactor:2}:
    {...devices['iPhone 13'],defaultBrowserType:undefined};
   const mobile=await browser.newPage({...mobileOptions,viewport:{width:390,height:844},screen:{width:390,height:844}});
   await mobile.goto(base);
   for(const viewport of [{width:390,height:844},{width:844,height:390}]){
    await mobile.setViewportSize(viewport);
    for(const [key,title] of sections){
     await visit(mobile,key,title);
     await checkFit(mobile,viewport.width);
     if(engine==='chromium'&&captures&&viewport.width===390){
      await mkdir(captures,{recursive:true});
      await mobile.screenshot({path:join(captures,'phone-'+key+'.png'),fullPage:true,scale:'css'});
     }
    }
    await checkHelp(mobile,mobile);
   }
   if(host){
    const embedded=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:390,height:844}});
    embedded.setDefaultTimeout(7500);
    await embedded.goto(host);
    const frame=embedded.frameLocator('iframe[title="'+frameTitle+'"]');
    for(const [key,title] of sections){
     await visit(frame,key,title);
     await checkFit(frame,390);
    }
    await checkHelp(embedded,frame);
   }
  }finally{await browser.close();}
 });
}

if(selected.includes('chromium')){
 test('Chromium — масштаб браузера 200% и 400%',{timeout:60000},async()=>{
  const directory=await mkdtemp(join(tmpdir(),'mirlex-cabinet2-zoom-'));
  try{
   for(const zoom of [2,4]){
    const profile=join(directory,String(zoom));
    await mkdir(join(profile,'Default'),{recursive:true});
    // Chromium stores the native scale as log base 1.2 in the default partition.
    await writeFile(join(profile,'Default','Preferences'),JSON.stringify({
     partition:{default_zoom_level:{x:Math.log(zoom)/Math.log(1.2)}}
    }));
    const context=await chromium.launchPersistentContext(profile,{
     ...launchOptions('chromium'),channel:'chromium',viewport:{width:1280,height:900},deviceScaleFactor:1
    });
    try{
     const page=context.pages()[0];
     await page.goto(base);
     const width=1280/zoom;
     await page.waitForFunction(({width,zoom})=>Math.abs(window.innerWidth-width)<=1&&
      Math.abs(window.devicePixelRatio-zoom)<0.01,{width,zoom});
     for(const [key,title] of sections){
      await visit(page,key,title);
      await checkFit(page,width);
     }
     await checkHelp(page,page);
    }finally{await context.close();}
   }
  }finally{await rm(directory,{force:true,recursive:true});}
 });
}

if(selected.includes('chromium')){
 test('Организация → Учёт → Расчёт → Отчётность в браузере',{timeout:60000},async()=>{
  const browser=await chromium.launch(launchOptions('chromium'));
  try{
   const page=await browser.newPage({viewport:{width:1366,height:850}});
   await page.goto(base);
   await page.getByRole('heading',{name:'Организация',exact:true}).waitFor();
   const mode=page.locator('#scenario');
   assert.equal(await mode.inputValue(),'work');
   await mode.selectOption('training');
   await page.getByText('Испытательное предприятие · только синтетические данные.').waitFor();
   const area=page.locator('#workspace');
   for(const [name,value] of Object.entries({
    name:'ООО Проверка учёта',inn:'0199999992',kpp:'987654321',ogrn:'1260199999993',address:'Тестовый офис',
    preparerName:'Тестовый эколог',legalForm:'ООО',registrationDocument:'Лист записи',okved:'13.92',
    okato:'12345678',oktmo:'12345678',phone:'+70000000000',preparerPosition:'Эколог'
   }))await area.locator('input[name="'+name+'"]').fill(value);
   for(const role of ['production','packaging','eaeu','nonEaeu'])await area.locator('input[value="'+role+'"]').check();
   for(const flag of ['export','secondary','recycling'])await area.locator('input[value="'+flag+'"]').check();
   await area.getByRole('button',{name:'Сохранить и перейти к учёту'}).click();
   await area.getByRole('heading',{name:'Сводный журнал'}).waitFor();
   await area.getByRole('button',{name:'Документы'}).click();
   await area.getByRole('button',{name:'Загрузка',exact:true}).click();
   const fixture=await area.getByRole('link',{name:'Накладная PDF'}).getAttribute('href');
   const bytes=await page.evaluate(async href=>Array.from(new Uint8Array(await (await fetch(href)).arrayBuffer())),fixture);
   await area.locator('input[type=file]').setInputFiles({name:'Накладная.pdf',mimeType:'application/pdf',buffer:Buffer.from(bytes)});
   await area.getByRole('button',{name:'Сохранить документы'}).click();
   await area.getByRole('button',{name:'Реестр документов',exact:true}).click();
   await area.locator('summary').getByText('Накладная.pdf',{exact:true}).waitFor();
   await area.getByRole('button',{name:'Договоры',exact:true}).click();
   await area.getByRole('button',{name:'Добавить договор'}).click();
   for(const [name,value] of Object.entries({number:'Д-26-01',date:'2026-01-10',start:'2026-01-10',end:'2026-12-29',
    partyName:'ООО Переработка',partyInn:'1234567890'}))
    await area.locator('input[name="'+name+'"]').fill(value);
   await area.locator('select[name=documentId]').selectOption({label:'Накладная.pdf'});
   await area.getByRole('button',{name:'Сохранить договор'}).click();
   await page.getByText('Версия договора сохранена.').waitFor();

   await area.getByRole('button',{name:'Журнал',exact:true}).click();

   await area.getByRole('button',{name:'Добавить запись',exact:true}).click();
   await area.locator('.mx-jrn-add-details > summary').click();
   for(const [name,value] of Object.entries({
    date:'2026-03-01',name:'Одеяла',code:'13.92.11.110',quantity:'1000',reference:'Накладная № 42'
   }))await area.locator('input[name="'+name+'"]').fill(value);
   await area.locator('select[name=documentId]').selectOption({label:'Накладная.pdf'});
   await area.locator('select[name=contract]').selectOption({label:'Д-26-01 · ООО Переработка · версия 1'});
   await area.getByRole('button',{name:/^Сохранить (?:операцию|запись)$/}).click();
   await area.getByText('01.03.2026').waitFor();
   await area.getByRole('button',{name:'Документы'}).click();
   await area.getByRole('button',{name:'Реестр документов',exact:true}).click();
   await area.locator('summary').getByText('Накладная.pdf',{exact:true}).click();
   await area.getByRole('button',{name:'Открыть связанные операции (1)'}).click();
   await area.getByRole('heading',{name:'Операции из выбранного источника'}).waitFor();
   await area.getByText('01.03.2026').waitFor();
   await area.getByRole('button',{name:'Показать весь журнал'}).click();
   await area.getByRole('button',{name:'Изменить',exact:true}).click();
   await area.locator('input[name="quantity"]').fill('1500');
   await area.getByRole('button',{name:/^Сохранить (?:операцию|запись)$/}).click();
   await area.getByText(/1\s500 кг/).waitFor();
   await visit(page,'calculation','РОП-Расчёт');
   await area.getByText('450 кг',{exact:true}).first().waitFor();
   await visit(page,'reports','РОП-Отчётность');
   await area.getByRole('button',{name:'Документы',exact:true}).click();
   await area.locator('summary').getByText('Проверка актов утилизации',{exact:true}).click();
   await area.getByRole('checkbox',{name:'Утилизация на собственной инфраструктуре'}).check();
   const actTemplate='./api/training-file?scenario=training&file=act.tsv';
   const actBytes=await page.evaluate(async url=>Array.from(new Uint8Array(await (await fetch(url)).arrayBuffer())),actTemplate);
   await area.locator('input[type=file]').setInputFiles({name:'act.tsv',mimeType:'text/tab-separated-values',buffer:Buffer.from(actBytes)});
   for(const [name,value] of Object.entries({actNumber:'А-762-01',actDate:'2026-03-01',place:'Площадка',
    periodStart:'2026-02-01',periodEnd:'2026-02-28',executorIdentity:'ООО Испытание',executorInn:'1234567890',
    executorOgrn:'1234567890123',executorOkved:'38.32',executorOkato:'12345678',executorRegisteredAddress:'Испытательная площадка',
    executorRepresentative:'Эколог',executorAuthority:'Устав',registryNumber:'test-762',licenseDetailsOrNotRequired:'Испытательный реквизит'}))
    await area.locator('input[name="'+name+'"]').fill(value);
   await area.getByRole('button',{name:'Проверить структуру акта'}).click();
   await area.getByText('Сопоставление пройдено на синтетических сведениях.').waitFor();
   await area.getByRole('button',{name:'Сохранить технический черновик'}).click();
   await area.getByText('Сохранена версия 1. Масса к зачёту не принята.').waitFor();
   await area.getByRole('button',{name:'Версии технических черновиков'}).click();
   await area.getByRole('cell',{name:'А-762-01',exact:true}).waitFor();
   const versionOne=area.getByRole('row').filter({has:page.getByRole('cell',{name:'А-762-01',exact:true})});
   const originalUrl=await versionOne.getByRole('link',{name:'Скачать JSON'}).getAttribute('href');
   const originalAct=await page.evaluate(async url=>(await fetch(url)).json(),originalUrl);
   assert.equal(originalAct.snapshot.act.sites[0].rows[0].acceptedKg,'100');
   assert.equal(originalAct.snapshot.creditedMass,null);
   const previewUrl=await versionOne.getByRole('link',{name:'Предпросмотр акта'}).getAttribute('href');
   const actPreview=await page.evaluate(async url=>{
    const response=await fetch(url);
    return {type:response.headers.get('content-disposition'),html:await response.text()};
   },previewUrl);
   assert.match(actPreview.type,/^inline/);
   assert.match(actPreview.html,/А-762-01/);
   await versionOne.getByRole('button',{name:'Открыть для правки'}).click();
   await area.getByText('Используются строки из версии 1.',{exact:false}).waitFor();
   await area.locator('input[name="place"]').fill('Новая площадка <МIRLEX>');
   await area.getByRole('button',{name:'Проверить структуру акта'}).click();
   await area.getByRole('button',{name:'Сохранить технический черновик'}).click();
   await area.getByText('Сохранена версия 2. Масса к зачёту не принята.').waitFor();
   const newUrl=await area.getByRole('status').getByRole('link',{name:'Скачать HTML'}).getAttribute('href');
   assert.match(await page.evaluate(async url=>(await fetch(url)).text(),newUrl),/Новая площадка &lt;МIRLEX&gt;/);
   assert.deepEqual(await page.evaluate(async url=>(await fetch(url)).json(),originalUrl),originalAct);
   const otherYear=new URL(originalUrl,base);
   otherYear.searchParams.set('year','2027');
   assert.equal(await page.evaluate(async url=>(await fetch(url)).status,otherYear.href),404);
   await area.getByRole('button',{name:'Формы',exact:true}).click();
   await area.locator('summary').getByText('Отчётность о массе товаров и упаковки',{exact:true}).click();
   await area.getByRole('button',{name:'Подготовить черновик'}).click();
   await area.getByRole('heading',{name:'История черновиков'}).waitFor();
   await page.waitForFunction(()=>document.activeElement?.textContent==='Предпросмотр');
   const preview=await area.getByRole('link',{name:'Предпросмотр',exact:true}).getAttribute('href');
   assert.match(await page.evaluate(async url=>(await fetch(url)).headers.get('content-disposition'),preview),/^inline/);
   const href=await area.getByRole('link',{name:'HTML',exact:true}).getAttribute('href');
   assert.match(await page.evaluate(async url=>(await fetch(url)).text(),href),/НЕ ДЛЯ ПОДАЧИ/);
   await page.reload();
   await visit(page,'organization','Организация');
   assert.equal(await area.locator('input[name="name"]').inputValue(),'ООО Проверка учёта');
   for(const choice of ['production','packaging','eaeu','nonEaeu','export','secondary','recycling'])
    assert.equal(await area.locator('input[value="'+choice+'"]').isChecked(),true);
   await visit(page,'accounting','РОП-Учёт');
   const search=area.getByRole('searchbox');
   await search.fill('несуществующий');
   await area.getByText('Операций по выбранным условиям нет.').waitFor();
   await search.fill('Накладная');
   await area.locator('.mx-entry-more > summary').click();
   await area.getByRole('link',{name:'Накладная.pdf'}).waitFor();
   await area.getByRole('button',{name:'Архивировать',exact:true}).click();
   await area.getByRole('button',{name:'Подтвердить архивирование'}).click();
   await area.getByText('Операций по выбранным условиям нет.').waitFor();
   await area.getByRole('checkbox',{name:'Показать архивные операции'}).check();
   await area.getByRole('button',{name:'История изменений'}).click();
   await area.getByRole('cell',{name:'Архив',exact:true}).waitFor();
   assert.equal(await area.getByRole('row').count(),4);
   for(const width of [320,390]){
    await page.setViewportSize({width,height:844});
    await checkFit(page,width);
   }
   await page.setViewportSize({width:1366,height:850});
   await area.getByRole('button',{name:'Номенклатура',exact:true}).click();
   await area.locator('.mx-nom-extra > summary').click();
   await area.getByLabel('ОКПД 2, ТН ВЭД, маркировка или название по ПП № 2414',{exact:true}).fill('13.92.11.110');
   await area.getByRole('button',{name:'Найти в справочнике'}).click();
   await area.getByRole('cell',{name:'13.92.11.110',exact:true}).waitFor();
   for(const [section,type] of [['Поставки','eaeu'],['Экспорт','export'],['Вторсырьё','secondary'],['Утилизация','recycling'],['Платежи','payment']]){
    await area.getByRole('button',{name:section,exact:true}).click();
    await area.getByRole('button',{name:/^＋ Добавить(?: платёж| операцию)?$/}).click();
    const editor=area.locator('form').first();
    await editor.locator('select[name=type]').selectOption(type);
    await editor.locator('input[name=date]').fill('2026-03-04');
    await editor.locator('input[name=name]').fill('Испытание '+section);
    await editor.locator('input[name=quantity]').fill('20');
    await editor.locator('input[name=reference]').fill('Синтетический документ');
    await editor.getByRole('button',{name:/^Сохранить (?:операцию|запись)$/}).click();
    if(section==='Поставки'){
     const card=area.locator('.mx-supply-entry').filter({has:page.getByText('Испытание Поставки',{exact:true})});
     await card.locator('summary').getByText('04.03.2026 · Импорт из ЕАЭС',{exact:true}).waitFor();
     assert.match(await card.locator(':scope > details > summary').innerText(),/Товары: 20 кг · Упаковка: Не указана/);
     if(captures){
      await mkdir(captures,{recursive:true});
      const originalViewport=page.viewportSize();
      for(const width of [390,777,1366]){
       await page.setViewportSize({width,height:900});
       await checkFit(page,width);
       await page.screenshot({path:join(captures,'journal-supplies-registry-'+width+'.png'),fullPage:true});
      }
      await page.setViewportSize(originalViewport);
     }
     await card.locator(':scope > details > summary').click();
     await card.getByText('Первичный документ: Синтетический документ',{exact:true}).waitFor();
    }else if(type==='export'||type==='payment'){
     const card=area.locator('.mx-registry-entry').filter({hasText:'Синтетический документ'});
     await card.locator('summary').getByText('04.03.2026',{exact:true}).waitFor();
     await card.locator('summary').click();
     await card.getByText('2026-03-04 · Синтетический документ',{exact:true}).waitFor();
    }else await area.getByText('2026-03-04 · Синтетический документ',{exact:true}).waitFor();
   }
   await visit(page,'overview','Обзор');
   for(const label of ['Экспорт','Утилизировано']){
    const card=area.locator('.mx-overview-grid > .mx-card').filter({has:page.getByText(label,{exact:true})});
    await card.waitFor();
    assert.equal(await card.locator('strong').textContent(),'20 кг');
   }
   assert.equal(await area.getByText('Вывоз по журналу',{exact:true}).count(),0);
   await page.locator('#period').selectOption('2027');
   await page.locator('#period').locator('xpath=self::*[not(@disabled)]').waitFor();
   await visit(page,'accounting','РОП-Учёт');
   await area.getByRole('button',{name:'Документы'}).click();
   await area.getByRole('button',{name:'Договоры',exact:true}).click();
   await area.getByRole('button',{name:'Изменить договор'}).click();
   await area.locator('input[name=partyName]').fill('ООО Уточнённая переработка');
   const contractSave=page.waitForResponse(response=>response.url().includes('/api/contract?')&&response.request().method()==='PUT');
   await area.getByRole('button',{name:'Сохранить договор'}).click();
   const contract=await (await contractSave).json();
   assert.equal(contract.version,2);
   assert.equal(contract.snapshot.original.year,2026);
   await mode.selectOption('work');
   await area.getByRole('heading',{name:'Организация',exact:true}).waitFor();
   assert.equal(await area.locator('input[name=name]').inputValue(),'');
  }finally{await browser.close();}
 });
}

if(selected.includes('chromium')){
 test('F001–F010: organization validation and journal persistence for a non-EAEU importer',{timeout:60000},async()=>{
  const browser=await chromium.launch(launchOptions('chromium'));
  try{
   const page=await browser.newPage();
   await page.goto(base);
   await page.locator('#scenario').selectOption('training');
   const area=page.locator('#workspace');
   await area.locator('input[name=name]').waitFor();
   const nav=page.getByRole('navigation',{name:'Разделы кабинета',exact:true});
   await nav.locator('[data-section=accounting]').click();
   await area.getByText(/Сначала сохраните организацию.*ИНН.*Вид деятельности/).waitFor();
   await nav.locator('[data-section=organization]').click();
   const inn=area.locator('input[name=inn]');
   await inn.focus();
   await inn.press('Tab');
   assert.equal(await area.locator('#organization-error-inn').isVisible(),false);
   await inn.pressSequentially('1234567890123');
   assert.equal(await inn.inputValue(),'123456789012');
   await page.context().grantPermissions(['clipboard-read','clipboard-write']);
   await page.evaluate(()=>navigator.clipboard.writeText('01999999921234567890'));
   await inn.press('Control+A');
   await inn.press('Control+V');
   await area.locator('#organization-error-inn').getByText(/не более 12/).waitFor();
   assert.equal(await inn.inputValue(),'123456789012');
   const rejection=await page.evaluate(async()=>{
    const url='./api/state?scenario=training';
    const before=await (await fetch(url)).json();
    const response=await fetch(url,{method:'PUT',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({name:'ООО Ошибочные данные',grossKg:'0',version:before.state.version,
      profileDetails:{inn:'0199999992123',ogrn:'1260199999994',okved:'46.A90',
       kpp:'0199AB001',address:'Синтетический адрес',preparerName:'Эколог',activities:['nonEaeu']}})});
    const after=await (await fetch(url)).json();
    return {status:response.status,body:await response.json(),before:before.state,after:after.state};
   });
   assert.equal(rejection.status,422);
   assert.equal(rejection.body.reason,'INVALID_PROFILE');
   assert.deepEqual(Object.keys(rejection.body.fields).sort(),['inn','ogrn','okved']);
   assert.deepEqual(rejection.after,rejection.before);
   for(const [name,value] of Object.entries({name:'ООО Приёмка импорта',inn:'0199999992',kpp:'0199ab001',
    ogrn:'1260199999994',okved:'46.90',address:'Синтетический адрес',preparerName:'Эколог'}))
    await area.locator('input[name='+name+']').fill(value);
   const ogrn=area.locator('input[name=ogrn]');
   await ogrn.press('End');
   await ogrn.press('A');
   assert.equal(await ogrn.inputValue(),'1260199999994');
   const okved=area.locator('input[name=okved]');
   await okved.evaluate(input=>{
    input.select();
    const clipboardData=new DataTransfer();
    clipboardData.setData('text/plain','46.A90');
    input.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}));
   });
   assert.equal(await okved.inputValue(),'46.90');
   for(const choice of await area.locator('input[name=activities]').all())await choice.uncheck();
   await area.getByRole('button',{name:'Сохранить и перейти к учёту'}).click();
   await area.locator('#organization-error-activities').getByText('Выберите хотя бы один вид деятельности.').waitFor();
   assert.equal(await area.locator('.mx-activities-invalid').count(),1);
   await area.locator('input[value=nonEaeu]').check();
   assert.equal(await area.locator('#organization-error-activities').isVisible(),false);
   const submit=area.getByRole('button',{name:'Сохранить и перейти к учёту'});
   await submit.click();
   await area.locator('#organization-error-ogrn').getByText(/контрольная цифра/).waitFor();
   assert.equal(await area.locator('input[name=name]').inputValue(),'ООО Приёмка импорта');
   assert.equal(await area.locator('input[name=kpp]').inputValue(),'0199AB001');
   await ogrn.fill('1260199999993');
   await submit.click();
   await area.getByRole('heading',{name:'Сводный журнал'}).waitFor();
   await area.getByRole('button',{name:'Добавить запись',exact:true}).click();
   await area.locator('.mx-jrn-add-details > summary').click();
   const form=area.locator('form').first();
   await form.locator('select[name=type]').selectOption('nonEaeu');
   for(const [name,value] of Object.entries({date:'2026-03-04',name:'Одеяла (кроме электрических одеял)',
    code:'6301209000',quantity:'20',reference:'ДТ F001-F005'}))
    await form.locator('input[name='+name+']').fill(value);
   await form.getByText('Подпадает под РОП',{exact:true}).waitFor();
   await form.locator('input[name=name]').fill('Одеяло');
   await form.getByText('Требуется уточнение',{exact:true}).waitFor();
   await form.locator('input[name=name]').fill('Одеяла (кроме электрических одеял)');
   await form.getByText('Подпадает под РОП',{exact:true}).waitFor();
   await form.getByRole('button',{name:/^Сохранить (?:операцию|запись)$/}).click();
   await area.getByText('04.03.2026',{exact:true}).waitFor();
   await page.reload();
   await area.getByRole('heading',{name:'Сводный журнал'}).waitFor();
   await area.getByText('04.03.2026',{exact:true}).waitFor();
   const saved=await page.evaluate(async()=>await (await fetch('./api/state?scenario=training')).json());
   assert.equal(saved.profile.inn,'0199999992');
   assert.equal(saved.profile.kpp,'0199AB001');
   assert.deepEqual(saved.profile.activities,['nonEaeu']);
   assert.equal(saved.state.operations[0].reference,'ДТ F001-F005');
   assert.equal(saved.state.operations[0].type,'nonEaeu');
  }finally{await browser.close();}
 });
}

if(selected.includes('chromium')){
 test('Organization lookup and manual entry share the same saved profile',{timeout:60000},async()=>{
  const browser=await chromium.launch(launchOptions('chromium'));
  try{
   const page=await browser.newPage();
   await page.goto(base);
   await page.locator('#scenario').selectOption('training');
   const area=page.locator('#workspace');
   const input=name=>area.locator('input[name='+name+']');
   const searchMode=area.getByRole('button',{name:'Поиск организации',exact:true});
   const manualMode=area.getByRole('button',{name:'Ручной ввод',exact:true});
   const lookup=area.getByRole('searchbox',{name:'ИНН или наименование для поиска'});
   const details={name:'ООО Подсказка',inn:'0199999992',kpp:'0199AB001',ogrn:'1260199999993',
    address:'Адрес API',legalForm:'ООО',okved:'46.90',okpo:'00123456',okato:'12345678',oktmo:'12345678'};
   const sent=[];
   await page.route('**/api/organization-lookup?*',async route=>{
    const params=route.request().postDataJSON();
    sent.push(params);
    await route.fulfill({json:{items:[params.query===details.inn?details:{name:details.name,inn:details.inn,kpp:details.kpp}]}});
   });
   await input('inn').focus();
   await input('name').focus();
   assert.equal(await area.locator('#organization-error-inn').isVisible(),false);
   await input('inn').fill('123');
   await input('name').focus();
   await area.locator('#organization-error-inn').waitFor();
   await input('inn').clear();
   await input('name').fill('ООО Введено вручную');
   await input('preparerName').fill('Эколог');
   await searchMode.click();
   await input('name').waitFor({state:'hidden'});
   await lookup.fill('Подсказка');
   await lookup.press('Enter');
   await area.getByRole('button',{name:/ООО Подсказка · ИНН/}).click();
   await input('name').waitFor({state:'visible'});
   assert.equal(await input('name').inputValue(),details.name);
   await manualMode.click();
   await lookup.waitFor({state:'hidden'});
   assert.equal(await input('name').inputValue(),'ООО Введено вручную');
   assert.equal(await input('preparerName').inputValue(),'Эколог');
   await searchMode.click();
   assert.equal(await input('name').inputValue(),details.name);
   assert.deepEqual(sent.slice(0,2).map(item=>item.query),['Подсказка','0199999992']);
   await input('address').waitFor();
   assert.equal(await area.locator('.mx-party-type').isVisible(),false);
   assert.equal(await input('kpp').isVisible(),true);
   for(const [key,value] of Object.entries(details))assert.equal(await input(key).inputValue(),value);
   await input('address').fill('Адрес уточнён вручную');
   await area.locator('input[value=nonEaeu]').check();
   await area.getByRole('button',{name:'Сохранить и перейти к учёту'}).click();
   await area.locator('#organization-error-preparerName').getByText(/Заполните поле/).waitFor();
   await input('preparerName').fill('Испытатель');
   await area.getByRole('button',{name:'Сохранить и перейти к учёту'}).click();
   await area.getByRole('heading',{name:'Сводный журнал'}).waitFor();
   const saved=await page.evaluate(async()=>await (await fetch('./api/state?scenario=training')).json());
   assert.equal(saved.profile.address,'Адрес уточнён вручную');
   assert.equal(saved.profile.okpo,'00123456');
   assert.deepEqual(saved.profile.activities,['nonEaeu']);

   const manual=await browser.newPage();
   await manual.goto(base);
   await manual.locator('#scenario').selectOption('training');
   const manualArea=manual.locator('#workspace');
   await manual.route('**/api/organization-lookup?*',route=>route.fulfill({status:503,json:{reason:'ORGANIZATION_LOOKUP_UNAVAILABLE'}}));
   await manualArea.getByRole('button',{name:'Поиск организации',exact:true}).click();
   const manualSearch=manualArea.getByRole('searchbox');
   await manualSearch.fill('0199999992');
   await manualSearch.press('Enter');
   await manualArea.getByText(/Поиск сейчас недоступен/).waitFor();
   await manualArea.getByRole('button',{name:'Ручной ввод',exact:true}).click();
   for(const [key,value] of Object.entries({...details,name:'ООО Ручной ввод',preparerName:'Эколог'}))
    await manualArea.locator('input[name='+key+']').fill(value);
   await manualArea.locator('input[value=production]').check();
   await manualArea.getByRole('button',{name:'Сохранить и перейти к учёту'}).click();
   await manualArea.getByRole('heading',{name:'Сводный журнал'}).waitFor();
   const manualSaved=await manual.evaluate(async()=>await (await fetch('./api/state?scenario=training')).json());
   assert.equal(manualSaved.profile.name,'ООО Ручной ввод');
   assert.equal(manualSaved.profile.okpo,'00123456');
   await manualArea.getByRole('heading',{name:'Сводный журнал'}).waitFor();
   await manual.locator('[data-section=organization]').click();
   const type=manualArea.locator('.mx-party-type select');
   const chooseType=async value=>manualArea.locator('.mx-party-type input[value='+value+']').click();
   assert.equal(await type.inputValue(),'LEGAL');
   const inn=manualArea.locator('input[name=inn]'),kpp=manualArea.locator('input[name=kpp]');
   await inn.clear();
   await chooseType('INDIVIDUAL');
   assert.equal(await inn.getAttribute('placeholder'),'12 цифр');
   assert.equal(await kpp.isVisible(),false);
   assert.equal(await manualArea.locator('input[name=legalForm]').isVisible(),false);
   await kpp.waitFor({state:'hidden'});
   await inn.fill('784806113663');
   assert.equal(await type.inputValue(),'INDIVIDUAL');
   await chooseType('LEGAL');
   assert.equal(await type.inputValue(),'INDIVIDUAL');
   await inn.fill('0199999992');
   assert.equal(await type.inputValue(),'LEGAL');
   await kpp.waitFor({state:'visible'});
  }finally{await browser.close();}
 });
 test('Organization lookup never mixes branches with different KPP',{timeout:60000},async()=>{
  const browser=await chromium.launch(launchOptions('chromium'));
  try{
   const page=await browser.newPage();
   await page.goto(base);
   await page.locator('#scenario').selectOption('training');
   const area=page.locator('#workspace');
   const selected={name:'ООО Филиал А',inn:'0199999992',kpp:'111111111',ogrn:'1260199999993'};
   const other={name:'ООО Филиал Б',inn:selected.inn,kpp:'222222222',ogrn:selected.ogrn,address:'Чужой адрес'};
   await page.route('**/api/organization-lookup?*',async route=>{
    const query=route.request().postDataJSON().query;
    await route.fulfill({json:{items:query===selected.inn?[other]:[selected]}});
   });
   await area.getByRole('button',{name:'Поиск организации',exact:true}).click();
   const search=area.getByRole('searchbox',{name:'ИНН или наименование для поиска'});
   await search.fill('Филиал');
   await search.press('Enter');
   await area.getByRole('button',{name:/ООО Филиал А · ИНН/}).click();
   await area.getByText(/Уточняющие реквизиты не совпали/).waitFor();
   await area.locator('input[name=name]').waitFor({state:'visible'});
   assert.equal(await area.locator('input[name=name]').inputValue(),selected.name);
   assert.equal(await area.locator('input[name=kpp]').inputValue(),selected.kpp);
   assert.notEqual(await area.locator('input[name=address]').inputValue(),other.address);
  }finally{await browser.close();}
 });

}
