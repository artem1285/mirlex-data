import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {workingJournalBinding} from '../server/pp1990-working-documents.mjs';
const {chromium}=await import(process.env.MIRLEX_PLAYWRIGHT_PACKAGE||'playwright');
const base=process.env.MIRLEX_STAGING_TEST_URL||'http://127.0.0.1:3034';
const timeout=60000;

test('mixed journal entries drive PP1990 and PP750 in Chromium and keep previous PostgreSQL revisions', {timeout},async()=>{
 const {Pool}=createRequire(import.meta.url)(process.env.MIRLEX_PG_PACKAGE||'pg');
 const pool=new Pool({connectionString:process.env.MIRLEX_STAGING_DATABASE_URL});
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({acceptDownloads:true});
  await page.goto(base);
  await page.locator('#scenario').selectOption('work');
  const workspace=page.locator('#workspace');
  const profile=workspace.locator('form');
  const requisites={name:'Организация смешанного профиля',inn:'0199999992',kpp:'987654321',
   ogrn:'1260199999993',address:'Адрес испытания',preparerName:'Эколог',legalForm:'ООО',
   registrationDocument:'Лист записи',okved:'13.92',okato:'12345678',oktmo:'12345678',
   phone:'+70000000000',preparerPosition:'Эколог'};
  for(const [key,value] of Object.entries(requisites))await profile.locator('[name="'+key+'"]').fill(value);
  for(const role of ['production','packaging','eaeu','nonEaeu'])
   await profile.locator('[name="activities"][value="'+role+'"]').check();
  for(const flag of ['export','recycling'])
   await profile.locator('[name="flags"][value="'+flag+'"]').check();
  await workspace.getByRole('button',{name:'Сохранить и перейти к учёту'}).click();
  await workspace.getByRole('heading',{name:'РОП-Учёт'}).waitFor();
  const goods='Одеяла (кроме электрических одеял)';
  async function entry(type,code,name,date,reference,quantity='1000'){
   await workspace.getByRole('button',{name:'Добавить запись',exact:true}).click();
   await workspace.locator('.mx-jrn-add-details > summary').click();
   const form=workspace.locator('form');
   await form.locator('[name="type"]').selectOption(type);
   const identifier=['eaeu','nonEaeu'].includes(type)&&code.includes('/')?{packagingMark:code}:{code};
   for(const [key,value] of Object.entries({...identifier,name,date,reference,quantity}))
    await form.locator('[name="'+key+'"]').fill(value);
   const response=page.waitForResponse(r=>r.url().includes('/api/operation')&&r.request().method()==='PUT');
   await form.getByRole('button',{name:/^Сохранить (?:операцию|запись)$/}).click();
   const saved=await response;
   assert.equal(saved.status(),200,await saved.text());
   await workspace.locator('article').filter({hasText:reference}).getByText(date.split('-').reverse().join('.'),{exact:true}).first().waitFor();
   return saved.json();
  }
  await entry('production','13.92.11.110',goods,'2026-03-01','Выпуск товаров № 42');
  await entry('packaging','16.24.11.110','Поддоны деревянные','2026-03-01','Выпуск упаковки № 41');
  await entry('eaeu','6301209000',goods,'2026-03-01','Накладная ЕАЭС № 40');
  await entry('eaeu','PP/5','Полипропилен','2026-03-01','Накладная ЕАЭС № 40');
  await entry('nonEaeu','6301209000',goods,'2026-08-01','ДТ № 39');
  await entry('nonEaeu','6103490001','Брюки мужские или для мальчиков трикотажные или вязаные','2026-10-20','ДТ № 37');
  const last=await entry('nonEaeu','6103490001','Брюки мужские или для мальчиков трикотажные или вязаные','2026-12-20','ДТ № 38');
  const secondRelease=await entry('nonEaeu','6103490001','Брюки мужские или для мальчиков трикотажные или вязаные','2026-12-21','ДТ № 36','2000');
  assert.equal(secondRelease.releaseChoices.length,2);
  assert.equal(last.calculation.requiredKg,2700);
  assert.deepEqual(last.massByKind,{producedGoodsKg:'1000',importedGoodsKg:'3000',packagingKg:'2000'});
  const outside=last.state.operations.find(row=>row.reference==='ДТ № 39');
  const inside=last.state.operations.find(row=>row.reference==='ДТ № 38');
  assert.equal(last.operationScope[outside.id].status,'NOT_APPLICABLE');
  assert.deepEqual(last.operationScope[inside.id],{status:'APPLICABLE',beforeRelease:true,planned:true});
  assert.equal(last.calculation.issues.length,0);
  const payment=await entry('payment','','Платёж без подтверждения','2026-12-01','Платёж № 1','5000.25');
  assert.equal(payment.calculation.feeKopecks,last.calculation.feeKopecks);
  assert.equal(payment.calculation.paymentBalance.remainingKopecks,last.calculation.feeKopecks);
  assert.equal((await pool.query('select current_database() as name')).rows[0].name,'mirlex_cabinet2_test');
  const cookie=(await page.context().cookies()).find(item=>item.name==='mirlex_demo');
  assert.ok(cookie?.value,'Browser session cookie must exist');
  const authenticatedGet=url=>page.request.get(url,{headers:{Cookie:'mirlex_demo='+cookie.value}});
  const organizationId=cookie.value+':work';
  const operation=payment.state.operations.find(row=>row.type==='payment');
  const receipt='bank-receipt-1';
  await pool.query('insert into mirlex2_pp1990_750_source values ($1,2026,$2,$3,true),($1,2026,$4,$3,true)',
   [organizationId,operation.id,'v1',receipt]);
  await pool.query("insert into mirlex2_pp1990_750_snapshot values ($1,2026,'PP1990_APP1',$2,$3,true)",
   [organizationId,{[operation.id]:'v1',[receipt]:'v1'},{confirmedPayments:[{
    organizationId,reportYear:2026,operationId:operation.id,reference:operation.reference,
    paymentDate:operation.date,documentId:receipt,transactionId:'bank-transaction-1',formId:'APP1_T1',
    purpose:'annual_fee',verified:true,accountingReconciled:true,kopecks:'500025'
   }]}]);
  const receiptResponse=await authenticatedGet(base+'/api/state?scenario=work');
  assert.equal(receiptResponse.status(),200,`State after confirmed receipt: ${(await receiptResponse.text()).slice(0,1200)}`);
  const afterReceipt=await receiptResponse.json();
  assert.equal(afterReceipt.calculation.feeKopecks,last.calculation.feeKopecks);
  assert.equal(afterReceipt.calculation.paymentBalance.remainingKopecks,String(BigInt(last.calculation.feeKopecks)-500025n));
  const planned=payment.state.operations.find(row=>row.reference==='ДТ № 38');
  const securityId='verified-guarantee-1';
  await pool.query('insert into mirlex2_pp1990_750_source values ($1,2026,$2,$3,true),($1,2026,$4,$3,true)',
   [organizationId,planned.id,'v1',securityId]);
  await pool.query("insert into mirlex2_pp1990_750_snapshot values ($1,2026,'PP750_INTENT_NOTICE',$2,$3,true)",
   [organizationId,{[planned.id]:'v1',[securityId]:'v1'},{organization:afterReceipt.profile,
    journalBindings:{[planned.id]:workingJournalBinding(planned)},noticeDate:'2026-12-19',shipment:{id:planned.id,organizationId,verified:true,origin:'import_non_eaeu',
     releaseDate:planned.date,kind:'goods',productListed:true,classificationVerified:true,declarationReference:planned.reference},
    fee:{organizationId,shipmentId:planned.id,verified:true,calculationReference:'Расчёт поставки № 38',kopecks:'607500'},
    security:{organizationId,shipmentId:planned.id,originalVerified:true,documentId:securityId,
     kind:'bank_guarantee',number:'№ 11',issuedOn:'2026-12-18',expiresOn:'2027-10-15',kopecks:'607500',
     bankEligibilityVerified:true}
   }]);
  await page.reload();
  const navigation=page.getByRole('navigation',{name:'Разделы кабинета',exact:true});
  await navigation.locator('[data-section="calculation"]').click();
  await workspace.getByRole('button',{name:'Экосбор',exact:true}).click();
  await workspace.locator('.mx-calc-payment > summary').click();
  await workspace.locator('.mx-calc-payment').getByText('Осталось уплатить',{exact:true}).waitFor();
  await workspace.getByRole('button',{name:'Утилизация',exact:true}).click();
  await navigation.locator('[data-section="reports"]').click();
  const prepare=async(name,card,formId,releaseReference)=>{
   const details=workspace.locator('details.mx-report').filter({has:page.locator('summary').getByText(card,{exact:true})});
   if(!await details.getAttribute('open').then(value=>value!==null))await details.locator(':scope > summary').click();
   const row=details.locator('[data-report-form='+formId+']');
   const inner=row.locator('..');if(await inner.getAttribute('open')===null)await inner.locator(':scope > summary').click();
   let releaseId;
   if(releaseReference){
    const select=row.getByRole('combobox',{name:'Поставка для довыпускного расчёта'});
    [releaseId]=await select.selectOption({label:releaseReference});
    assert.equal(releaseId,secondRelease.releaseChoices.find(choice=>choice.date==='2026-12-21').id);
   }
   const pending=page.waitForResponse(r=>r.url().includes('form='+formId)&&r.request().method()==='POST');
   await row.getByRole('button',{name:'Подготовить черновик'}).click();
   const result=await pending;
   if(releaseId)assert.equal(new URL(result.url()).searchParams.get('release'),releaseId);
   assert.equal(result.status(),201,(await result.text()).slice(0,800));
   const saved=await result.json();
   await workspace.locator('[data-saved-report="'+saved.revision.reportId+'"][data-version="'+saved.revision.version+'"]').waitFor();
   return saved;
  };
  const annual=await prepare('Расчёт экологического сбора','Расчёт экологического сбора','PP1990_APP1');
  const experiment=await prepare('Годовой расчёт экосбора по эксперименту','Документы эксперимента','PP1990_APP3');
  await prepare('ПП № 750 · Годовая масса','Документы эксперимента','PP750_APP2');
  const releaseDraft=await prepare('Довыпускной расчёт для уплаты экосбора','Документы эксперимента','PP1990_APP2','2026-12-21 · ДТ № 36');
  assert.equal(releaseDraft.prepared.draft.releaseDate,'2026-12-21');
  const notice=await prepare('Уведомление о намерении самостоятельной утилизации','Документы эксперимента','PP750_INTENT_NOTICE');
  assert.equal(notice.revision.version,1);
  const noticeFile=await authenticatedGet(base+'/api/report?scenario=work&form=PP750_INTENT_NOTICE&version=1&format=html');
  assert.equal(noticeFile.status(),200);
  assert.match(await noticeFile.text(),/Подтвержд|ДТ № 38/);
  assert.equal(annual.revision.version,1);
  assert.equal(experiment.revision.version,1);
  const oldLink=workspace.getByRole('row').filter({hasText:'Расчёт экологического сбора'}).getByRole('link',{name:'HTML'});
  const download=page.waitForEvent('download');
  await oldLink.click();
  const artifact=await download;
  assert.match(artifact.suggestedFilename(),/PP1990_APP1.*html/);
  const oldRoute='/api/report?scenario=work&form=PP1990_APP1&version=1&format=html';
  const original=await (await authenticatedGet(base+oldRoute)).text();
  await workspace.getByRole('row').filter({hasText:'Расчёт экологического сбора'})
   .getByRole('link',{name:'Предпросмотр'}).waitFor();
  const preview=await authenticatedGet(base+oldRoute.replace('format=html','format=preview'));
  assert.ok(preview.headers()['content-disposition'].startsWith('inline'));
  assert.match(preview.headers()['content-security-policy'],/sandbox/);
  assert.equal(await preview.text(),original);
  await navigation.locator('[data-section="accounting"]').click();
  await workspace.locator('article').filter({hasText:'Выпуск товаров № 42'}).getByRole('button',{name:'Изменить'}).click();
  await workspace.locator('form [name="quantity"]').fill('1500');
  const editResponse=page.waitForResponse(r=>r.url().includes('/api/operation')&&r.request().method()==='PUT');
  await workspace.getByRole('button',{name:/^Сохранить (?:операцию|запись)$/}).click();
  const changed=await (await editResponse).json();
  assert.equal(changed.calculation.requiredKg,2850);
  assert.ok(BigInt(changed.calculation.feeKopecks)>BigInt(last.calculation.feeKopecks));
  await navigation.locator('[data-section="reports"]').click();
  const correction=await prepare('Расчёт экологического сбора','Расчёт экологического сбора','PP1990_APP1');
  assert.equal(correction.revision.version,2);
  assert.equal(correction.revision.previousDigest,annual.revision.digest);
  assert.equal(await (await authenticatedGet(base+oldRoute)).text(),original);
  await navigation.locator('[data-section="accounting"]').click();
  await workspace.locator('article').filter({hasText:'ДТ № 38'}).getByRole('button',{name:'Изменить'}).click();
  await workspace.locator('form [name="quantity"]').fill('1100');
  const releaseChange=page.waitForResponse(r=>r.url().includes('/api/operation')&&r.request().method()==='PUT');
  await workspace.getByRole('button',{name:/^Сохранить (?:операцию|запись)$/}).click();
  const releaseState=await (await releaseChange).json();
  assert.equal(releaseState.calculation.requiredKg,changed.calculation.requiredKg);
  assert.ok(!releaseState.forms.includes('PP750_INTENT_NOTICE'));
  assert.equal((await authenticatedGet(base+'/api/report?scenario=work&form=PP750_INTENT_NOTICE&version=1&format=html')).status(),200);
  const declaredExport=await entry('export','13.92.11.110','Вывоз одеял','2026-11-20','ДТ вывоз № 1','100');
  const declaredAct=await entry('recycling','13.92.11.110','Утилизация одеял','2026-11-21','Акт утилизации № 1','100');
  assert.equal(declaredExport.record.exportKg,'0');
  assert.equal(declaredAct.calculation.recycledKg,'0');
  const {operations}=declaredAct.state;
  const production=operations.find(op=>op.type==='production');
  const exported=operations.find(op=>op.type==='export');
  const recycled=operations.find(op=>op.type==='recycling');
  const actId='reviewed-act-1',exportId='reviewed-export-1';
  const dependencies=[production.id,exported.id,recycled.id,actId,exportId];
  for(const id of dependencies)
   await pool.query('insert into mirlex2_pp1990_750_source values ($1,2026,$2,$3,true)',[organizationId,id,'v1']);
  await pool.query("insert into mirlex2_pp1990_750_snapshot values ($1,2026,'PP1990_APP1',$2,$3,true)",[
   organizationId,Object.fromEntries(dependencies.map(id=>[id,'v1'])),
   {journalBindings:Object.fromEntries([production,exported,recycled].map(op=>[op.id,workingJournalBinding(op)])),
    workingEvidence:{attachments:[],positions:[{
     rowId:production.id,group:1,grossKg:'1500',
     export:{verified:true,kg:'100',documentId:exportId,reference:exported.reference,exporter:'Самостоятельно'},
     recycling:{verified:true,documentIds:[actId],currentKg:'100',priorKg:'0',selfRecycledKg:'0',contractRecycledKg:'100',
      registryNumber:'Р-1',actRefs:recycled.reference,contractRefs:'Договор № 1',
      outputName:'Изделие',outputOkpd:'22.22.19',outputKg:'100'}
    }],allocationControl:{serverReservationVerified:true,evidence:[{
     id:actId,documentId:actId,maximumKg:'100',officialVerified:true,registryVerified:true,
     classificationVerified:true,legalPeriodVerified:true,documentVerified:true
    }],allocations:[{id:'allocated-act-1',evidenceId:actId,kg:'100',reportingYear:2026,obligationId:production.id,
     periodEligibilityVerified:true,groupEligibilityVerified:true,carryoverEligibilityVerified:true,externalPriorUseChecked:true}]}}}
  ]);
  await page.reload();
  await navigation.locator('[data-section="calculation"]').click();
  const productionCard=workspace.locator('.mx-calc-position').filter({hasText:'Выпуск товаров № 42'});
  await productionCard.locator('xpath=ancestor::details[contains(@class,"mx-calc-category")]').locator(':scope > summary').click();
  await productionCard.locator(':scope > summary').click();
  await productionCard.getByText('Выпуск товаров № 42',{exact:true}).waitFor();
  const reviewed=await (await authenticatedGet(base+'/api/state?scenario=work')).json();
  assert.equal(reviewed.record.exportKg,'100');
  assert.equal(reviewed.calculation.recycledKg,'100');
  assert.ok(BigInt(reviewed.calculation.feeKopecks)<BigInt(changed.calculation.feeKopecks));
  await navigation.locator('[data-section="reports"]').click();
  assert.equal((await prepare('Расчёт экологического сбора','Расчёт экологического сбора','PP1990_APP1')).revision.version,3);
  assert.equal(await (await authenticatedGet(base+oldRoute)).text(),original);
  await navigation.locator('[data-section="overview"]').click();
  for(const label of ['Произведено товаров','Импортировано товаров','Масса упаковки','Подтверждённая оплата экосбора','Остаток к уплате'])
   await workspace.getByText(label,{exact:true}).waitFor();
  await page.locator('#period').selectOption('2027');
  assert.equal(await page.locator('#period').inputValue(),'2027');
  const next=await (await authenticatedGet(base+'/api/state?scenario=work&year=2027')).json();
  assert.equal(next.profile.name,requisites.name);
  assert.deepEqual(next.state.operations,[]);
  assert.deepEqual(next.history,[]);
  await page.reload();
  await page.locator('#period').waitFor();
  assert.equal(await page.locator('#period').inputValue(),'2027');
  const other=await browser.newPage();
  const anonymous=await other.request.get(base+oldRoute);
  assert.equal(anonymous.status(),401);
  assert.equal((await anonymous.json()).reason,'DEMO_SESSION_REQUIRED');
  await other.goto(base);
  const otherCookie=(await other.context().cookies()).find(item=>item.name==='mirlex_demo');
  assert.ok(otherCookie?.value&&otherCookie.value!==cookie.value);
  const foreign=await other.request.get(base+oldRoute,{headers:{Cookie:'mirlex_demo='+otherCookie.value}});
  assert.equal(foreign.status(),422);
  assert.equal((await foreign.json()).reason,'SAVED_REVISION_SCOPE');
 }finally{await browser.close();await pool.end();}
});

test('Non-EAEU importer uploads an Excel original, calculates the fee and downloads a saved draft in Chromium',{timeout},async()=>{
 const {draftXlsx}=await import('../core/draft-xlsx.mjs');
 const {readFile}=await import('node:fs/promises');
 const browser=await chromium.launch({executablePath:process.env.MIRLEX_CHROMIUM_BINARY});
 try{
  const page=await browser.newPage({acceptDownloads:true});
  page.setDefaultTimeout(7500);
  await page.goto(base);
  const area=page.locator('#workspace');
  const nav=page.getByRole('navigation',{name:'Разделы кабинета',exact:true});
  const go=section=>nav.locator('[data-section="'+section+'"]').click();
  const status=page.locator('#status');
  const organization='ООО Испытательный импортёр';
  const product='Брюки мужские или для мальчиков трикотажные или вязаные';
  const reference='ДТ 10000000/201126/0000042';
  const operation={name:product,code:'6103490001',date:'2026-11-20',quantity:'1000',reference};
  const profile={name:organization,inn:'0199999992',kpp:'987654321',ogrn:'1260199999993',
   address:'Адрес испытания',preparerName:'Эколог',legalForm:'ООО',registrationDocument:'Лист записи',
   okved:'46.90',okato:'12345678',oktmo:'12345678',phone:'+70000000000',preparerPosition:'Эколог'};
  await area.getByRole('button',{name:'Ручной ввод',exact:true}).click();
  for(const [key,value] of Object.entries(profile))await area.locator('form [name="'+key+'"]').fill(value);
  await area.locator('[name=activities][value=nonEaeu]').check();
  await area.getByRole('button',{name:'Сохранить и перейти к учёту'}).click();
  await area.getByRole('heading',{name:'Сводный журнал'}).waitFor();
  await area.getByRole('button',{name:'Документы'}).click();
  const original='declaration-42.xlsx';
  const workbook=draftXlsx([{name:'Декларация',rows:[Object.values(operation)]}]);
  await area.getByLabel('Первичный документ').setInputFiles({name:original,
   mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:workbook});
  // Reproduce navigation to the registry while the original is still being uploaded.
  let allowUpload,uploadStarted;
  const uploadGate=new Promise(resolve=>{allowUpload=resolve;});
  const started=new Promise(resolve=>{uploadStarted=resolve;});
  await page.route('**/api/document?*',async route=>{
   if(route.request().method()==='POST'){uploadStarted();await uploadGate;}
   await route.continue();
  });
  const uploaded=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/document'&&r.request().method()==='POST');
  try{
   await area.getByRole('button',{name:'Сохранить документы'}).click();
   await started;
   await area.getByRole('button',{name:'Реестр документов',exact:true}).click();
  }finally{allowUpload();}
  const uploadResponse=await uploaded;
  assert.equal(uploadResponse.status(),201,await uploadResponse.text());
  await page.unroute('**/api/document?*');
  await area.locator('summary').getByText(original,{exact:true}).waitFor();
  await area.getByRole('button',{name:'Журнал',exact:true}).click();
  await area.getByRole('button',{name:'Добавить запись',exact:true}).click();
  await area.locator('.mx-jrn-add-details > summary').click();
  const editor=area.locator('form');
  assert.equal(await editor.locator('[name=type]').inputValue(),'nonEaeu');
  for(const [key,value] of Object.entries(operation))await editor.locator('[name="'+key+'"]').fill(value);
  await editor.getByLabel('Сохранённый оригинал').selectOption({label:original});
  await editor.getByRole('button',{name:/^Сохранить (?:операцию|запись)$/}).click();
  await area.getByText(operation.date.split('-').reverse().join('.'),{exact:true}).waitFor();
  await page.reload();
  await go('accounting');
  const entry=area.locator('article').filter({hasText:reference});
  await entry.locator('.mx-entry-more > summary').click();
  await entry.getByRole('link',{name:original}).waitFor();
  const originalDownload=page.waitForEvent('download');
  await entry.getByRole('link',{name:original}).click();
  assert.deepEqual(await readFile(await (await originalDownload).path()),workbook);
  await go('calculation');
  const breakdown=area.locator('.mx-calc-position').filter({hasText:reference});
  await breakdown.locator('xpath=ancestor::details[contains(@class,"mx-calc-category")]').locator(':scope > summary').click();
  await breakdown.locator(':scope > summary').click();
  await breakdown.getByText(reference,{exact:true}).waitFor();
  const fee=new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',minimumFractionDigits:2}).format(6075);
  await area.getByRole('button',{name:'Экосбор',exact:true}).click();
  await area.locator('.mx-calc-totals > details').first().getByText(fee,{exact:true}).first().waitFor();
  await area.getByRole('button',{name:'Перейти к отчётности'}).click();
  const reports=area.locator('details.mx-report').filter({hasText:'Документы эксперимента'});
  await reports.locator(':scope > summary').click();
  const inner=reports.locator('[data-report-form=PP1990_APP3]').locator('..');if(await inner.getAttribute('open')===null)await inner.locator(':scope > summary').click();
  const annual='Годовой расчёт экосбора по эксперименту';
  const response=page.waitForResponse(r=>r.url().includes('form=PP1990_APP3')&&r.request().method()==='POST');
  await reports.locator('.mx-row').filter({hasText:annual}).getByRole('button',{name:'Подготовить черновик'}).click();
  const saved=await response;
  assert.equal(saved.status(),201,await saved.text());
  assert.equal((await saved.json()).canFileWithAuthority,false);
  await status.getByText('Сохранена версия 1.',{exact:true}).waitFor();
  const row=area.getByRole('row').filter({hasText:annual});
  for(const format of ['HTML','XLSX']){
   const pending=page.waitForEvent('download');
   await row.getByRole('link',{name:format,exact:true}).click();
   const file=await pending;
   assert.match(file.suggestedFilename(),new RegExp('PP1990_APP3.*\\.'+format.toLowerCase()+'$'));
   const contents=await readFile(await file.path());
   assert.ok(contents.includes(Buffer.from(organization)));
   assert.ok(contents.includes(Buffer.from('НЕ ДЛЯ ПОДАЧИ')),format+' draft notice');
   assert.ok(contents.includes(Buffer.from('6075')),format+' fee');
   if(format==='XLSX')assert.equal(contents.readUInt32LE(0),0x04034b50);
  }
 }finally{await browser.close();}
});
