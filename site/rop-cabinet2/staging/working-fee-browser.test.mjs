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
  const requisites={name:'Организация смешанного профиля',inn:'1234567890',kpp:'987654321',
   ogrn:'1234567890123',address:'Адрес испытания',preparerName:'Эколог',legalForm:'ООО',
   registrationDocument:'Лист записи',okved:'13.92',okato:'12345678',oktmo:'12345678',
   phone:'+70000000000',preparerPosition:'Эколог'};
  for(const [key,value] of Object.entries(requisites))await profile.locator('[name="'+key+'"]').fill(value);
  for(const role of ['production','packaging','eaeu','nonEaeu'])
   await profile.locator('[name="activities"][value="'+role+'"]').check();
  await workspace.getByRole('button',{name:'Сохранить и перейти к учёту'}).click();
  await workspace.getByRole('heading',{name:'РОП-Учёт'}).waitFor();
  const goods='Одеяла (кроме электрических одеял)';
  async function entry(type,code,name,date,reference,quantity='1000'){
   await workspace.getByRole('button',{name:'＋ Добавить'}).click();
   const form=workspace.locator('form');
   await form.locator('[name="type"]').selectOption(type);
   for(const [key,value] of Object.entries({code,name,date,reference,quantity}))
    await form.locator('[name="'+key+'"]').fill(value);
   const response=page.waitForResponse(r=>r.url().includes('/api/operation')&&r.request().method()==='PUT');
   await form.getByRole('button',{name:'Сохранить операцию'}).click();
   const saved=await response;
   assert.equal(saved.status(),200,await saved.text());
   await workspace.getByText(date+' · '+reference,{exact:true}).first().waitFor();
   return saved.json();
  }
  await entry('production','13.92.11.110',goods,'2026-03-01','Выпуск товаров № 42');
  await entry('packaging','16.24.11.110','Поддоны деревянные','2026-03-01','Выпуск упаковки № 41');
  await entry('eaeu','6301100000',goods,'2026-03-01','Накладная ЕАЭС № 40');
  await entry('eaeu','PP/5','Полипропилен','2026-03-01','Накладная ЕАЭС № 40');
  await entry('nonEaeu','6301100000',goods,'2026-08-01','ДТ № 39');
  await entry('nonEaeu','6103490001','Брюки мужские или для мальчиков трикотажные или вязаные','2026-10-20','ДТ № 37');
  const last=await entry('nonEaeu','6103490001','Брюки мужские или для мальчиков трикотажные или вязаные','2026-12-20','ДТ № 38');
  assert.equal(last.calculation.requiredKg,2700);
  assert.equal(last.calculation.issues.length,0);
  const payment=await entry('payment','','Платёж без подтверждения','2026-12-01','Платёж № 1','5000.25');
  assert.equal(payment.calculation.feeKopecks,last.calculation.feeKopecks);
  assert.equal(payment.calculation.paymentBalance.remainingKopecks,last.calculation.feeKopecks);
  assert.equal((await pool.query('select current_database() as name')).rows[0].name,'mirlex_cabinet2_test');
  const cookie=(await page.context().cookies()).find(item=>item.name==='mirlex_demo');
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
  const afterReceipt=await (await page.request.get(base+'/api/state?scenario=work')).json();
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
  await workspace.getByText('Остаток к уплате после подтверждённых платежей',{exact:true}).waitFor();
  await navigation.locator('[data-section="reports"]').click();
  const prepare=async(name,card,formId)=>{
   const details=workspace.locator('details').filter({has:page.locator('summary').getByText(card,{exact:true})});
   if(!await details.getAttribute('open').then(value=>value!==null))await details.locator('summary').click();
   const row=details.locator('.mx-row').filter({has:page.getByText(name,{exact:true})});
   const pending=page.waitForResponse(r=>r.url().includes('form='+formId)&&r.request().method()==='POST');
   await row.getByRole('button',{name:'Подготовить черновик'}).click();
   const result=await pending;
   assert.equal(result.status(),201,(await result.text()).slice(0,800));
   await workspace.getByRole('heading',{name:'История черновиков'}).waitFor();
   return result.json();
  };
  const annual=await prepare('Расчёт экологического сбора','Расчёт экологического сбора','PP1990_APP1');
  const experiment=await prepare('Годовой расчёт экосбора по эксперименту','Документы эксперимента','PP1990_APP3');
  await prepare('ПП № 750 · Годовая масса','Документы эксперимента','PP750_APP2');
  await prepare('Довыпускной расчёт для уплаты экосбора','Документы эксперимента','PP1990_APP2');
  const notice=await prepare('Уведомление о намерении самостоятельной утилизации','Документы эксперимента','PP750_INTENT_NOTICE');
  assert.equal(notice.revision.version,1);
  const noticeFile=await page.request.get(base+'/api/report?scenario=work&form=PP750_INTENT_NOTICE&version=1&format=html');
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
  const original=await (await page.request.get(base+oldRoute)).text();
  await workspace.getByRole('row').filter({hasText:'Расчёт экологического сбора'})
   .getByRole('link',{name:'Предпросмотр'}).waitFor();
  const preview=await page.request.get(base+oldRoute.replace('format=html','format=preview'));
  assert.ok(preview.headers()['content-disposition'].startsWith('inline'));
  assert.match(preview.headers()['content-security-policy'],/sandbox/);
  assert.equal(await preview.text(),original);
  await navigation.locator('[data-section="accounting"]').click();
  await workspace.locator('article').filter({hasText:'Выпуск товаров № 42'}).getByRole('button',{name:'Изменить'}).click();
  await workspace.locator('form [name="quantity"]').fill('1500');
  const editResponse=page.waitForResponse(r=>r.url().includes('/api/operation')&&r.request().method()==='PUT');
  await workspace.getByRole('button',{name:'Сохранить операцию'}).click();
  const changed=await (await editResponse).json();
  assert.equal(changed.calculation.requiredKg,2850);
  assert.ok(BigInt(changed.calculation.feeKopecks)>BigInt(last.calculation.feeKopecks));
  await navigation.locator('[data-section="reports"]').click();
  const correction=await prepare('Расчёт экологического сбора','Расчёт экологического сбора','PP1990_APP1');
  assert.equal(correction.revision.version,2);
  assert.equal(correction.revision.previousDigest,annual.revision.digest);
  assert.equal(await (await page.request.get(base+oldRoute)).text(),original);
  await navigation.locator('[data-section="accounting"]').click();
  await workspace.locator('article').filter({hasText:'ДТ № 38'}).getByRole('button',{name:'Изменить'}).click();
  await workspace.locator('form [name="quantity"]').fill('1100');
  const releaseChange=page.waitForResponse(r=>r.url().includes('/api/operation')&&r.request().method()==='PUT');
  await workspace.getByRole('button',{name:'Сохранить операцию'}).click();
  const releaseState=await (await releaseChange).json();
  assert.equal(releaseState.calculation.requiredKg,changed.calculation.requiredKg);
  assert.ok(!releaseState.forms.includes('PP750_INTENT_NOTICE'));
  assert.equal((await page.request.get(base+'/api/report?scenario=work&form=PP750_INTENT_NOTICE&version=1&format=html')).status(),200);
  const other=await browser.newPage();
  await other.goto(base);
  assert.equal((await other.request.get(base+oldRoute)).status(),422);
 }finally{await browser.close();await pool.end();}
});
