import {exactKgUnits,decimalUnits,validJournalKg,sumKg,kgScale} from './journal-mass.mjs';
import {organizationErrors,organizationFields} from './organization-requisites.mjs';
import {reportDeadline} from './report-deadlines.mjs';
import {enumeration,packPurposes,packTypes,characteristicChoices,closurePurposes,closureNames,normalize868Details} from './pp868-fields.mjs';
import {topics,materials} from './guide.mjs';
const root=document.querySelector('#mirlex-cabinet2');
root.addEventListener('reset',event=>queueMicrotask(()=>{
 for(const wrapper of event.target.querySelectorAll('.mx-jrn-local-date'))refreshJournalDate(wrapper);
}));
root.addEventListener('wheel',event=>{
 if(event.target.matches('input[type=number]:focus'))event.preventDefault();
},{passive:false});
const workspace=root.querySelector('#workspace');
const status=root.querySelector('#status');
const selector=root.querySelector('#scenario');
const period=root.querySelector('#period');
if(root.dataset.authenticatedOnly==='true'){
 selector.value='work';
 for(const option of [...selector.options])if(option.value!=='work')option.remove();
}else if(new URL(location.href).searchParams.get('scenario')==='training')selector.value='training';
const sections=[...root.querySelectorAll('[data-section]')];
const formNames={PP868_APP4:'Информация об упаковке · приложение № 4',PP868_APP5:'Информация о товарах · приложение № 5',PP1991_ROP_PRODUCTION:'Заявление о производстве · РОП',PP1991_SHARE_PRODUCTION:'Заявление о производстве · доля вторсырья',PP1991_ROP_TECHNICAL:'Техническая заявка · РОП',PP1991_SHARE_TECHNICAL:'Техническая заявка · доля вторсырья',PP1991_ROP_APP1:'Предварительный баланс · понижающий коэффициент РОП',PP1991_SHARE_APP1:'Предварительный баланс · доля вторсырья',PP1486_APP1:'Сведения о декларациях на товары · приложение № 1',PP1486_APP2:'Сведения о CN 23 · приложение № 2',PP1486_APP3:'Сведения о статистических формах · приложение № 3',PP741_APP1:'Отчётность о массе товаров и упаковки',PP741_APP2:'Довыпускная отчётность о массе товаров и упаковки',PP742_APP1:'Отчётность об утилизации',PP1990_APP1:'Расчёт экологического сбора',PP1990_APP2:'Довыпускной расчёт для уплаты экосбора',PP1990_APP3:'Годовой расчёт экосбора по эксперименту',PP750_APP2:'ПП № 750 · Годовая масса',PP750_APP3:'ПП № 750 · Отчётность об утилизации',
 PP1990_APP4:'Заявление о совместной сверке',PP1990_APP6:'Заявление о зачёте',PP1990_APP8:'Заявление о возврате',
 PP750_INTENT_NOTICE:'Уведомление о намерении самостоятельной утилизации',SURETY_299:'Проект договора поручительства'};
const stateErrors={HISTORICAL_EXPORT_FORM_MAPPING_REVIEW:'Пункт 6 ПП № 1486 требует корректировки массы после вывоза товара с ранее выполненной утилизацией. Заполнение граф ПП № 742 требует нормативной сверки.',HISTORICAL_EXPORT_OR_GROUP_REVIEW:'Историческая корректировка вывоза требует сверки граф расчёта по ПП № 1990.',MONEY_ROUNDING_REVIEW:'Точная сумма рассчитана. Правило округления окончательной суммы требует подтверждения.',ORGANIZATION_CONTEXT_CHANGED:'Организация в сессии изменилась. Откройте актуальную карточку перед сохранением.',
WORD_IMPORT_BUSY:'Сейчас обрабатываются другие карточки Word. Повторите попытку через несколько секунд.',
STAGING_DATABASE_UNAVAILABLE:'Хранилище временно недоступно. Перед повтором проверьте, сохранилось ли изменение.',
 MIRLEX_LOGIN_REQUIRED:'Сессия истекла. Войдите в кабинет в другой вкладке и повторите действие здесь.',
REPORT_PROFILE_EVIDENCE_MISMATCH:'ИНН или регистрационный номер в подтверждении расходится с карточкой. Нужен актуальный подтверждённый источник.',
 REPORT_ORGANIZATION_REQUIRED:'Заполните отмеченные реквизиты в карточке организации.',
 VERIFIED_SURETY_PARTIES_REQUIRED:'Уточните подтверждённые реквизиты сторон договора поручительства.',
INVALID_PRIMARY_DOCUMENT_REQUISITES:'Проверьте вид и дату первичного документа.',
ACT_HAS_LINKED_OPERATIONS:'Архивирование недоступно, пока акт связан с активной операцией журнала.',
ACT_ARCHIVED:'Восстановите акт из архива перед редактированием.',
INVALID_OPERATION_SOURCE:'Выберите допустимую исходную операцию в этом периоде.',DUPLICATE_PAYMENT:'Платёжный документ уже внесён.',
 DUPLICATE_OPERATION_LINE:'В журнале уже есть такая строка первичного документа.',
 INVALID_DISTINCT_OPERATION_REASON:'Укажите фактический номер отдельной строки документа и причину самостоятельной операции до 250 символов.',
 NOMENCLATURE_LINKED:'Позиция связана с журналом или его историей. Удаление навсегда запрещено.', CALCULATION_INCOMPLETE:'Расчёт содержит замечания. Сначала устраните их.', DUPLICATE_NOMENCLATURE:'Такая позиция уже сохранена. Найдите её в реестре или архиве.', INVALID_NOMENCLATURE:'Проверьте код и наименование позиции.',
INVALID_WORD_CARD:'Не удалось прочитать карточку Word. Проверьте формат DOC или DOCX.',
 INVALID_JOURNAL_MAPPING:'Проверьте строку заголовков и уникальность сопоставленных столбцов.',
 INVALID_JOURNAL_EDIT:'Проверьте изменения строки предпросмотра.',
 INVALID_JOURNAL_FILE:'Не удалось прочитать книгу Excel. Используйте XLSX до 2 МБ и до 500 строк.',
 WORKBOOK_ROW_LIMIT:'В книге больше 500 строк операций. Разделите её на несколько файлов до 500 строк и импортируйте их по очереди.',
 WORKBOOK_RANGE_LIMIT:'Размер листа превышает технический предел. Перенесите данные в чистый шаблон и разделите их на файлы до 500 строк.',
 WORKBOOK_SHEET_LIMIT:'В книге больше 12 листов. Разделите её на несколько файлов.',
 WORKBOOK_HIDDEN_DATA:'Обнаружены скрытые строки, колонки или листы. Отобразите их и удалите лишнее перед импортом.',
 WORKBOOK_MERGED_CELLS:'Найдены объединённые ячейки. Разъедините их и заполните реквизиты в каждой строке.',
 WORKBOOK_FORMULA:'Найдена формула. Замените формулы проверенными значениями перед импортом.',
 WORKBOOK_CELL_ERROR:'Обнаружена ячейка с ошибкой Excel. Исправьте значение перед импортом.',
 WORKBOOK_ACTIVE_CONTENT:'В книге есть встроенные объекты, макросы или внешние связи. Перенесите значения в чистый шаблон.',
 WORKBOOK_EXTERNAL_LINK:'В книге есть внешние ссылки. Удалите их или перенесите значения в чистый шаблон.',
 WORKBOOK_ARCHIVE_LIMIT:'Книга содержит неподдерживаемый архив. Сохраните данные в новом XLSX по шаблону.',
 WORKBOOK_UNSUPPORTED_XML:'Книга содержит неподдерживаемую разметку XML. Перенесите данные в чистый шаблон.',
 STATE_CONFLICT:'Данные изменились. Обновите страницу перед сохранением.',
 EXPERIMENT_MASS_PRECISION:'Для учебной поставки укажите массу, кратную 10 кг.',
 ACTIVITY_REQUIRED:'Выберите хотя бы один вид деятельности.',
 ACTIVITY_IN_USE:'Для этого признака уже есть операции. Сначала измените операции.',
 INVALID_OPERATION:'Проверьте вид операции, дату, количество и код ОКПД 2 из перечня для производства товаров.',
 FILE_TYPE_OR_NAME_REJECTED:'Имя, расширение и содержимое файла не соответствуют поддерживаемому формату.',
 INPUT_TOO_LARGE:'Размер файла превышает 2 МБ.',
 DOCUMENT_NOT_FOUND:'Документ не найден в этой организации.',
 DUPLICATE_DOCUMENT:'Обнаружен возможный дубликат документа.', INVALID_DOCUMENT_METADATA:'Проверьте реквизиты документа.', DOCUMENT_VERSION_CONFLICT:'Версия документа изменилась. Обновите реестр.', DOCUMENT_HAS_LINKS:'Документ связан с сохранённой операцией или договором. Архивирование не должно скрывать подтверждающие сведения.', DOCUMENT_ARCHIVED:'Восстановите документ из архива перед новой привязкой.', CONTRACT_HAS_LINKS:'Договор связан с сохранёнными операциями или актами.', CONTRACT_ARCHIVED:'Восстановите договор из архива перед использованием.',
 OPERATION_ARCHIVED:'Операция уже архивирована.',
 PACKAGING_MARKING_CONFLICT:'Сверьте материал, группу и маркировку упаковки со справочником.',
 PACKAGING_HAS_LINKED_ROWS:'Сначала скорректируйте или архивируйте связанные строки упаковки.',
 EXPORT_SOURCE_MASS_EXCEEDED:'Масса вывоза превышает доступную массу выбранной исходной операции.',
 INVALID_EXPORT_DETAILS:'Проверьте категорию вывоза и сведения о получателе.',
 INVALID_PACKAGING_PARENT:'Выберите действующую товарную позицию той же поставки и даты.',
 ACT_DRAFT_NOT_FOUND:'Версия черновика акта не найдена в этом отчётном году.',
 ACT_OPERATION_PERIOD_CONFLICT:'Дата утилизации должна входить в период, указанный в акте.',
 MIRLEX_ACCESS_DENIED:'Проверьте реквизиты входа и право на кабинет № 2.',
 MIRLEX_AUTH_UNAVAILABLE:'Сервис входа MIRLEX временно недоступен.',
 INVALID_CONTRACT:'Проверьте номер, даты и реквизиты контрагента.',
 CONTRACT_NOT_FOUND:'Версия договора не найдена в этой организации.',
 CONTRACT_PERIOD_CONFLICT:'Дата операции вне срока договора.',
 CONTRACT_PARTY_OR_PERIOD_CONFLICT:'Исполнитель или период акта не соответствует договору.',
 PROFILE_REQUIRED:'Сначала сохраните организацию.',
 ORGANIZATION_HAS_LINKS:'Организация не удалена: с ней связаны записи учёта, документы, номенклатура или история. Данные сохранены.',
 INVALID_PROFILE:'Проверьте реквизиты организации.',
 INVALID_INPUT:'Укажите название и положительную фактическую массу в кг.',
 STAGING_SERVER_ERROR:'Тестовый сервер временно недоступен.'};
let section='organization',kind=selector.value,current,loading=0,reportSection='Формы',accountSection='Журнал',calcSection='Утилизация',agency='Все';
const isWorking=()=>['work','training'].includes(kind);
const openedReports=new Set(),openedReportForms=new Set();
let reportNomenclatureTarget=null;
let workingYear=2026;
try{if(sessionStorage.getItem('mirlex-report-year')==='2027')workingYear=2027;}catch{}
function node(tag,text,...children){
 const element=document.createElement(tag);
 if(text!=null)element.textContent=text;
 element.append(...children);
 return element;
}
function button(label,action){
 const result=node('button',label);
 result.type='button';
 result.addEventListener('click',action);
 return result;
}
function link(label,href){
 const result=node('a',label);
 result.href=href;
 return result;
}
function endpoint(path,params={},scenario=kind){
 return './api/'+path+'?'+new URLSearchParams({scenario,...(['work','training'].includes(scenario)?{year:workingYear}:{}),...params});
}
function mutationHeaders(organizationId=current?.profile?.id){
 return {'Content-Type':'application/json',...(organizationId?{'X-Mirlex-Organization':organizationId}:{})};
}
async function request(path,method='GET',data,organizationId){
 const response=await fetch(path,{method,...(method==='GET'?{}:{headers:mutationHeaders(organizationId)}),
  ...(data?{body:JSON.stringify(data)}:{})});
 const value=await response.json();
 if(!response.ok)throw Object.assign(Error(value.reason==='INVALID_OPERATION'&&value.detail?value.detail:stateErrors[value.reason]??'Операция не выполнена ('+value.reason+').'),{reason:value.reason,fields:value.fields,sheet:value.sheet,part:value.part,row:value.row,existingIds:value.existingIds,blocked:value.blocked});
 return value;
}
const showError=error=>{status.textContent=error instanceof TypeError?'Нет связи с сервером. Повторите попытку.':error.message;};
async function load(reset=false){
 const id=++loading;
 let result;
 try{result=await request(endpoint('state'));}
 catch(error){
  if(error.reason!=='MIRLEX_LOGIN_REQUIRED'||id!==loading)throw error;
  current=null;
  period.disabled=true;
  updateOrganizationLabel();
  status.textContent='';
  workspace.replaceChildren(loginForm());
  logout.hidden=true;
  return;
 }
 if(id!==loading)return;
 current=result;
 logout.hidden=!result.mirlexAuthenticated;
 if(reset){
  let remembered;
  try{remembered=sessionStorage.getItem('mirlex-section-'+kind);}catch{}
  section=sections.some(control=>control.dataset.section===remembered)?remembered:
   result.state.visited?'overview':'organization';
  // Restore the last accounting subsection for this specific organization and scenario.
  // accounting() validates it against the currently available tabs.
  accountSection='Журнал';
  try{accountSection=sessionStorage.getItem('mirlex-account-section-'+kind+'-'+result.profile.id)||'Журнал';}catch{}

 }
 status.textContent=result.training?'Испытательное предприятие · только синтетические данные.':'';
 render();
}
const logout=button('Выйти',async()=>{
 logout.disabled=true;
 try{
  const result=await request(endpoint('session',{},'work'),'POST',{logout:true});
  await load(true);
  if(result.revoked===false)
   status.textContent='Вы вышли в этом браузере. MIRLEX не подтвердил завершение серверной сессии.';
 }catch(error){showError(error);}
 finally{logout.disabled=false;}
});
logout.hidden=true;
root.querySelector('#help-toggle').before(logout);
function loginForm(){
 const email=field('Электронная почта MIRLEX','email','','email');
 email.querySelector('input').autocomplete='username';
 const password=field('Пароль MIRLEX','password','','password');
 password.querySelector('input').autocomplete='current-password';
 const submit=node('button','Войти');
 submit.type='submit';
 const form=node('form',null,node('h2','Вход в MIRLEX'),email,password,submit);
 form.method='post';
 form.append(root.querySelector('#account-actions').content.cloneNode(true));
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  submit.disabled=true;
  try{
   await request(endpoint('session',{},'work'),'POST',Object.fromEntries(new FormData(form)));
   form.reset();
   if(isWorking())await load(true);
   if(!current)status.textContent='Браузер не сохранил сессию. Откройте кабинет в отдельной вкладке и войдите там.';
  }catch(error){showError(error);}
  finally{submit.disabled=false;}
 });
 return form;
}
function journalDraftIsDirty(){
 return Boolean(workspace.querySelector('.mx-journal-editor[data-dirty]'));
}
function discardJournalDraft(){
 return (!journalDraftIsDirty()||window.confirm('В журнале есть несохранённые изменения. Закрыть форму?'))&&
  (!workspace.querySelector('.mx-nom-editor[data-dirty]')||window.confirm('В номенклатуре есть несохранённые изменения. Закрыть форму?'));
}
window.addEventListener('beforeunload',event=>{
 if(!journalDraftIsDirty()&&!workspace.querySelector('.mx-nom-editor[data-dirty]'))return;
 event.preventDefault();
 event.returnValue='';
});
function navigate(target){
 if(target!==section&&!discardJournalDraft())return;
 section=target;
 try{sessionStorage.setItem('mirlex-section-'+kind,target);}catch{}
 if(current)render();
}
function field(label,name,value,type='text'){
 if(type==='date')return journalDate(label,name,value);
 return rawField(label,name,value,type);
}
function rawField(label,name,value,type){
 const input=node('input');
 Object.assign(input,{name,value,type,required:true});
 if(type==='number')Object.assign(input,{min:kind==='experiment'?10:1,max:99999999,step:kind==='experiment'?10:1});
 else input.maxLength=150;
 return node('label',label,input);
}
function organizationFormValidation(form){
 form.noValidate=true;
 const targets=new Map();
 let attempted=false;
 for(const [key,rule] of Object.entries(organizationFields)){
  const input=form.elements.namedItem(key);
  if(!input)continue;
  const message=node('small');
  message.id='organization-error-'+key;
  message.hidden=true;
  input.setAttribute('aria-describedby',message.id);
  input.maxLength=rule.max;
  input.required=Boolean(rule.required);
  input.removeAttribute('pattern');
  if(['inn','ogrn','okpo','okato','oktmo','okved','phone'].includes(key))input.inputMode=key==='okved'?'decimal':key==='phone'?'tel':'numeric';
  if(key==='kpp'){input.inputMode='text';input.autocapitalize='characters';}
  input.after(message);
  const hints={registrationDocument:'Укажите реквизиты листа записи ЕГРЮЛ / ЕГРИП либо ранее выданного свидетельства о государственной регистрации. Используется при формировании отчётности по РОП.',preparerPosition:'Должность лица, которое заполняет отчётность по РОП. Например, инженер-эколог.',signerName:'Лицо, уполномоченное представлять отчётность. Может отличаться от составителя.',signerAuthority:'Устав, доверенность или иной документ; укажите реквизиты. Сведения не заменяют подтверждение полномочий.'};
  if(hints[key]){
   const hint=styled('small','mx-requisite-hint',hints[key]);
   hint.id='organization-hint-'+key;
   input.placeholder=key==='registrationDocument'?'Лист записи ЕГРЮЛ от ДД.ММ.ГГГГ':key==='preparerPosition'?'Например, инженер-эколог':key==='signerName'?'Фамилия, имя, отчество':'Документ и реквизиты';
   input.after(hint);
   input.setAttribute('aria-describedby',hint.id+' '+message.id);
  }
  targets.set(key,{input,message});
  const clean=value=>value.includes('\uFFFD')?value:
   (rule.uppercase?value.toUpperCase():value).replace(rule.chars??/[\p{C}]/gu,'');
  input.addEventListener('paste',event=>{
   if(!event.clipboardData)return;
   event.preventDefault();
   const pasted=event.clipboardData.getData('text');
   const start=input.selectionStart??input.value.length,end=input.selectionEnd??start;
   const cleaned=clean(pasted);
   if(input.value.length-end+start+cleaned.length>rule.max){
    setField(key,'Допустимо не более '+rule.max+' символов.');
    return;
   }
   input.setRangeText(cleaned,start,end,'end');
   input.dispatchEvent(new Event('input',{bubbles:true}));
   if(!cleaned.includes('\uFFFD')&&cleaned!==(rule.uppercase?pasted.toUpperCase():pasted))setField(key,'Недопустимые символы удалены. Проверьте значение.');
  });
  input.addEventListener('input',()=>{
   const before=input.value;
   const normalized=rule.uppercase?before.toUpperCase():before;
   const cleaned=clean(before);
   const position=input.selectionStart;
   if(cleaned!==before){
    const preceding=position==null?'':before.slice(0,position);
    const cursor=clean(preceding).length;
    input.value=cleaned;
    if(position!=null)input.setSelectionRange(cursor,cursor);
   }
   setField(key,cleaned.includes('\uFFFD')?organizationErrors({[key]:cleaned},{draft:true})[key]:cleaned!==normalized?'Недопустимые символы удалены. Проверьте значение.':
    attempted?organizationErrors(Object.fromEntries(new FormData(form)))[key]??'':'');
   if(key==='inn'){
    const kpp=targets.get('kpp')?.input;
    if(kpp)kpp.required=input.value.length===10;
   }
  });
  input.addEventListener('blur',()=>{
   if(!attempted&&!input.value.trim())return;
   const values=Object.fromEntries(new FormData(form));
   setField(key,organizationErrors(values)[key]??'');
  });
 }
 const activities=form.querySelector('input[name=activities]');
 const group=activities.closest('fieldset');
 group.classList.add('mx-required-activities');
 group.querySelector('p').textContent='Можно выбрать несколько видов. Выберите хотя бы один.';
 const message=node('small');
 message.id='organization-error-activities';
 message.hidden=true;
 group.append(message);
 for(const choice of group.querySelectorAll('input')){
  choice.setAttribute('aria-describedby',message.id);
  choice.addEventListener('change',()=>{if(attempted)setField('activities',form.querySelector('input[name=activities]:checked')?'':'Выберите хотя бы один вид деятельности.');});
 }
 targets.set('activities',{input:activities,message});
 function setField(key,value){
  const target=targets.get(key);
  if(!target)return;
  target.message.textContent=value;
  target.message.hidden=!value;
  target.input.setAttribute('aria-invalid',String(Boolean(value)));
  if(key==='activities'){group.classList.toggle('mx-activities-invalid',Boolean(value));for(const choice of group.querySelectorAll('input'))choice.setAttribute('aria-invalid',String(Boolean(value)));}
 }
 for(const [key,{input}] of targets)if(input.value.includes('\uFFFD'))
  setField(key,organizationErrors({[key]:input.value},{draft:true})[key]);
 return errors=>{
  attempted=true;
  for(const key of targets.keys())setField(key,errors[key]??'');
  const first=[...targets.keys()].find(key=>errors[key]);
  if(first)targets.get(first).input.focus();
 };
}
function organizationSearch(form,fields,partyType,syncPartyType){
 const search=node('input');
 Object.assign(search,{type:'search',maxLength:150,autocomplete:'off'});
 const results=node('ul');
 results.className='mx-organization-results';
 const message=node('p','Реквизиты можно заполнить самостоятельно в этой же форме.');
 message.setAttribute('role','status');
 const confirmation=node('div');
 const searchRow=styled('div','mx-organization-search',null,node('label','ИНН или наименование для поиска',search),button('Найти',()=>void searchNow()));
 const panel=node('div',null,searchRow,message,results,confirmation);
 let serial=0,timer;
 let mode='manual';
 const controls=[...fields.querySelectorAll('input[name],select[name]')].filter(input=>input.name!=='mx-party-choice');
 const snapshot=()=>({type:partyType.value,values:controls.map(input=>input.type==='checkbox'?input.checked:input.value)});
 const blank=()=>({type:'',values:controls.map(input=>input.type==='checkbox'?false:'')});
 const drafts={manual:snapshot(),search:blank(),word:snapshot()};
 const savedIdentity=Object.fromEntries(['inn','kpp','ogrn'].map(key=>[key,form.elements.namedItem(key).value.trim()]));
 const visible={manual:true,search:false,word:false};
 let showRequisites=false;
 function restore(draft){
  controls.forEach((input,i)=>{if(input.type==='checkbox')input.checked=draft.values[i];else input.value=draft.values[i];});
  partyType.value=draft.type;
  syncPartyType();
  for(const input of controls){input.removeAttribute('aria-invalid');}
  syncSecondaryFlag(fields);
  for(const error of fields.querySelectorAll('small[id^="organization-error-"]')){error.hidden=true;error.textContent='';}
  for(const input of controls)if(input.value.includes('\uFFFD'))input.dispatchEvent(new Event('input',{bubbles:true}));
  fields.querySelector('.mx-required-activities')?.classList.remove('mx-activities-invalid');
 }
 const clear=button('Очистить поля',()=>{
  if(!window.confirm('Очистить поля текущей формы? Сохранённые реквизиты останутся без изменений.'))return;
  manualNotice.replaceChildren();
  restore(blank());drafts[mode]=snapshot();
  if(mode==='search'){++serial;clearTimeout(timer);search.value='';results.replaceChildren();confirmation.replaceChildren();message.textContent='Введите ИНН или наименование.';visible.search=false;fields.hidden=true;}
  if(mode==='word'){const file=card.querySelector('input[type=file]');file.value='';file.dispatchEvent(new Event('change'));}
 });
 const heading=styled('div','mx-line mx-requisites-heading',null,node('strong','Реквизиты организации'),clear);
 fields.querySelector('.mx-party-type').after(heading);
 syncPartyType();
 const searchMode=button('Поиск организации',()=>setMode('search'));
 const manualMode=button('Ручной ввод',()=>setMode('manual'));
 const cardMode=button('Карточка Word',()=>{if(mode==='manual'&&visible.word)drafts.word=snapshot();setMode('word');});
 const manualNotice=styled('div','mx-org-word-notice');
 heading.after(manualNotice);
 const card=filePreview('Карточка предприятия Word','.doc,.docx','organization-card',({fields:values,warnings},output)=>{
  if(mode!=='word')return;
  const identity=Object.keys(savedIdentity);
  const missing=Object.keys(organizationFields).filter(key=>!values[key]&&!warnings[key]);
  const wordNote=node('p');
  wordNote.setAttribute('role','status');
  const openManual=()=>{
   visible.word=true;
   fields.hidden=false;
   drafts.manual=snapshot();
   visible.manual=true;
   setMode('manual');
  };
  const mismatch=identity.filter(key=>savedIdentity[key]&&(warnings[key]||values[key]&&values[key]!==savedIdentity[key]));
  const draftMismatch=identity.some(key=>values[key]&&form.elements.namedItem(key).value.trim()&&
   values[key]!==form.elements.namedItem(key).value.trim());
  if(draftMismatch&&!mismatch.length){
   if(!window.confirm('Идентификаторы в документе отличаются от введённых. Заменить реквизиты в форме?'))return;
   restore({...blank(),type:partyType.value,values:controls.map(input=>input.type==='checkbox'?input.checked:'')});
  }
  for(const [key,value] of Object.entries(values)){
   const input=form.elements.namedItem(key);
   if(!input||!value)continue;
   const previous=input.value.trim();
   input.value=value;
   input.dispatchEvent(new Event('input',{bubbles:true}));
   if(previous&&previous!==value)warnings[key]='Значение отличается от ранее заполненного. Проверьте его перед сохранением.';
  }
  openManual();
  syncPartyType();
  for(const [key,warning] of Object.entries(warnings)){
   const field=form.elements.namedItem(key);
   const target=fields.querySelector('#organization-error-'+key);
   if(field&&target){target.textContent=warning;target.hidden=false;}
  }
  wordNote.textContent=Object.keys(values).length?
   'Реквизиты подставлены. Проверьте поля и сохраните карточку.':
   'Реквизиты не найдены. Заполните поля вручную.';
  manualNotice.replaceChildren(wordNote);
  if(mismatch.length)manualNotice.append(node('p','Реквизиты из Word отличаются от сохранённых. Проверьте значения перед сохранением. В базе данных ничего не изменено.'),
   table(['Реквизит','Сохранено','Из Word'],mismatch.map(key=>[organizationFields[key].label,savedIdentity[key],values[key]??warnings[key]??'Не распознано'])));
  if(missing.length)manualNotice.append(node('p','Не найдены в документе: '+missing.map(key=>organizationFields[key].label).join(', ')+'. Проверьте и заполните при необходимости.'));
 },{},'Загрузить карточку');
 const modes=styled('div','mx-pills mx-entry-modes',null,searchMode,manualMode,cardMode);
 modes.setAttribute('role','group');
 modes.setAttribute('aria-label','Способ заполнения реквизитов');
 function setMode(next){
  if(next!==mode){drafts[mode]=snapshot();visible[mode]=!fields.hidden;mode=next;restore(drafts[mode]);manualNotice.replaceChildren();}
  panel.hidden=mode!=='search';
  card.hidden=mode!=='word';
  fields.hidden=!visible[mode];
  fields.querySelector('.mx-party-type').hidden=mode!=='manual';
  searchMode.setAttribute('aria-pressed',String(mode==='search'));
  manualMode.setAttribute('aria-pressed',String(mode==='manual'));
  cardMode.setAttribute('aria-pressed',String(mode==='word'));
  if(mode!=='search'){clearTimeout(timer);++serial;confirmation.replaceChildren();}
 }
 setMode('manual');
 const lookup=async(query,kpp)=>{
  const response=await fetch(endpoint('organization-lookup'),{
   method:'POST',headers:mutationHeaders(),body:JSON.stringify({query,...(kpp?{kpp}:{})})
  });
  const result=await response.json();
  if(!response.ok)throw Error('Поиск сейчас недоступен. Заполните реквизиты вручную.');
  return result.items;
 };
 const apply=(item,target=confirmation,warning='')=>{
  const entries=Object.entries(item).filter(([key,value])=>Object.hasOwn(organizationFields,key)&&
   typeof value==='string'&&value&&form.elements.namedItem(key));
  const conflicts=entries.filter(([key,value])=>{
   const previous=form.elements.namedItem(key).value.trim();
   return previous&&previous!==value;
  });
  const write=()=>{
   for(const [key,value] of entries){
    const input=form.elements.namedItem(key);
    input.value=value;
    input.dispatchEvent(new Event('input',{bubbles:true}));
   }
   showRequisites=true;
   visible[mode]=true;
   fields.hidden=false;
   syncPartyType();
   target.replaceChildren();
   results.replaceChildren();
   const note='Реквизиты подставлены. Проверьте их, при необходимости отредактируйте и сохраните карточку.';
   if(target===confirmation)message.textContent=[warning,note].filter(Boolean).join(' ');
   else target.append(node('p',note));
  };
  if(!conflicts.length){write();return;}
  target.append(node('p','Заменить заполненные поля: '+conflicts.map(([key])=>organizationFields[key].label).join(', ')+'?'),
   button('Заменить реквизиты',write),button('Оставить введённые данные',()=>target.replaceChildren()));
 };
 async function searchNow(){
  clearTimeout(timer);
  const token=++serial;
  const query=search.value.trim();
  confirmation.replaceChildren();
  results.replaceChildren();
  if(query.length<3){message.textContent='Введите не менее трёх символов.';return;}
  message.textContent='Ищем организацию…';
  try{
   const items=await lookup(query);
   if(token!==serial||panel.hidden||!form.isConnected)return;
   message.textContent=items.length?'Выберите организацию из списка.':'Организации не найдены. Проверьте запрос или заполните реквизиты вручную.';
   for(const item of items){
    const label=[item.name,'ИНН '+item.inn,item.kpp?'КПП '+item.kpp:'',item.address].filter(Boolean).join(' · ');
    results.append(node('li',null,button(label,async()=>{
     const selection=++serial;
     confirmation.replaceChildren();
     let chosen=item,warning='';
     if(query!==item.inn){
      try{
       const candidates=await lookup(item.inn,item.kpp);
       // Never merge another branch's requisites into the selected organization.
       // A lookup by INN can return multiple KPPs; array order is not identity.
       const match=candidates.find(candidate=>candidate.inn===item.inn&&
        (!item.kpp||candidate.kpp===item.kpp)&&
        (!item.ogrn||candidate.ogrn===item.ogrn));
       if(match)chosen={...item,...match};
       else warning='Уточняющие реквизиты не совпали с выбранной организацией. Проверьте карточку вручную.';
      }catch{warning='Дополнительные реквизиты недоступны. Проверьте карточку вручную.';}
     }
     if(selection===serial&&!panel.hidden&&form.isConnected){
      if(warning)message.textContent=warning;
      apply(chosen,confirmation,warning);
     }
    })));
   }
  }catch(error){if(token===serial)message.textContent=error.message;}
 }
 search.addEventListener('input',()=>{
  clearTimeout(timer);
  ++serial;
  results.replaceChildren();
  confirmation.replaceChildren();
  timer=setTimeout(()=>void searchNow(),300);
 });
 search.addEventListener('keydown',event=>{
  if(event.key==='Enter'){event.preventDefault();void searchNow();}
 });
 return [modes,panel,card];
}
function edit(label,name,value,next,type,extra=[]){
 const form=node('form',null,field(label,name,value,type),...extra);
 const submit=node('button',next==='accounting'?'Сохранить и перейти к учёту':'Сохранить и перейти к расчёту');
 submit.className='mx-primary';
 submit.type='submit';
 form.append(submit);
 const showFields=isWorking()&&name==='name'?organizationFormValidation(form):null;
 if(showFields){
  const fields=styled('div','mx-organization-fields',null,...form.children);
  for(const key of ['inn','kpp','ogrn','okved','okpo','okato','oktmo','phone'])
   fields.querySelector('[name="'+key+'"]').closest('label').classList.add('mx-requisite-short');
  const inn=fields.querySelector('input[name=inn]'),kpp=fields.querySelector('input[name=kpp]');
  const partyType=selectField('',[['','Не выбран'],['LEGAL','Юридическое лицо'],['INDIVIDUAL','Индивидуальный предприниматель']]);
  partyType.setAttribute('aria-label','Тип организации');
  partyType.hidden=true;
  const typeLabel=styled('div','mx-party-type',null,partyType);
  typeLabel.setAttribute('role','group');
  typeLabel.setAttribute('aria-label','Тип организации');
  const radios=[];
  for(const [value,title] of [['LEGAL','Юридическое лицо'],['INDIVIDUAL','Индивидуальный предприниматель']]){
   const radio=node('input');radio.type='radio';radio.name='mx-party-choice';radio.value=value;
   radio.addEventListener('change',()=>{if(radio.checked){partyType.value=value;partyType.dispatchEvent(new Event('change'));}});
   radios.push(radio);typeLabel.append(node('label',null,radio,title));
  }
  fields.prepend(typeLabel);
  const inferType=()=>inn.value.length===10?'LEGAL':inn.value.length===12?'INDIVIDUAL':'';
  function syncPartyType(){
   const ip=partyType.value==='INDIVIDUAL';
   for(const radio of radios)radio.checked=radio.value===partyType.value;
   fields.classList.toggle('mx-ip-fields',ip);
   const title=fields.querySelector('.mx-requisites-heading strong');if(title)title.textContent=ip?'Реквизиты ИП':'Реквизиты организации';
   kpp.closest('label').hidden=ip;
   fields.querySelector('input[name=shortName]').closest('label').hidden=ip;
   const legalForm=fields.querySelector('input[name=legalForm]');
   if(legalForm)legalForm.closest('label').hidden=ip;
   kpp.required=partyType.value==='LEGAL';
   for(const [key,title] of [['name',ip?'Фамилия, имя, отчество (при наличии)':'Наименование организации'],['ogrn',ip?'ОГРНИП':'ОГРН'],['address',ip?'Адрес места жительства':'Юридический адрес']]){
    const label=fields.querySelector('input[name='+key+']').closest('label');
    if(label.firstChild?.nodeType===3)label.firstChild.nodeValue=title;
   }
   inn.placeholder=ip?'12 цифр':partyType.value==='LEGAL'?'10 цифр':'10 или 12 цифр';
  }
  partyType.value=inferType();
  syncPartyType();
  inn.addEventListener('input',()=>{const inferred=inferType();if(inferred)partyType.value=inferred;syncPartyType();});
  kpp.addEventListener('input',syncPartyType);
  partyType.addEventListener('change',()=>{
   const inferred=inferType();
   if(inferred&&inferred!==partyType.value){
    partyType.value=inferred;
    status.textContent='Для изменения типа сначала измените ИНН.';
   }
   syncPartyType();
  });
  form.append(fields);
  fields.addEventListener('change',event=>{if(event.target.name==='activities')syncSecondaryFlag(fields);});
  form.prepend(...organizationSearch(form,fields,partyType,syncPartyType));
  syncSecondaryFlag(fields);
 }
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  submit.disabled=true;
  const selected=kind, id=++loading;
  try{
   const values=new FormData(form);
   const profileDetails=Object.fromEntries([...values].filter(([key])=>![name,'activities','flags','mx-party-choice'].includes(key)));
   if(isWorking()&&name==='name'){profileDetails.activities=values.getAll('activities');profileDetails.flags=values.getAll('flags');}
   if(showFields){
    if(form.querySelector('.mx-organization-fields').hidden){status.textContent='Сначала заполните реквизиты.';return;}
    if(String(profileDetails.inn??'').length===12){profileDetails.kpp='';profileDetails.legalForm='';profileDetails.shortName='';}
    const errors=organizationErrors({...profileDetails,name:values.get(name)});
    if(!profileDetails.activities.length)errors.activities='Выберите хотя бы один вид деятельности.';
    showFields(errors);
    if(Object.keys(errors).length){status.textContent='Исправьте отмеченные поля.';return;}
   }
   const saved=await request(endpoint('state',{},selected),'PUT',{
    name:current.state.name,grossKg:current.state.grossKg,version:current.state.version,
    [name]:values.get(name),...(name==='name'?{profileDetails}:{})
   });
   if(id!==loading)return;
   current=saved;
   if(next==='accounting')journalTab='saved';
   status.textContent='Данные сохранены · '+current.profile.name;
   navigate(next);
  }catch(error){if(id===loading){if(error.fields)showFields?.(error.fields);showError(error);}}
  finally{submit.disabled=false;}
 });
 return form;
}
function table(headers,rows){
 const header=node('thead',null,node('tr',null,...headers.map(title=>node('th',title))));
 for(const heading of header.querySelectorAll('th'))heading.scope='col';
 const body=node('tbody',null,...rows.map(row=>node('tr',null,...row.map(value=>
  value instanceof Node?node('td',null,value):node('td',value)))));
 const wrapper=node('div',null,node('table',null,header,body));
 wrapper.tabIndex=0;
 wrapper.setAttribute('role','region');
 wrapper.setAttribute('aria-label','Таблица: '+headers.join(', '));
 wrapper.className='mx-scroll';
 return wrapper;
}
function readFileAsBase64(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onerror=()=>reject(Error('Не удалось прочитать файл.'));
  reader.onload=()=>resolve(reader.result.split(',')[1]);
  reader.readAsDataURL(file);
 });
}
function actDocuments(){
 const area=node('div');
 const start=withFile=>{
  const selected=kind;
  const form=node('form',null,field('Номер акта','actNumber','Демо-1'));
  const input=node('input');
  input.type='file';
  input.accept='.pdf,.doc,.docx,.xlsx,.png,.jpg,.jpeg';
  input.required=true;
  if(withFile)form.append(node('label','Оригинал учебного акта',input));
  const result=node('div');
  const submit=node('button','Проверить акт');
  submit.type='submit';
  form.append(submit,result);
  area.replaceChildren(form);
  form.addEventListener('submit',async event=>{
   event.preventDefault();
   submit.disabled=true;
   result.replaceChildren();
   try{
    const actNumber=new FormData(form).get('actNumber');
    const file=withFile?input.files[0]:null;
    if(file?.size>2*1024*1024)throw Error('Максимальный размер файла в тестовом кабинете — 2 МБ.');
    const payload={action:'preview',actNumber,...(file?{file:await readFileAsBase64(file),fileName:file.name,mimeType:file.type}:{})};
    const preview=await request(endpoint('act',{},selected),'POST',payload);
    const confirm=button('Подтвердить и сохранить',async()=>{
     confirm.disabled=true;
     try{
      const saved=await request(endpoint('act',{},selected),'POST',{action:'confirm',actNumber,
       original:preview.original,confirmationDigest:preview.confirmationDigest});
      if(selected===kind){await load();status.textContent='Акт сохранён. Версия '+saved.revision.version+'.';}
     }catch(error){showError(error);}
     finally{confirm.disabled=false;}
    });
    const row=preview.act.sites[0].rows[0];
    result.append(node('p',preview.act.executorIdentity+' · '+preview.act.contractNumber),
     node('p',row.inputName+' · '+row.acceptedKg+' кг · '+preview.act.actDate),confirm);
   }catch(error){result.append(node('p',error.message));}
   finally{submit.disabled=false;}
  });
 };
 return node('div',null,node('h3','Акт утилизации'),
  node('p','Учебные реквизиты договора, утилизатора и массы берутся из тестового учёта.'),
  button('Загрузить акт',()=>start(true)),button('Ввести вручную',()=>start(false)),area);
}

const numbers=new Intl.NumberFormat('ru-RU');
const massNumbers=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:9});
const kg=value=>{
 if(typeof value==='string'&&/^\d+(?:\.\d{1,9})?$/.test(value)){
  const [whole,fraction='']=value.split('.');return numbers.format(BigInt(whole))+(fraction.replace(/0+$/,'')?','+fraction.replace(/0+$/,''):'')+' кг';
 }
 return massNumbers.format(Number(value))+' кг';
};
// Presentation only: preserve every significant decimal digit without Number conversion.
const positionsHaveFractionalGross=rows=>rows?.some(row=>String(row.grossKg).includes('.'));
const exactUnitMass=value=>String(value).replace(',','.').replace(/(\.\d*?[1-9])0+$|\.0+$/,'$1').replace('.',',');
const rub=new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',minimumFractionDigits:0});
const paymentRubles=new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',minimumFractionDigits:2});
function exactPaymentRubles(amount){
 return paymentRubles.formatToParts(amount/100n).map(part=>
  part.type==='fraction'?String(amount%100n).padStart(2,'0'):part.value).join('');
}
function paymentKopecks(quantity){
 const [whole,fraction='']=quantity.replace(',','.').split('.');
 return BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
}

function styled(tag,className,label,...children){
 const element=node(tag,label,...children);
 element.className=className;
 return element;
}
function pills(label,items,active,select){
 const nav=styled('nav','mx-pills');
 nav.setAttribute('aria-label',label);
 for(const item of items){
  const control=button(item,()=>{
   if(label==='Подразделы учёта'&&!discardJournalDraft())return;
   select(item);
   render();
   const replacement=[...workspace.querySelectorAll('nav')].find(item=>item.getAttribute('aria-label')===label);
   replacement?.querySelector('[aria-pressed=true]')?.focus();
  });
  control.setAttribute('aria-pressed',String(item===active));
  nav.append(control);
 }
 return nav;
}
function readonly(label,value,placeholder=''){
 const input=node('input');
 Object.assign(input,{value,placeholder,readOnly:true});
 return node('label',label,input);
}
function requisite(label,name,value,{pattern,maxLength=150,required=true}={}){
 const wrapper=field(label,name,value);
 const input=wrapper.querySelector('input');
 Object.assign(input,{maxLength,required});
 if(pattern){input.pattern=pattern;input.inputMode='numeric';}
 return wrapper;
}
function options(title,hint,choices,selected,name){
 const box=styled('fieldset','mx-choice',null,node('legend',title));
 if(hint)box.append(node('p',hint));
 choices.forEach(([value,choice])=>{
  const input=node('input');
  Object.assign(input,{type:'checkbox',value,name,checked:selected.includes(value),disabled:!isWorking()});
  box.append(node('label',null,input,choice));
 });
 return box;
}
function syncSecondaryFlag(scope){
 const secondary=scope.querySelector('input[name=flags][value=secondary]');
 if(!secondary)return;
 const production=Boolean(scope.querySelector('input[name=activities][value=production]:checked,input[name=activities][value=packaging]:checked'));
 secondary.disabled=!production;
 if(!production)secondary.checked=false;
 secondary.closest('label').title=production?'':'Доступно при производстве товаров или упаковки';
}
function removeOrganizationControl(profile){
 const control=button('Удалить из списка',async()=>{
  const scope=current,scenario=kind;
  if(!await registryConfirm('remove-organization','Удалить сохранённую карточку «'+profile.name+'» из списка? '
    +'Если в кабинете есть связанные записи или история, удаление будет запрещено. Учётная запись MIRLEX не удаляется.'))return;
  control.disabled=true;
  const token=++loading;
  try{
   await request(endpoint('state',{},scenario),'DELETE',{version:scope.state.version},profile.id);
   if(token!==loading||kind!==scenario)return;
   await load();
   if(kind===scenario){navigate('organization');status.textContent='Организация удалена из списка. Связанные данные не удалялись.';}
  }catch(error){if(token===loading)showError(error);}
  finally{control.disabled=false;}
 });
 control.className='mx-org-remove';
 control.setAttribute('aria-label','Удалить организацию из списка');
 return control;
}
function organization({profile}){
 const roles=[['production','Производство товаров'],['packaging','Производство упаковки'],['eaeu','Импорт из ЕАЭС'],['nonEaeu','Импорт не из ЕАЭС']];
 const extra=isWorking()?[['shortName','Сокращённое наименование'],['legalForm','Организационно-правовая форма'],['registrationDocument','Документ о внесении записи в ЕГРЮЛ / ЕГРИП'],
  ['okved','ОКВЭД'],['okpo','ОКПО'],['okato','ОКАТО'],['oktmo','ОКТМО'],['phone','Телефон'],['email','Электронная почта'],['preparerPosition','Должность ответственного за отчётность'],['signerName','Подписант отчётности'],['signerAuthority','Основание полномочий подписанта']]
  .map(([key,title])=>requisite(title,key,profile[key]??'',{required:false})):[];

 return [
  isWorking()&&current.state.visited&&profile.name?styled('div','mx-line mx-org-title',null,node('h2','Организация'),removeOrganizationControl(profile)):node('h2','Организация'),node('p','Заполните реквизиты и укажите виды деятельности организации. MIRLEX определит применимые разделы учёта и использует сохранённые сведения при подготовке отчётности.'),
  edit('Наименование организации или ИП','name',profile.name,'accounting','text',[
   requisite('ИНН','inn',profile.inn??'',{pattern:'[0-9]{10}|[0-9]{12}',maxLength:12}),
   requisite('КПП','kpp',profile.kpp??'',{pattern:'[0-9]{9}',maxLength:9,required:false}),
   requisite('ОГРН / ОГРНИП','ogrn',profile.ogrn??'',{pattern:'[0-9]{13}|[0-9]{15}',maxLength:15}),
   requisite('Юридический адрес','address',profile.address??'',{maxLength:250}),
   requisite('Ответственный за отчётность','preparerName',profile.preparerName??''),
   ...extra,
   options('Чем занимается ваша организация?',isWorking()?'Можно выбрать несколько видов.':'Учебный сценарий.',roles,
    profile.activities??[{producer:'production',importer:'eaeu',experiment:'nonEaeu'}[kind]],'activities'),
   options('Дополнительно','',[
    ['export','Вывозите товары или упаковку из России'],['secondary','Используете вторичное сырьё в производстве'],
    ['recycling','Утилизируете отходы самостоятельно или через утилизатора']
   ],profile.flags??[],'flags')
  ])
 ];
}
function progress(currentKg,required){
 const bar=node('progress');
 bar.max=Math.max(1,required);
 bar.value=required?Math.min(currentKg,required):1;
 bar.setAttribute('aria-label','Выполнение норматива утилизации');
 return bar;
}
function syncYearControl(){
 period.replaceChildren(...(isWorking()?[2026,2027]:[current.year]).map(year=>{
  const option=node('option',year+' год');option.value=String(year);return option;
 }));
 period.value=String(current.year);
 period.disabled=!isWorking();
}
period.addEventListener('change',async()=>{
 const previous=current.year;
 if(!discardJournalDraft()){period.value=String(previous);return;}
 workingYear=Number(period.value);
 period.disabled=true;
 try{
  await load();
  sessionStorage.setItem('mirlex-report-year',String(workingYear));
 }catch(error){
  workingYear=previous;
  period.value=String(previous);
  showError(error instanceof TypeError?Error('Нет связи с сервером. Отчётный год не изменён.'):error);
 }finally{period.disabled=!isWorking();}
});
const supplyPackaging=op=>op.type==='packaging'||Boolean(op.packagingGroup||op.packagingMaterial||op.packagingMark||op.code.includes('/'));
const isPlannedSupply=op=>!op.archived&&['production','packaging','eaeu','nonEaeu'].includes(op.type)&&
 Boolean(current.calculation.asOf&&op.date>current.calculation.asOf);
function plannedSupplyNotice(){
 const rows=current.state.operations.filter(isPlannedSupply);
 if(!rows.length)return [];
 const sum=items=>sumKg(items.map(op=>op.quantity));
 return [node('p','Запланировано: товары '+kg(sum(rows.filter(op=>!supplyPackaging(op))))+
  ', упаковка '+kg(sum(rows.filter(supplyPackaging)))+'.'),
  node('small','Даты позже '+current.calculation.asOf.split('-').reverse().join('.')+
   ' не входят в текущий расчёт и годовую массу.'),
  button('Открыть запланированные операции',()=>openJournalSources(rows.map(op=>op.id)))];
}
const overviewExpanded=new Set();
function overview({record,calculation,year,totals,massByKind,records=[]},amount,remaining){
 const required=Number(calculation.requiredKg),recycled=Number(calculation.recycledKg);
 const incomplete=isWorking()&&(!Number(record.grossKg)||calculation.feeKopecks==null);
 const percent=incomplete?null:required?Math.min(100,Math.round(recycled/required*100)):100;
 const stat=(label,value)=>styled('article','mx-card',null,node('p',label),node('strong',value));

 const line=(label,value)=>styled('div','mx-line mx-row',null,node('span',label),node('strong',value));
 const operations=isWorking()?current.state.operations:[];
 const byId=new Map(operations.map(op=>[op.id,op]));
 const available=new Set(isWorking()?[...current.profile.activities,...current.profile.flags,...operations.map(op=>op.type)]:[]);
 const reviewIds=[...new Set((calculation.issues??[]).map(issue=>issue.operationId)
  .filter(id=>byId.has(id)&&!byId.get(id).archived))];
 const goods=records.filter(row=>Number(row.group)>=1&&Number(row.group)<=16);
 const packs=records.filter(row=>Number(row.group)>=17&&Number(row.group)<=52);
 const hasGoods=['production','eaeu','nonEaeu'].some(key=>available.has(key))||goods.length>0;
 const hasPack=['packaging','eaeu','nonEaeu'].some(key=>available.has(key))||packs.length>0;
 const detail=(label,rows,pack=false)=>{
  const mass=sumKg(rows.map(row=>String(row.grossKg)));
  const summary=node('summary',null,node('p',label),node('strong',kg(mass)));
  const content=node('div');
  for(const row of rows){
   const code=row.materialCode!=null?'Справочная маркировка: '+[row.materialLetter,row.materialCode].filter(Boolean).join(' '):row.tnved?'ТН ВЭД ЕАЭС: '+row.tnved:'ОКПД 2: '+(row.okpd??row.code??'—');
   const marking=pack?[...new Set((row.sourceRefs??[]).map(id=>byId.get(id)?.actualMarkingRaw??byId.get(id)?.actualMarking??'не указана'))]:[];
   const materials=pack?[...new Set((row.sourceRefs??[]).flatMap(id=>{
    const item=byId.get(id)?.packagingMaterial;
    return item?[item.name+' · '+item.reference]:[];
   }))]:[];
   content.append(styled('div','mx-row',null,node('strong',row.name+' — '+kg(row.grossKg)),
    node('p','Группа № '+row.group+' · ПП № 2414'),
    ...(materials.length?[node('p','Материал и справочная маркировка: '+materials.join(', '))]:row.materialName?[node('p','Материал: '+row.materialName)]:[]),
    node('p',code),...(marking.length?[node('p','Фактическая маркировка: '+marking.join(', '))]:[]),
    node('p','Норматив: '+row.normPercent+'%'+(pack?'':' · ПП № 2414')),
    ...(row.sourceRefs?.length?[button('Открыть операции',()=>openJournalSources(row.sourceRefs))]:[])));
  }
  if(!rows.length)content.append(node('p','Нет классифицированных операций.'));
  if(pack)content.append(node('p',Number(year)===2026?
   '2026 год — 75% массы упаковки. Основание: часть 5 статьи 7 Федерального закона № 451-ФЗ.':
   'С 2027 года — 100% массы упаковки. Основание: пункт 4 статьи 24.2 Федерального закона № 89-ФЗ.'));
  const card=styled('details','mx-card mx-overview-detail',null,summary,content);
  const key=current.profile.id+':'+label;
  card.open=overviewExpanded.has(key);
  card.addEventListener('toggle',()=>{
   if(!card.isConnected)return;
   if(card.open)overviewExpanded.add(key);
   else overviewExpanded.delete(key);
  });
  return card;
 };
 const balance=calculation.paymentBalance;
 const paid=balance?.status==='RECONCILED'?balance.forms.reduce((sum,item)=>sum+Number(item.paidKopecks),0):null;
 return [
  styled('div','mx-line',null,node('h2','Обзор')),node('p','Контролируйте текущие обязательства по РОП, их исполнение и ближайшие сроки. Показатели автоматически обновляются на основании данных учёта.'),
  styled('div','mx-grid mx-overview-grid',null,...(isWorking()?[
   ...(hasGoods?[detail('Товары под РОП',goods)]:[]),
   ...(hasPack?[detail('Упаковка под РОП',packs,true)]:[]),
   ...(available.has('export')?[stat('Экспорт',kg(totals.export??0))]:[]),
   stat('Нужно утилизировать',incomplete?'Нет полного расчёта':kg(required)),
   ...(available.has('recycling')?[stat('Утилизировано',kg(totals.recycling??0))]:[]),
   ...(reviewIds.length?[styled('article','mx-card',null,node('p','Операции, требующие уточнения'),
    node('strong',String(reviewIds.length)),button('Открыть операции с замечаниями',()=>openJournalSources(reviewIds)))]:[])
  ]:[stat('Учтено товаров',kg(record.grossKg)),stat('Вывезено из России',kg(record.exportKg)),
   stat('Нужно утилизировать',kg(required)),stat('Утилизировано',kg(recycled))])),
  styled('article','mx-card',null,node('p','Выполнение норматива утилизации'),
   styled('div','mx-line',null,node('strong',percent==null?'Нет полного расчёта':percent+'%'),node('p',percent==null?'Проверьте учёт и замечания к расчёту.':kg(recycled)+' из '+kg(required))),
   ...(percent==null?[]:[progress(recycled,required)]),
   ...(isWorking()&&massByKind?[
    ...(available.has('production')?[line('Произведено товаров',kg(massByKind.producedGoodsKg))]:[]),
    ...(['eaeu','nonEaeu'].some(key=>available.has(key))?[line('Импортировано товаров',kg(massByKind.importedGoodsKg))]:[]),
    ...(hasPack?[line('Масса упаковки',kg(massByKind.packagingKg))]:[]),
    ...(available.has('secondary')?[line('Вторичное сырьё по журналу',kg(totals.secondary??0))]:[]),
    ...(available.has('recycling')?[line('Зачтено утилизации',incomplete?'Нет полного расчёта':kg(recycled))]:[])
   ]:[]),
   ...(isWorking()?plannedSupplyNotice():[]),
   line('Осталось утилизировать',incomplete?'Нет полного расчёта':kg(remaining)),
   line(isWorking()?'Начисленный экологический сбор':'Экологический сбор по примеру',amount),
   ...(isWorking()?[
    line('Подтверждённая оплата экосбора',paid===null?'Нет сверки':rub.format(paid/100)),
    line('Остаток к уплате',paid===null?'Нет сверки':rub.format(Number(balance.remainingKopecks)/100))
   ]:[]),
   node('p',isWorking()?'Расчёт по активным операциям журнала.':'Массы и реквизиты учебного учёта.'),styled('div','mx-card-action',null,
    button('Посмотреть расчёт',()=>{calcSection='Утилизация';navigate('calculation');}))),
  styled('div','mx-actions',null,button('Загрузить данные',()=>{accountSection='Документы';navigate('accounting');}),
   button('＋ Добавить данные',()=>{showJournal('manual');})),
  styled('article','mx-card',null,node('h3','Отчётность и сроки'),
   styled('div','mx-line mx-row',null,node('div',null,node('strong','Росприроднадзор'),
    node('p',kind==='experiment'?'Эксперимент № 750 · отдельный порядок':'До 15 апреля '+(year+1)+' г. · общий порядок')),
    button('Открыть',()=>{reportSection='Формы';navigate('reports');})),
   styled('div','mx-line mx-row',null,node('div',null,node('strong','Требования и уведомления'),node('p','Ответы ведомствам и контроль сроков')),
    button('Открыть',()=>{reportSection='Требования';navigate('reports');})))
 ];
}
const operationLabels={production:'Производство товаров',packaging:'Производство упаковки',eaeu:'Поставка из ЕАЭС',
 nonEaeu:'Поставка вне ЕАЭС',export:'Экспорт',secondary:'Вторичное сырьё',recycling:'Утилизация',payment:'Платёж'};
const supplyOperationLabel=type=>({eaeu:'Импорт из ЕАЭС',nonEaeu:'Импорт не из ЕАЭС'}[type]??operationLabels[type]);
let journalTab='saved',documentTab='Загрузка';
const emptyJournalFilters=()=>({query:'',type:'',from:'',to:'',archive:false,order:'desc',page:0});
const journalFilters=emptyJournalFilters();
let journalFilterScope;
function journalMatches(item,f,review,documents){
 const includes=(value,key)=>registrySearchText(value).includes(registrySearchText(key));
 const digits=value=>String(value??'').replace(/[.\s]/g,'');
 const pack=item.type==='packaging'||item.packagingMark||item.packagingParentId||item.packagingGroup;
 if(f.exact&&item.date!==f.exact||f.name&&!includes(item.name,f.name))return false;
 if(f.okpd&&(!['production','packaging'].includes(item.type)||!digits(item.code).startsWith(digits(f.okpd))))return false;
 if(f.tn&&(!['eaeu','nonEaeu'].includes(item.type)||pack||!digits(item.code).startsWith(digits(f.tn))))return false;
 if(f.kind&&(!item.ropStatus||(pack?'pack':'goods')!==f.kind))return false;
 if(f.ropStatus&&(review?.status??item.ropStatus)!==f.ropStatus)return false;
 if((f.group||f.norm)&&!review?.positions.some(p=>(!f.group||String(p.group)===f.group)&&
    (!f.norm||p.norm!=null&&Number(p.norm)===Number(f.norm.replace(',','.')))))return false;
 if((f.min||f.max)&&(item.type==='payment'||f.min&&!(+item.quantity>=+f.min.replace(',','.'))||
    f.max&&!(+item.quantity<=+f.max.replace(',','.'))))return false;
 return !f.doc||[item.reference,item.primaryDocumentType,item.primaryDocumentDate,item.primaryDocumentDate?.split('-').reverse().join('.'),
   ...documents(item)].some(value=>includes(value,f.doc));
}
let journalSourceSelection,reportReleaseSelection;
function showJournal(tab='saved'){
 journalTab=tab;
 journalSourceSelection=null;
 accountSection='Журнал';
 navigate('accounting');
}
function openJournalSources(ids){
 journalTab='saved';
 journalSourceSelection={organizationId:current.profile.id,year:current.year,ids:new Set(ids)};
 accountSection='Журнал';
 navigate('accounting');
 workspace.querySelector('[data-journal-sources]')?.focus();
}
function selectField(name,items,value=''){
 const select=node('select');
 select.name=name;
 for(const [key,title] of items){
  const option=node('option',title);
  option.value=key;
  select.append(option);
 }
 select.value=value;
 return select;
}
const fileUrl=(item,preview=false)=>endpoint('document',{id:item.id,version:item.version,...(preview?{preview:1}:{})});
function actDraftPreview(act,label){
 const preview=link(label,endpoint('act-intake',{id:act.id,version:act.version,format:'html',preview:1}));
 preview.target='_blank';
 preview.rel='noopener';
 return preview;
}
function contractSelector(name,selected){
 const rows=current.contracts.map(({id,version,snapshot})=>[id+':'+version,
  snapshot.number+' · '+snapshot.partyName+' · версия '+version]);
 const value=selected?selected.id+':'+selected.version:'';
 if(value&&!rows.some(([key])=>key===value))rows.push([value,'Привязанная версия '+selected.version]);
 return selectField(name,[['','Договор не выбран'],...rows],value);
}
function parseContract(value){
 if(!value)return null;
 const [id,version]=value.split(':');
 return {id,version:Number(version)};
}
function contractEditor(documents,entry,onSaved,{registryMode=false}={}){
  const snapshot=entry?.snapshot??{};
  const submit=node('button','Сохранить договор');
  submit.type='submit';
  const retained=snapshot.original&&!documents.some(item=>item.id===snapshot.original.id&&(!registryMode||item.version===snapshot.original.version&&snapshot.original.year===current.year));
  const original=selectField('documentId',[
   ['', 'Оригинал не выбран'],...(retained?[['keep','Сохранить привязанный оригинал']]:[]),
   ...documents.map(item=>[item.id,item.name])
  ],retained?'keep':snapshot.original?.id??'');
  const feedback=node('p');feedback.setAttribute('role','status');
  const form=node('form',null,requisite('Номер договора','number',snapshot.number??'',{maxLength:80}),
   (registryMode?documentDate('Дата договора','date',snapshot.date??''):field('Дата договора','date',snapshot.date??'','date')),
   (registryMode?documentDate('Действует с','start',snapshot.start??''):field('Действует с','start',snapshot.start??'','date')),(registryMode?documentDate('Действует по','end',snapshot.end??''):field('Действует по','end',snapshot.end??'','date')),
   field('Контрагент','partyName',snapshot.partyName??''),requisite('ИНН контрагента','partyInn',snapshot.partyInn??'',{maxLength:12,pattern:'[0-9]{10}|[0-9]{12}'}),
   node('label','Оригинал договора',original),submit,feedback);
  const sourceVersions=new Map(documents.map(item=>[item.id,item.version]));
  if(registryMode){
   const file=node('input');file.type='file';file.accept=primaryDocumentFormats;
   const upload=button('Загрузить оригинал договора',async()=>{
    if(!file.files[0]||upload.disabled)return;
    upload.disabled=true;submit.disabled=true;
    try{
     const item=file.files[0],scope=current.profile.id;
     const result=await uploadPrimaryDocument(item,endpoint('document'),scope,{metadata:{title:item.name,kind:'contract',number:form.elements.number.value,date:form.elements.date.value},...(globalThis.crypto?.randomUUID?{uploadToken:globalThis.crypto.randomUUID()}: {})});
     const {documentId,version,fileName}=result.original;
     const option=node('option',fileName);option.value=documentId;original.append(option);original.value=documentId;sourceVersions.set(documentId,Number(version));
     const updated=await request(endpoint('state'));
     if(form.isConnected)current=updated;
     feedback.textContent='Оригинал сохранён в общем реестре и выбран для договора.';
     file.value='';file.dispatchEvent(new Event('change'));
    }catch(error){
     const existing=documents.find(doc=>error.existingIds?.includes(doc.id));
     if(existing){original.value=existing.id;feedback.textContent='Обнаружен существующий оригинал. Проверьте выбранный документ перед сохранением договора.';}
     else feedback.textContent=error.message;
    }finally{upload.disabled=false;submit.disabled=false;}
   });
   form.insertBefore(documentFilePicker('Новый оригинал договора',file),submit);
   form.insertBefore(upload,submit);
   form.insertBefore(button('Отмена',()=>form.remove()),submit);
  }
  form.addEventListener('submit',async event=>{
   event.preventDefault();
   if(submit.disabled)return;
   submit.disabled=true;
   feedback.textContent='';
   try{
    const data=Object.fromEntries(new FormData(form));
    if(data.documentId==='keep')delete data.documentId;
    else if(registryMode&&data.documentId)data.documentVersion=sourceVersions.get(data.documentId)??1;
    const saved=await request(endpoint('contract',{}),'PUT',{...data,id:entry?.id,version:entry?.version??0});
    await onSaved(saved);
   }catch(error){feedback.textContent=error.message;}
   finally{submit.disabled=false;}
  });
  return form;
}
function contractDocuments(){
 const contracts=current.contractRegistry??current.contracts,active=contracts.filter(row=>!row.snapshot.archived),archived=contracts.filter(row=>row.snapshot.archived);
 const documents=registryDocuments().filter(row=>!row.archived).map(row=>({...row,name:row.title}));
 const editor=node('div'),opened=new Set();
 const originalLink=original=>{
  if(!original)return '—';
  const file=current.documents.find(item=>item.id===original.id&&item.version===original.version&&original.year===current.year);
  if(file)return link(file.name,fileUrl(file));
  return original.year?link('Скачать оригинал',endpoint('document',{id:original.id,version:original.version,year:original.year})):
   'Оригинал привязан в другом периоде';
 };
 const formFor=entry=>contractEditor(documents,entry,async()=>{
  if(isWorking()){await load();status.textContent='Версия договора сохранена.';}
 },{registryMode:true});
 const list=node('div'),archiveList=node('div');
 const query=node('input');query.type='search';query.placeholder='Поиск по номеру договора, контрагенту или ИНН';
 query.setAttribute('aria-label',query.placeholder);
 const draftYears=new Map();
 for(const entry of current.state.operations){
  if(!entry.contract||entry.archived)continue;
  const ids=draftYears.get(entry.contract.id)??[];
  ids.push(entry.id);draftYears.set(entry.contract.id,ids);
 }
 async function archiveContract(entry,restore=false){
  if(!await registryConfirm(restore?'restore':'archive',(restore?'Восстановить':'Переместить в архив')+' договор '+entry.snapshot.number+'? История и оригиналы сохраняются.'))return;
  try{await request(endpoint('contract'),'PUT',{id:entry.id,version:entry.version,action:restore?'restore':'archive'});await load();status.textContent=restore?'Договор восстановлен.':'Договор перемещён в архив.';}
  catch(error){showError(error);}
 }
 function chooseOperation(entry,unlink=false){
  const candidates=current.state.operations.filter(op=>!op.archived&&(!unlink||op.contract?.id===entry.id));
  const select=selectField('contractOperation',[['','Выберите операцию'],...candidates.map(op=>[op.id,op.date+' · '+op.reference+' · '+op.name])]);
  const open=button(unlink?'Открыть операцию для снятия договора':'Открыть операцию для привязки договора',()=>{
   const op=candidates.find(row=>row.id===select.value);if(!op)return;
   editor.replaceChildren(operationEditor({...op,contract:unlink?undefined:{id:entry.id,version:entry.version}},[op.type],()=>editor.replaceChildren()));
  });
  open.disabled=true;select.addEventListener('change',()=>{open.disabled=!select.value;});
  editor.replaceChildren(node('label','Операция по договору',select),open,button('Отмена',()=>editor.replaceChildren()));
 }
 function card(entry){
  const {snapshot,version,id}=entry,original=snapshot.original;
  const details=node('details',null,node('summary',null,node('strong',snapshot.number+' · '+snapshot.partyName),
   node('small','ИНН '+snapshot.partyInn+' · '+snapshot.start+' — '+snapshot.end+' · версия '+version)),
   node('p','Дата договора: '+snapshot.date),node('p',original?'Оригинал и реквизиты прошли техническую проверку. Юридическое подтверждение не выполнено.':'Требуется оригинал.'),
   ...(original?[node('p',null,originalLink(original))]:[]));
  details.open=opened.has(id);details.addEventListener('toggle',()=>{if(details.open)opened.add(id);else opened.delete(id);});
  details.append(styled('div','mx-pills',null,
   ...(draftYears.has(id)?[button('Открыть операции по договору ('+draftYears.get(id).length+')',()=>openJournalSources(draftYears.get(id)))]:[]),
   ...(!snapshot.archived&&current.state.operations.some(op=>!op.archived)?[button('Связать договор с операцией',()=>chooseOperation(entry))]:[]),
   ...(!snapshot.archived&&draftYears.has(id)?[button('Снять привязку договора',()=>chooseOperation(entry,true))]:[]),
   button('Версии договора',async()=>{
    try{
     const {history}=await request(endpoint('contract',{id}));
     editor.replaceChildren(node('h4','История договора'),table(['Версия','Договор','Контрагент','ИНН','Действует с','Действует по','Статус','Оригинал'],
      history.map(row=>[String(row.version),row.snapshot.number,row.snapshot.partyName,row.snapshot.partyInn,row.snapshot.start,row.snapshot.end,
       row.snapshot.archived?'Архив':row.snapshot.original?'Техническая проверка':'Без оригинала',originalLink(row.snapshot.original)])),button('Закрыть историю',()=>editor.replaceChildren()));
    }catch(error){showError(error);}
   })));
  const controls=snapshot.archived?[documentRegistryIcon('Восстановить договор','restore',()=>archiveContract(entry,true))]:[
   documentRegistryIcon('Изменить договор','pencil',()=>editor.replaceChildren(formFor(entry))),documentRegistryIcon('Архивировать договор','trash',()=>archiveContract(entry))];
  if(snapshot.archived)return compactRegistryCard('mx-doc-contract-card',null,details,controls);
  return styled('article','mx-card mx-doc-contract-card',null,details,styled('div','mx-doc-card-actions',null,...controls));
 }
 function draw(){
  const needle=query.value.trim().toLocaleLowerCase('ru');
  const matches=active.filter(({snapshot})=>[snapshot.number,snapshot.partyName,snapshot.partyInn].some(value=>
   String(value??'').toLocaleLowerCase('ru').includes(needle)));
  list.replaceChildren(...(matches.length?matches.map(card):[node('p',active.length?'Договоры по заданным условиям не найдены.':'Нет добавленных договоров.')]));
  archiveList.replaceChildren(...archived.map(card));
 }
 query.addEventListener('input',draw);draw();
 const add=button('Добавить договор',()=>editor.replaceChildren(formFor()));add.className='mx-doc-add-contract';add.setAttribute('aria-label','Добавить договор');
 return styled('section','mx-card mx-document-contracts',null,node('h4','Договоры'),
  node('p','Ведите сведения о заключённых договорах и используйте их при заполнении связанных операций.'),
  add,...(active.length?[query]:[]),editor,list,...(archived.length?[styled('details','mx-doc-archive mx-nom-archive',null,compactArchiveSummary('Архив договоров ('+archived.length+')'),archiveList)]:[]));
}

function actMassMicros(text){
 const match=/^(\d{1,15})(?:[,.](\d{1,6}))?$/.exec(String(text??'').trim());
 return match?BigInt(match[1])*1000000n+BigInt((match[2]??'').padEnd(6,'0')):0n;
}
function actMassLabel(micros){
 const rounded=(micros+500n)/1000n;
 return (rounded/1000n).toLocaleString('ru-RU')+','+String(rounded%1000n).padStart(3,'0')+' кг';
}
function actSiteEditor(imported=[]){
 const sites=[],list=node('div'),total=node('strong');
 const notify=()=>section.dispatchEvent(new Event('input',{bubbles:true}));
 let sequence=0;
 const siteLabels={registrySiteId:'Номер объекта в реестре',siteAddress:'Адрес объекта',
  siteCadastralNumber:'Кадастровый номер',siteOktmo:'ОКТМО объекта'};
 const rowLabels={inputName:'Наименование отхода или вторсырья',inputCode:'Код ФККО или ОКПД 2 вторсырья',
  hazardClass:'Класс опасности',ropGroup:'Номер группы РОП',acceptedKg:'Масса принятого материала, кг',
  productName:'Наименование продукции',productOkpd2:'ОКПД 2 продукции',standardDocument:'Стандарт продукции',
  productKg:'Масса продукции, кг',secondaryName:'Наименование полученного вторсырья',
  secondaryOkpd2:'ОКПД 2 вторсырья',secondaryUsedKg:'Масса использованного вторсырья, кг'};
 const section=styled('section','mx-card',null,node('h4','Объекты утилизации и отходы'),
  node('p','Внесите сведения по каждому объекту утилизации и каждому виду отходов, указанному в акте.'),
  list,button('Добавить объект утилизации',()=>{addSite();notify();}),node('p',null,'Общая масса отходов по акту · ',total));
 function input(label,value,onEdit,options={}){
  const control=node('input');Object.assign(control,{value:String(value??''),maxLength:250,...options});
  control.addEventListener('input',()=>{onEdit(control.value);sum();});
  return node('label',label,control);
 }
 function sum(){
  let all=0n;
  for(const site of sites){
   const grams=site.rows.reduce((value,row)=>value+(row.data.inputKind==='waste'?actMassMicros(row.data.acceptedKg):0n),0n);
   site.total.textContent=actMassLabel(grams);all+=grams;
  }
  total.textContent=actMassLabel(all);
 }
 function addSite(initial={}){
  const data={...initial};delete data.rows;
  const rows=[],rowsBox=node('div'),subtotal=node('strong');
  const site={data,rows,total:subtotal};
  const box=node('fieldset',null,node('legend','Объект утилизации'),
   ...Object.entries(siteLabels).map(([key,label])=>input(label,data[key],value=>{data[key]=value;},{required:true})),
   rowsBox,button('Добавить отход',()=>{addRow();notify();}),node('p',null,'Масса отходов по объекту · ',subtotal),
   button('Удалить объект',()=>{sites.splice(sites.indexOf(site),1);box.remove();sum();notify();}));
  sites.push(site);list.append(box);
  function addRow(initialRow={}){
   let id;
   do{id='manual-'+ ++sequence;}while(sites.some(site=>site.rows.some(row=>row.data.id===id)));
   const data={id,inputKind:'waste',...initialRow};
   const kind=selectField('',[['waste','Отходы'],['secondary','Вторичное сырьё']],data.inputKind);
   const fields=new Map();
   for(const [key,label] of Object.entries(rowLabels)){
    const mass=key.endsWith('Kg');
    fields.set(key,input(label,data[key],value=>{data[key]=value;},
     mass?{inputMode:'decimal',pattern:'[0-9]{1,15}(?:[.,][0-9]{1,3})?'}:
      key==='ropGroup'||key==='hazardClass'?{inputMode:'numeric'}:{}));
   }
   function sync(){
    data.inputKind=kind.value;
    for(const key of ['hazardClass','secondaryName','secondaryOkpd2','secondaryUsedKg']){
     fields.get(key).hidden=kind.value==='secondary';
     fields.get(key).querySelector('input').disabled=kind.value==='secondary';
    }
    const code=fields.get('inputCode').querySelector('input');
    code.pattern=kind.value==='waste'?'[0-9]{11}':'[0-9]{2}\\.[0-9]{2}\\.[0-9]{2}\\.[0-9]{3}';
    sum();
   }
   const row={data};
   const item=node('fieldset',null,node('legend','Строка акта'),node('label','Входящий материал',kind),
    ...[...fields].filter(([key])=>!key.startsWith('product')&&!key.startsWith('secondary')&&key!=='standardDocument').map(([,control])=>control),
    node('details',null,node('summary','Произведённая продукция'),fields.get('productName'),fields.get('productOkpd2'),fields.get('standardDocument'),fields.get('productKg')),
    node('details',null,node('summary','Полученное вторичное сырьё'),fields.get('secondaryName'),fields.get('secondaryOkpd2'),fields.get('secondaryUsedKg')),
    button('Удалить строку',()=>{rows.splice(rows.indexOf(row),1);item.remove();sum();notify();}));
   rows.push(row);rowsBox.append(item);kind.addEventListener('change',sync);sync();
  }
  for(const row of initial.rows??[{}])addRow(row);
  sum();
 }
 function replace(value){sites.length=0;list.replaceChildren();for(const site of value)addSite(site);sum();}
 replace(imported);
 return {section,replace,read:()=>sites.map(site=>({...site.data,rows:site.rows.map(({data})=>{
  const row={...data,ropGroup:Number(data.ropGroup),hazardClass:data.hazardClass?Number(data.hazardClass):null};
  if(row.inputKind==='secondary')for(const key of ['hazardClass','secondaryName','secondaryOkpd2','secondaryUsedKg'])delete row[key];
  return row;
 })}))};
}
function workingAct(intake,{manual=false}={}){
 if(!current.state.visited)return [node('p','Сначала сохраните сведения об организации.')];
 const {profile,documents}=current;
 const scenario=kind;
 const linkedContract=contractSelector('linkedContract',intake?.contract);
 const own=node('input');
 own.type='checkbox';
 const partyFields=(prefix,title,defaults={})=>node('fieldset',null,node('legend',title),
  ...Object.entries({Identity:'Наименование',Inn:'ИНН',Ogrn:'ОГРН',Okved:'ОКВЭД',Okato:'ОКАТО',
   RegisteredAddress:'Адрес',Representative:'Представитель',Authority:'Основание полномочий',Contact:'Контакты'}).map(([key,label])=>
   requisite(label,prefix+key,defaults[key]??'',{required:key!=='Contact',maxLength:key==='RegisteredAddress'?250:150})));
 const contractNumber=field('Номер договора','contractNumber','');
 const dateField=(label,name)=>manual?documentDate(label,name,''):field(label,name,'','date');
 const contractDate=dateField('Дата договора','contractDate');
 const customer=partyFields('customer','Заказчик',{Identity:profile.name,Inn:profile.inn,Ogrn:profile.ogrn,
  Okved:profile.okved,Okato:profile.okato,RegisteredAddress:profile.address,Representative:profile.preparerName,Contact:profile.phone});
 const roleLabels={producer:'Производитель',importer:'Импортёр',both:'Производитель и импортёр'};
 const defaultRole=profile.roles.length===2?'both':profile.roles[0];
 const customerRole=selectField('customerRole',[[defaultRole,roleLabels[defaultRole]]],defaultRole);
 customer.append(node('label','Роль заказчика',customerRole),
 node('label','Сохранённый договор',linkedContract),contractNumber,contractDate);
 const syncContract=()=>{
  for(const field of [contractNumber,contractDate]){field.hidden=Boolean(linkedContract.value);field.querySelector('input').disabled=field.hidden;}
 };
 const contractAutofill={executorIdentity:'',executorInn:''};
 linkedContract.addEventListener('change',()=>{
  syncContract();
  const selected=current.contracts.find(entry=>entry.id+':'+entry.version===linkedContract.value);
  for(const [field,key] of [['executorIdentity','partyName'],['executorInn','partyInn']]){
   const input=form.elements.namedItem(field);
   if(!input.value.trim()||input.value===contractAutofill[field]){
    const value=selected?.snapshot[key]??'';
    input.value=value;
    contractAutofill[field]=value;
   }
  }
 });
 own.addEventListener('change',()=>{customer.hidden=own.checked;customer.disabled=own.checked;});
 const tableFile=node('input');
 Object.assign(tableFile,{type:'file',accept:'.tsv,text/tab-separated-values',required:true});
 const original=selectField('original',[['','Оригинал не выбран'],...documents.map(d=>[d.id+':'+d.version,d.name])]);
 let savedTable=null,previewSequence=0;
 const storedRows=node('p');
 const siteEditor=manual?actSiteEditor(intake?.sites??(intake?.structuredRows?.length?[{rows:intake.structuredRows}]:[])):null;
 if(manual)tableFile.required=false;
 const reviewedTsv=intake&&!manual?node('textarea'):null;
 if(reviewedTsv){reviewedTsv.rows=6;tableFile.required=false;}
 if(intake?.original){
  const value=intake.original.id+':'+intake.original.version;
  if(![...original.options].some(option=>option.value===value)){
   const option=node('option',intake.original.name??'Оригинал из черновика');option.value=value;original.append(option);
  }
  original.value=value;
 }
 const statusBox=node('div');
 statusBox.setAttribute('role','status');
 const submit=node('button','Проверить структуру акта');
 submit.type='submit';
 const form=node('form',null,field('Номер акта','actNumber',''),dateField('Дата акта','actDate'),
  field('Место составления','place',''),dateField('Начало периода','periodStart'),dateField('Окончание периода','periodEnd'),
  partyFields('executor','Исполнитель'),requisite('Номер в реестре утилизаторов','registryNumber','',{required:false}),field('Лицензия или основание отсутствия','licenseDetailsOrNotRequired',''),
  ...(manual?[]:[node('label',null,own,'Утилизация на собственной инфраструктуре')]),customer,
  ...(siteEditor?[siteEditor.section,node('details',null,node('summary','Загрузка строк TSV'),node('label','Строки по шаблону MIRLEX (TSV)',tableFile))]:
   [node('label','Строки по шаблону MIRLEX (TSV)',tableFile)]),storedRows,
  ...(reviewedTsv?[node('label','Проверенные строки TSV с реквизитами площадок',reviewedTsv)]:[]),node('label','Сохранённый оригинал',original),submit,statusBox);
 let methodCard;
 if(manual){
  const companyFields={Identity:profile.name,Inn:profile.inn,Ogrn:profile.ogrn,Okved:profile.okved,
   Okato:profile.okato,RegisteredAddress:profile.address,Representative:profile.preparerName,Contact:profile.phone};
  const fieldFor=key=>form.elements.namedItem('executor'+key);
  let contractor={};
  const modeChoice=(id,title,help)=>{
   const radio=node('input');Object.assign(radio,{type:'radio',name:'actMethod',value:id});
   return {radio,label:styled('label','mx-act-method',null,radio,node('span',null,node('strong',title),node('small',help)))};
  };
  const self=modeChoice('own','С использованием собственной инфраструктуры','Утилизация на собственных объектах.');
  const hired=modeChoice('contract','Путём заключения договора с утилизатором','Утилизация на объектах привлечённого исполнителя.');
  methodCard=styled('fieldset','mx-card mx-utilization-method',null,node('legend','Самостоятельная утилизация'),
   node('p','Выберите способ обеспечения утилизации отходов от использования товаров.'),
   styled('div','mx-grid',null,self.label,hired.label),node('small','Основание · п. 3 ст. 24.2-1 Федерального закона № 89-ФЗ.'));
  form.hidden=true;
  const choose=isOwn=>{
   if(isOwn&&!own.checked)contractor=Object.fromEntries(Object.keys(companyFields).map(key=>[key,fieldFor(key).value]));
   if(own.checked!==isOwn)for(const key of Object.keys(companyFields))
    fieldFor(key).value=(isOwn?companyFields[key]:contractor[key])??'';
   own.checked=isOwn;
   own.dispatchEvent(new Event('change'));
   form.hidden=false;
   ++previewSequence;
   statusBox.replaceChildren();
  };
  self.radio.addEventListener('change',()=>choose(true));
  hired.radio.addEventListener('change',()=>choose(false));
  own.addEventListener('change',()=>{self.radio.checked=own.checked;hired.radio.checked=!own.checked;form.hidden=false;});
  form.append(button('Очистить форму',()=>{
   if(!window.confirm('Очистить заполненную форму акта?'))return;
   form.reset();tableFile.required=false;siteEditor.replace([]);savedTable=null;storedRows.textContent='';contractor={};
   if(reviewedTsv)reviewedTsv.value='';
   syncContract();form.hidden=true;own.checked=false;self.radio.checked=hired.radio.checked=false;
   ++previewSequence;statusBox.replaceChildren();self.radio.focus();
  }));
 }
 if(intake)for(const [key,value] of Object.entries(intake.fields??{})){
  const input=form.elements.namedItem(key);
  if(input&&value)input.value=value;
 }
 if(manual&&typeof intake?.fields?.ownInfrastructure==='boolean'){
  own.checked=intake.fields.ownInfrastructure;
  own.dispatchEvent(new Event('change'));
  syncContract();
 }
 form.addEventListener('input',()=>{++previewSequence;statusBox.replaceChildren();});
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  const file=tableFile.files[0];
  if((!siteEditor&&!file&&savedTable===null&&!reviewedTsv?.value.trim())||file?.size>1024*1024){statusBox.textContent='Выберите TSV размером до 1 МБ.';return;}
  submit.disabled=true;
  const token=++previewSequence;
  statusBox.replaceChildren();
  const organizationId=current?.profile?.id,url=endpoint('act',{},scenario);
  try{
   const act=Object.fromEntries(new FormData(form));
   delete act.original;
   const contract=own.checked?null:parseContract(act.linkedContract);
   delete act.linkedContract;
   act.ownInfrastructure=own.checked;
   const [documentId,version]=original.value.split(':');
   if(siteEditor&&!file)act.sites=siteEditor.read();
   const payload={act,contract,
    ...(file?{tableText:new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}:
     siteEditor?{}:{tableText:reviewedTsv?.value.trim()||savedTable}),
    ...(documentId?{original:{documentId,version:Number(version)}}:{})};
   const response=await fetch(url,{method:'POST',headers:mutationHeaders(organizationId),
    body:JSON.stringify({action:'preview',...payload})});
   const result=await response.json();
   if(token!==previewSequence||!form.isConnected)return;
   if(!response.ok){
    statusBox.replaceChildren(node('p','Акт не прошёл проверку.'),...(result.issues??[]).map(issue=>node('p',issue.path+' · '+issue.message)));
    if(!result.issues)statusBox.append(node('p',stateErrors[result.reason]??result.reason));
    return;
   }
   const save=button('Сохранить технический черновик',async()=>{
    save.disabled=true;
    try{
     const saved=await request(url,'POST',{...payload,action:'save-intake',confirmationDigest:result.confirmationDigest},organizationId);
     if(token!==previewSequence||!form.isConnected)return;
     statusBox.replaceChildren(node('p','Сохранена версия '+saved.version+'. Масса к зачёту не принята.'),
      actRevisionLinks(saved.id,saved.version));
    }catch(error){statusBox.append(node('p',error.message));}
    finally{save.disabled=false;}
   });
   statusBox.replaceChildren(node('p','Структура проверена. Зачёт и подтверждение требуют проверки договора, реестра и источников массы.'),
    table(['Площадка','Наименование','Принято, кг','Продукция','Выпущено, кг'],result.act.sites.flatMap(site=>
     site.rows.map(row=>[site.siteAddress,row.inputName,row.acceptedKg,row.productName,row.productKg]))),
    node('p',result.registry?.status==='STAGING_EVIDENCE_MATCH'?
     (result.registry.kind==='synthetic'?'Сопоставление пройдено на синтетических сведениях.':'Сведения реестра сопоставлены.'):
     'Реестровые сведения не подтверждены.'),save);
  }catch(error){if(token===previewSequence)statusBox.textContent=error instanceof TypeError?'Не удалось прочитать TSV в UTF-8 или получить ответ сервера.':error.message;}
  finally{submit.disabled=false;}
 });
 const templateUrl=endpoint('act-template',{},scenario),draftsUrl=endpoint('act-intake',{},scenario);
 function actRevisionLinks(id,version){
  const href=(format,preview=false)=>endpoint('act-intake',{id,version,format,...(preview?{preview:1}:{})},scenario);
  const preview=link('Предпросмотр акта',href('html',true));
  preview.target='_blank';preview.rel='noopener';
  return styled('div','mx-pills',null,preview,link('Скачать HTML',href('html')),link('Скачать JSON',href('json')));
 }
 const drafts=node('div');
 const show=button('Версии технических черновиков',()=>openDrafts(0));
 async function openDrafts(offset){
  show.disabled=true;
  try{
   const result=await request(draftsUrl+'&offset='+offset);
   if(!drafts.isConnected)return;
   drafts.replaceChildren(result.drafts.length?table(['Акт','Дата','Версия','Действия'],result.drafts.map(item=>{
    const edit=button('Открыть для правки',async()=>{
     edit.disabled=true;
     try{
      const response=await fetch(templateUrl);
      if(!response.ok)throw Error('Не удалось получить шаблон акта.');
      const header=(await response.text()).trimEnd(),columns=header.split('\t');
      if(!form.isConnected)return;
      const {act,contract,original:source}=item.snapshot;
      form.reset();
      for(const [key,value] of Object.entries(act)){
       const control=form.elements.namedItem(key);
       if(control&&typeof value==='string')control.value=value;
      }
      if(act.customerRole&&Object.hasOwn(roleLabels,act.customerRole)){
       customerRole.replaceChildren(...[...new Set([defaultRole,act.customerRole].filter(Boolean))].map(role=>{
        const option=node('option',roleLabels[role]);option.value=role;return option;
       }));
       customerRole.value=act.customerRole;
      }
      own.checked=act.ownInfrastructure===true;
      own.dispatchEvent(new Event('change'));
      const selectSaved=(control,id,version,label)=>{
       if(!id){control.value='';return;}
       const value=id+':'+version;
       if(![...control.options].some(option=>option.value===value)){
        const option=node('option',label+' · версия '+version);
        option.value=value;control.append(option);
       }
       control.value=value;
      };
      selectSaved(linkedContract,contract?.id,contract?.version,'Договор из черновика');
      syncContract();
      selectSaved(original,source?.documentId,source?.version,source?.fileName??'Оригинал из черновика');
      savedTable=[header,...act.sites.flatMap(site=>site.rows.map(row=>
       columns.map(key=>row[key]??site[key]??'').join('\t')))].join('\n');
      tableFile.required=false;
      if(siteEditor)siteEditor.replace(act.sites);
      storedRows.textContent='Используются строки из версии '+item.version+'. Для замены загрузите TSV.';
      ++previewSequence;
      statusBox.replaceChildren();
      form.elements.actNumber.focus();
     }catch(error){showError(error);}
     finally{edit.disabled=false;}
    });
    const actions=actRevisionLinks(item.id,item.version);
    actions.append(edit);
    const operations=current.state.operations.filter(op=>
     op.recyclingAct?.id===item.id&&op.recyclingAct.version===item.version);
    if(operations.length)actions.append(button('Открыть связанные операции ('+operations.length+')',
     ()=>openJournalSources(operations.map(op=>op.id))));
    return [item.snapshot.act.actNumber,item.snapshot.act.actDate,String(item.version),actions];
   })):node('p','Технические черновики ещё не сохранены.'));
   if(offset||result.hasMore)drafts.append(styled('div','mx-pills',null,
    ...(offset?[button('Предыдущие версии',()=>openDrafts(Math.max(0,offset-100)))]:[]),
    ...(result.hasMore?[button('Следующие версии',()=>openDrafts(offset+100))]:[])));
  }catch(error){showError(error);}
  finally{show.disabled=false;}
 }
 return [...(methodCard?[methodCard]:[]),form,link('Скачать шаблон строк TSV',templateUrl),show,drafts];
}
function filePreview(label,accept,route,onPreview,params={},actionLabel='Предпросмотр'){
 const input=node('input');
 Object.assign(input,{type:'file',accept});
 const output=node('div'),message=node('p');
 message.setAttribute('role','status');
 let sequence=0;
 const preview=button(actionLabel,async()=>{
  const selected=input.files[0];
  if(!selected)return;
  if(selected.size>2*1024*1024){message.textContent=stateErrors.INPUT_TOO_LARGE;return;}
  const token=++sequence;
  preview.disabled=true;
  output.replaceChildren();
  message.textContent='Читаем файл…';
  try{
   const url=endpoint(route,params),organizationId=current?.profile?.id;
   const payload={name:selected.name,file:await readFileAsBase64(selected)};
   const result=await request(url,'POST',payload,organizationId);
   if(token!==sequence||!input.isConnected)return;
   message.textContent='';
   await onPreview(result,output,{url,payload,organizationId,valid:()=>token===sequence&&input.isConnected});
  }catch(error){
   if(token===sequence){
    const location=[error.sheet??error.part,error.row?'строка '+error.row:null].filter(Boolean).join(' · ');
    message.textContent=error instanceof TypeError?'Нет связи с сервером. Повторите попытку.':
     error.message+(location?' '+location+'.':'');
   }
  }finally{if(token===sequence)preview.disabled=false;}
 });
 preview.disabled=true;
 input.addEventListener('change',()=>{
  ++sequence;
  preview.disabled=!input.files.length;
  output.replaceChildren();
  message.textContent='';
  if((route==='nomenclature-import'||route==='journal-import'&&(!params.scope||params.scope==='supply'))&&input.files.length)preview.click();
 });
 const clear=button('Удалить файл',()=>{input.value='';input.dispatchEvent(new Event('change'));});
 clear.hidden=true;
 input.addEventListener('change',()=>{clear.hidden=!input.files.length;});
 if(route==='journal-import'&&(!params.scope||params.scope==='supply')){
  const picker=node('label','Выбрать файл Excel',input);
  input.setAttribute('aria-label',label);
  const drop=styled('div','mx-document-drop mx-journal-drop',null,
   node('strong','Перетащите файл Excel сюда'),node('small','Формат XLSX'),picker);
  if(!params.scope){
   drop.classList.add('mx-jrn-upload-reference');
   const cloud=journalReferenceIcon('cloud');
   cloud.classList.add('mx-jrn-cloud-icon');
   drop.prepend(cloud);
  }
  drop.addEventListener('dragover',event=>event.preventDefault());
  drop.addEventListener('drop',event=>{
   event.preventDefault();
   const file=event.dataTransfer?.files[0];
   if(!file)return;
   if(!/\.xlsx$/i.test(file.name)){message.textContent='Выберите файл Excel в формате XLSX.';return;}
   const selection=new DataTransfer();
   selection.items.add(file);
   input.files=selection.files;
   input.dispatchEvent(new Event('change'));
  });
  return styled('div','mx-card',null,drop,preview,clear,message,output);
 }
 if(route==='organization-card')return styled('div','mx-card',null,node('label',label,input),styled('div','mx-org-word-actions',null,preview,clear),message,output);
 return styled('div','mx-card',null,node('label',label,input),
  preview,...(['journal-import','nomenclature-import'].includes(route)?[clear]:[]),message,output);
}
const ropStatusLabels={listed:'Подпадает под РОП',not_listed:'Не подпадает под РОП',needs_review:'Требуется уточнение'};
const ropReasons={EXCLUDED_BY_1782:'Позиция исключена из перечня с 01.01.2027 постановлением № 1782.',MATCHED_LIST_POSITION:'Найдена применимая позиция перечня ПП № 2414.',
 PACKAGING_GROUP_MISMATCH:'Маркировка не соответствует указанной группе упаковки.',
 IDENTIFIER_REQUIRED:'Уточните код товара или маркировку упаковки.',
 IDENTITY_REQUIRED:'Уточните наименование и код.',
 IDENTIFIER_NOT_IN_LIST:'В применимом разделе перечня ПП № 2414 код не найден. Уточните сведения: отсутствие совпадения не подтверждает отсутствие обязательств по РОП.',
 AMBIGUOUS_LIST_POSITION:'Код относится к нескольким позициям. Уточните наименование.',
 RESTRICTION_NEEDS_EVIDENCE:'Применимость зависит от наименования или ограничений позиции перечня.',
 EXCLUDED_SUBPOSITION:'Подсубпозиция исключена примечанием перечня.',
 PERIOD_UNSUPPORTED:'Отчётный год пока не поддерживается классификатором.',
 NORM_NOT_AVAILABLE:'Норматив для отчётного года отсутствует.'};
function ropClassificationView(classification){
 if(!classification)return '';
 const {status:kind,reason,positions,year,resolution,source}=classification;
 const title=ropStatusLabels[kind];
 const result=node('div',null,node('strong',title));
 if(ropReasons[reason])result.append(node('p',ropReasons[reason]));
 const details=node('details',null,node('summary','Основание по ПП № 2414'),link(resolution,source));
 for(const item of positions)
  details.append(node('p','Раздел '+item.section+' · группа '+item.group+' — '+item.groupName),
   node('p',item.name+' · '+(item.listCode??item.code)+(item.okpd&&item.okpd!==item.code?' · ОКПД 2 '+item.okpd:'')),
   ...(item.packagingCodeText?[node('p','Буквенное обозначение: '+item.packagingMarkingText+
    ' · Цифровой код: '+item.packagingCodeText)]:[]),
   ...(item.norm==null?[]:[node('p',year+' · '+item.norm+' % · '+item.normBasis)]),
   ...item.notes.map(note=>node('p','Примечание '+note.number+'. '+note.text)));
 result.append(details);
 return result;
}
function journalDisplayDate(value){
 return /^\d{4}-\d{2}-\d{2}$/.test(value)?value.split('-').reverse().join('.'):value;
}
function journalImport(scope){
 const columns={type:'Вид операции',date:'Дата',name:'Наименование',code:'Код',
  quantity:'Количество',reference:'Документ',sourceLine:'Строка первичного документа',packagingMark:'Маркировка упаковки'};
 const panel=filePreview('Книга Excel (.xlsx)','.xlsx','journal-import',(initial,output,{url,payload,organizationId,valid})=>{
  let mapping=Object.create(null),edits=Object.create(null);
  const rowKey=({sheet,row})=>JSON.stringify([sheet,row]);
  function renderPreview({rows,layouts,proof,selectionProof,issue,summary},requestedSelection){
  output.replaceChildren();
  const feedback=node('p');feedback.setAttribute('role','status');
  const controls=node('div');
  const recheck=async (nextMapping,nextEdits,selection)=>{
   controls.inert=true;
   previewContent.inert=true;
   feedback.textContent='Проверяем строки…';
   try{
    const reply=await request(url,'POST',{...payload,mapping:nextMapping,edits:nextEdits},organizationId);
    if(!valid())return;
    mapping=nextMapping;edits=nextEdits;
    renderPreview(reply,selection);
   }catch(error){if(valid())feedback.textContent=error.message;}
   finally{controls.inert=false;previewContent.inert=false;}
  };
  if(layouts?.length){
   const details=node('details');
   details.append(node('summary','Сопоставить столбцы Excel'));
   for(const layout of layouts){
    const select=node('select');
    for(let i=0;i<layout.headers.length;i++){
     const option=node('option','Строка '+(i+1));option.value=String(i);select.append(option);
    }
    select.value=String(layout.header);
    const fields=node('div');
    let selectors={};
    const drawColumns=()=>{
     fields.replaceChildren();
     selectors={};
     for(const [key,label] of Object.entries(columns)){
      const picker=node('select');
      picker.setAttribute('aria-label',label);
      const empty=node('option',['sourceLine','packagingMark'].includes(key)?'Не использовать':'Выберите столбец');empty.value='';picker.append(empty);
      const headings=layout.headers[Number(select.value)]??[];
      for(let index=0;index<layout.width;index++){
       const option=node('option',(index+1)+' · '+(headings[index]||'Без названия'));option.value=String(index);picker.append(option);
      }
      picker.value=Number(select.value)===layout.header&&layout.indexes[key]>=0?String(layout.indexes[key]):'';
      selectors[key]=picker;
      fields.append(node('label',label,picker));
     }
    };
    select.addEventListener('change',drawColumns);drawColumns();
    const apply=button('Проверить сопоставление',()=>{
     const mapped=Object.fromEntries(Object.entries(selectors).filter(([,picker])=>picker.value!=='').map(([key,picker])=>[key,Number(picker.value)]));
     if(Object.keys(columns).some(key=>!['sourceLine','packagingMark'].includes(key)&&!Object.hasOwn(mapped,key))){feedback.textContent='Сопоставьте обязательные столбцы.';return;}
     const remaining=Object.fromEntries(Object.entries(edits).filter(([key])=>JSON.parse(key)[0]!==layout.sheet));
     if(Object.keys(remaining).length!==Object.keys(edits).length&&!window.confirm('Сбросить правки строк этого листа при смене сопоставления?'))return;
     recheck({...mapping,[layout.sheet]:{header:Number(select.value),columns:mapped}},remaining);
    });
    details.append(node('fieldset',null,node('legend',layout.sheet),node('label','Строка заголовков',select),fields,apply));
   }
   controls.append(details);
  }
  output.append(controls,feedback);
  const previewContent=node('div');output.append(previewContent);
  if(summary)previewContent.append(node('p','Прошли проверку: '+summary.valid+'. Отклонено строк: '+summary.invalid+
   '. Листов с ошибкой структуры: '+summary.unreadSheets+'. К импорту: '+(proof?summary.valid:0)+'.'));
  if(issue)previewContent.append(node('p',issue));
  const statusOf=row=>row.classification?.status??'needs_review';
  const categories=[['','Всего позиций'],['listed','Подпадают под РОП'],['not_listed','Не подпадают под РОП'],['needs_review','Требуют уточнения']];
  previewContent.append(styled('div','mx-intake-stats',null,...categories.map(([key,label])=>
   styled('article','mx-card mx-rop-summary-'+(key||'total'),null,node('p',label),node('strong',String(key?rows.filter(row=>statusOf(row)===key).length:rows.length))))));

  const eligible=rows.flatMap((row,index)=>row.operation?[index]:[]);
  const selected=new Set(eligible.filter(index=>!requestedSelection||requestedSelection.has(rowKey(rows[index]))));
  const countLabel=node('span');
  const selectAll=node('input');selectAll.type='checkbox';selectAll.checked=eligible.length>0;
  const checks=new Map();
  const editing=node('div');
  previewContent.append(editing);
  const selectedKeys=()=>new Set([...selected].map(index=>rowKey(rows[index])));
  const remove=items=>{
   if(!items.length||!window.confirm('Удалить из предпросмотра строк: '+items.length+'?'))return;
   const next={...edits};
   for(const item of items)next[rowKey(item)]=null;
   recheck(mapping,next,selectedKeys());
  };
  const removeSelected=button('Удалить выбранные строки',()=>remove([...selected].map(index=>rows[index])));
  let commit;
  const sync=()=>{
   removeSelected.disabled=!selected.size;
   countLabel.textContent='Выбрано: '+selected.size;
   selectAll.checked=eligible.length>0&&selected.size===eligible.length;
   selectAll.indeterminate=selected.size>0&&selected.size<eligible.length;
   for(const [index,check] of checks)check.checked=selected.has(index);
   if(commit){commit.disabled=!selected.size;commit.textContent='Внести в журнал ('+selected.size+')';}
  };
  selectAll.disabled=!eligible.length;
  selectAll.addEventListener('change',()=>{selected.clear();if(selectAll.checked)for(const index of eligible)selected.add(index);sync();});
  previewContent.append(styled('div','mx-line',null,node('label',null,selectAll,'Выбрать все готовые'),countLabel,removeSelected));
  const previewRows=rows.map((entry,index)=>{
   const {sheet,row,input,error,sourceLine,operation,classification}=entry;
   const actions=node('div');
   if(input){
    const edit=button('Изменить строку',()=>{
     const form=node('form',null,node('h4','Строка '+row+' · '+sheet));
     for(const [key,label] of Object.entries(columns)){
      if(key==='date'){form.append(journalDate(label,key,input[key]??''));continue;}
      const field=key==='type'?node('select'):node('input');
      field.name=key;
      if(key==='type')
       for(const [value,name] of Object.entries(operationLabels)){
        const option=node('option',name);option.value=value;field.append(option);
       }
      else field.maxLength=key==='sourceLine'?40:150;
      field.value=(key==='sourceLine'?sourceLine:input[key])??'';
      form.append(node('label',label,field));
     }
     const save=node('button','Проверить строку');save.type='submit';
     form.append(save,button('Отменить правку',()=>{editing.replaceChildren();edit.focus();}));
     form.addEventListener('submit',event=>{
      event.preventDefault();
      recheck(mapping,{...edits,[rowKey(entry)]:Object.fromEntries(new FormData(form))},selectedKeys());
     });
     editing.replaceChildren(form);
     form.querySelector('input,select').focus();
    });
    actions.append(edit,button('Удалить строку',()=>remove([entry])));
   }
   const check=node('input');check.type='checkbox';check.checked=selected.has(index);check.disabled=!operation;
   check.setAttribute('aria-label','Выбрать строку '+row+' листа '+sheet);
   checks.set(index,check);
   check.addEventListener('change',()=>{if(check.checked)selected.add(index);else selected.delete(index);sync();});
   return [check,sheet,String(row),operationLabels[input?.type]??'',input?.date,input?.name,input?.code,
    input?.quantity,input?.reference,sourceLine,input?.packagingMark||operation?.packagingMark,error??'Готово к импорту',ropClassificationView(classification),actions];
  });
  sync();
  if(rows.length){
   const results=node('div'),query=node('input');
   query.type='search';
   const category=selectField('previewStatus',categories);
   previewContent.append(styled('div','mx-grid',null,node('label','Поиск по строкам Excel',query),node('label','Статус проверки РОП',category)));
   const draw=(offset,focus)=>{
    const limit=50,needle=query.value.trim().toLocaleLowerCase('ru');
    const matching=previewRows.filter((_,index)=>{
     const {input,sheet}=rows[index];
     return (!category.value||statusOf(rows[index])===category.value)&&
      (!needle||[input?.name,input?.code,input?.reference,sheet].some(value=>String(value??'').toLocaleLowerCase('ru').includes(needle)));
    });
    const back=button('Предыдущие строки',()=>draw(offset-limit,'back'));
    const next=button('Следующие строки',()=>draw(offset+limit,'next'));
    back.disabled=offset===0;
    next.disabled=offset+limit>=matching.length;
    const range=node('p',matching.length?'Строки предпросмотра '+(offset+1)+'–'+Math.min(offset+limit,matching.length)+' из '+matching.length:'Строки не найдены');
    range.setAttribute('role','status');
    const visible=matching.slice(offset,offset+limit);
    if(scope)results.replaceChildren(table(['Выбор','Лист','Строка','Операция','Дата','Наименование','Код','Количество','Документ','Строка документа','Маркировка упаковки','Результат','Проверка РОП','Действия'],visible));
    else results.replaceChildren(...visible.map(([check,sheet,row,operation,date,name,code,mass,reference,line,marking,outcome,classification,actions])=>
     styled('article','mx-card mx-journal-preview-card',null,
      styled('div','mx-line mx-jrn-preview-heading',null,styled('div','mx-pills',null,check,node('strong',name||'Строка '+row)),actions),
      node('small',[operation,code||'Код не указан',journalDisplayDate(date)].filter(Boolean).join(' · ')),
      node('strong',mass?mass+(operation===operationLabels.payment?' руб.':' кг'):''),
      node('p',outcome),classification,
      ...(marking?[node('small','Маркировка упаковки · '+marking)]:[]),
      node('small',[reference,line&&'Строка документа '+line,'Excel · '+sheet+' · '+row].filter(Boolean).join(' · ')))));
    if(matching.length>limit){
     results.append(styled('div','mx-pills',null,back,range,next));
     if(focus)(focus==='next'&&!next.disabled?next:!back.disabled?back:next).focus();
    }
   };
   for(const control of [query,category])control.addEventListener('input',()=>draw(0));
   draw(0);
   previewContent.append(results);
  }
  if(!proof&&!selectionProof)return;
  const message=node('p');
  message.setAttribute('role','status');
  commit=button('Внести в журнал',async()=>{
   if(!valid())return;
   commit.disabled=true;
   cancel.disabled=true;
   try{
    const {count}=await request(url,'POST',{...payload,mapping,edits,proof:selectionProof??proof,selectedRows:[...selected].sort((a,b)=>a-b)},organizationId);
    if(valid()&&selected.size<rows.length){
     const keptEdits={...edits};
     for(const index of selected)keptEdits[rowKey(rows[index])]=null;
     status.textContent='Импортировано операций: '+count+'.';
     edits=keptEdits;
     selected.clear();
     const refresh=request(endpoint('state')).then(result=>{if(valid())current=result;}).catch(showError);
     await Promise.all([refresh,recheck(mapping,keptEdits,new Set())]);
     if(scope==='supply'&&valid()){
      // Rebuild totals and row handlers with the new journal version, retaining the live workbook.
      const supplyImport=output.closest('.mx-journal-import');
      workspace.replaceChildren(...accounting({...current,supplyImport}));
     }
     return;
    }
    if(valid()){
     // load() replaces the journal DOM, invalidating the old preview token.
     // Preserve the successful commit notice after rendering the refreshed state.
     journalTab='saved';
     const importedScenario=kind;
     const importedYear=workingYear;
     await load();
     if(kind===importedScenario&&workingYear===importedYear){
      output.replaceChildren();
      status.textContent='Импортировано операций: '+count+'.';
     }
    }
   }catch(error){
    if(valid())message.textContent=error.reason==='STATE_CONFLICT'?'Журнал изменился. Откройте предпросмотр заново.':
     error instanceof TypeError?'Нет связи с сервером. Повторите попытку.':error.message;
   }finally{cancel.disabled=false;sync();}
  });
  const cancel=button('Отменить импорт',()=>output.replaceChildren());
  previewContent.append(commit,cancel,message);sync();
  }
  renderPreview(initial);
 },scope?{scope}:{});
 return styled('section','mx-journal-import',null,styled('div','mx-line mx-import-heading',null,node('strong',scope?'Импорт Excel в журнал':'Импорт Excel'),scope?link('Скачать шаблон XLSX',endpoint('journal-import-template')):node('small','Масса в кг')),...(scope?[]:[node('p','Загрузите сведения о товарах и упаковке. MIRLEX автоматически проверит позиции. Перед внесением в журнал вы сможете уточнить и исправить данные.')]),panel,...(scope?[]:[link('Скачать шаблон XLSX',endpoint('journal-import-template'))]),styled('p','mx-import-note','До 500 строк, 2 МБ. Масса — целые кг, платежи — рубли. Используйте значения без формул и при необходимости сопоставьте столбцы. После предпросмотра подтвердите импорт.'));
}
const primaryDocumentFormats='.pdf,.doc,.docx,.xlsx,.png,.jpg,.jpeg';
async function uploadPrimaryDocument(item,url,organizationId,extra={}){
 if(item.size>2*1024*1024)throw Error(stateErrors.INPUT_TOO_LARGE);
 return request(url,'POST',{file:await readFileAsBase64(item),fileName:item.name,mimeType:item.type,...extra},organizationId);
}
function documentKindOptions(){
 return [...journalDocumentTypes,['contract','Договор'],['recycling','Акт утилизации'],['payment','Платёжное поручение'],
  ['export','Документы о вывозе'],['technical','Техническая документация'],['release','Документ о выпуске продукции'],['packing','Упаковочный лист']];
}
function primaryDocumentKey(id,version=1){return id?(Number(version)===1?id:id+':'+version):'';}
function registrySearchText(value){
 return String(value??'').trim().replace(/\s+/gu,' ').toLocaleLowerCase('ru');
}
function documentSearchIndex(originals,registry){
 const key=row=>JSON.stringify([row.id,row.version??1]);
 const fields=new Map(originals.map(row=>[key(row),[row.name]]));
 for(const row of registry){
  const values=fields.get(key(row));
  if(values)values.push(row.title,row.fileName,row.number,row.date,row.date?.split('-').reverse().join('.'));
 }
 return item=>fields.get(JSON.stringify([item.documentId,item.documentVersion??1]))??[];
}
function matchesRegistryQuery(item,query,scope,documents,articles){
 if(!query)return true;
 if(scope==='payment')return [item.reference,item.name,...documents(item)].some(value=>registrySearchText(value).includes(query));
 const values=[item.name,item.code,item.packagingMark,item.reference];
 if(scope==='export')values.push(item.destinationCountry);
 if(scope==='supply'||scope==='export'){
  values.push(...documents(item),item.primaryDocumentDate,item.primaryDocumentDate?.split('-').reverse().join('.'));
 }
 if(scope==='supply')values.push(articles.get(JSON.stringify([item.type,item.code,item.name])));
 return values.some(value=>registrySearchText(value).includes(query));
}
function primaryDocumentChoice(value){const [id,version='1']=String(value??'').split(':');return {id,version:Number(version)};}
function documentKindLabel(kind){return kind?documentKindOptions().find(([value])=>value===kind)?.[1]??kind:'Вид не указан';}
function registryDocuments(){
 return current.documentRegistry??current.documents.map(item=>({...item,fileName:item.name,title:item.name,revision:0,kind:'',number:'',date:'',archived:false}));
}
function registryIcon(control,kind,label=control.textContent){
 control.classList.add('mx-registry-icon');
 control.setAttribute('aria-label',label);control.title=label;
 control.replaceChildren(journalReferenceIcon(kind),styled('span','mx-jrn-visually-hidden',label));
 return control;
}
function documentRegistryIcon(label,kind,action){
 const control=button(label,action);control.className='mx-doc-icon-action';
 return registryIcon(control,kind,label);
}
// The approved nomenclature card is the common registry layout.
function compactRegistryCard(classes,check,details,actions){
 const controls=styled('div','mx-pills mx-nom-card-actions '+(classes.includes('mx-registry-entry')?'mx-registry-actions':''),null,...actions);
 if(!check)check=styled('span','mx-registry-no-choice');
 return styled('article','mx-card mx-compact-registry-card '+classes,null,check,details,controls);
}
function compactRegistrySelection(target,rows,selected,redraw,label,actions,emptyAction){
 const matches=rows.filter(item=>selected.has(item.id));
 const all=node('input');all.type='checkbox';all.disabled=!rows.length;
 all.checked=rows.length>0&&matches.length===rows.length;
 all.indeterminate=matches.length>0&&matches.length<rows.length;
 all.addEventListener('change',()=>{for(const item of rows)if(all.checked)selected.add(item.id);else selected.delete(item.id);redraw();});
 target.classList.add('mx-nom-selection');
 target.replaceChildren(node('label',null,all,label),node('span','Выбрано: '+matches.length),
  ...(matches.length?[...actions(matches),button('Снять выбор',()=>{for(const item of rows)selected.delete(item.id);redraw();})]:rows.length&&emptyAction?[emptyAction]:[]));
}
function compactArchiveSummary(label){return node('summary',null,journalReferenceIcon('archive'),node('span',label));}
// Shared confirmation: preserve each register's own mutation and revision checks.
function registryConfirm(action,message){
 const restoring=action==='restore',permanent=action==='purge'||action==='clear'||action==='hide-archived';
 const removingOrganization=action==='remove-organization';
 const title=removingOrganization?'Удаление организации':restoring?'Восстановление':permanent?'Очистка архива':'Архивирование';
 const label=removingOrganization?'Подтвердить удаление':restoring?'Подтвердить восстановление':permanent?'Подтвердить очистку':'Подтвердить архивирование';
 const dialog=styled('dialog','mx-registry-confirm',null);
 const heading=node('h3',title);heading.id='mx-registry-confirm-title';
 dialog.setAttribute('aria-labelledby',heading.id);
 const description=node('p',message);description.id='mx-registry-confirm-description';
 dialog.setAttribute('aria-describedby',description.id);
 const origin=document.activeElement,scope=current;
 return new Promise(resolve=>{
  let settled=false;
  const finish=accepted=>{
   if(settled)return;settled=true;
   const valid=dialog.isConnected&&current===scope;
   if(dialog.open)dialog.close();
   dialog.remove();
   if(origin?.isConnected)origin.focus({preventScroll:true});
   resolve(accepted&&valid);
  };
  const cancel=button('Отмена',()=>finish(false));
  const confirm=button(label,()=>finish(true));confirm.className='mx-registry-confirm-primary';
  dialog.append(heading,description,styled('div','mx-pills mx-registry-confirm-actions',null,cancel,confirm));
  dialog.addEventListener('cancel',event=>{event.preventDefault();finish(false);});
  dialog.addEventListener('close',()=>finish(false));
  workspace.append(dialog);dialog.showModal();cancel.focus();
 });
}
function documentDate(label,name,value,required=true){
 return styled('div','mx-journal-reference',null,journalDate(label,name,value,required,true));
}
function documentFilePicker(label,input){
 input.hidden=true;input.setAttribute('aria-label',label);
 const selected=node('small','Файл не выбран');selected.setAttribute('role','status');
 const choose=button('Выбрать файл',()=>input.click());choose.setAttribute('aria-label','Выбрать файл: '+label);
 input.addEventListener('change',()=>{selected.textContent=input.files[0]?.name??'Файл не выбран';});
 return node('div',null,node('span',label),node('div',null,choose,selected),input);
}
function documentMetadataFields(values={},bulk=false){
 const kind=selectField('kind',bulk?[['','Не изменять вид'],...documentKindOptions().filter(([key])=>key)]:documentKindOptions(),values.kind??'');
 const date=documentDate('Дата документа','date',values.date??'',false);
 const title=requisite('Название документа','title',values.title??'',{maxLength:255,required:false});
 return [...(bulk?[]:[title]),node('label','Вид документа',kind),requisite('Номер документа','number',values.number??'',{maxLength:80,required:false}),date];
}
function specializedPrimaryUpload(){
 const file=node('input');
 Object.assign(file,{type:'file',multiple:true,accept:primaryDocumentFormats});
 const pending=[],queue=node('ul'),feedback=node('p');
 feedback.setAttribute('role','status');
 const submit=node('button','Сохранить документы');
 submit.type='submit';submit.className='mx-primary';
 function drawQueue(){
  submit.disabled=clear.hidden=!pending.length;
  queue.replaceChildren(...pending.map(item=>node('li',null,
   node('span',item.name+' · '+numbers.format(item.size)+' байт'),
   button('Удалить '+item.name,()=>{pending.splice(pending.indexOf(item),1);drawQueue();}))));
 }
 function addFiles(files){
  pending.push(...files);
  drawQueue();
 }
 const icon=node('span','⇧');icon.className='mx-upload-icon';icon.setAttribute('aria-hidden','true');
 file.setAttribute('aria-label','Первичный документ');
 const picker=styled('label','mx-document-picker',null,'Выбрать файлы',file);
 const drop=styled('div','mx-document-drop mx-journal-drop',null,icon,node('strong','Перетащите документы сюда'),
  node('small','Или выберите один или несколько файлов'),picker);
 drop.addEventListener('dragover',event=>event.preventDefault());
 drop.addEventListener('drop',event=>{event.preventDefault();if(!file.disabled)addFiles(event.dataTransfer.files);});
 file.addEventListener('change',()=>{addFiles(file.files);file.value='';});
 const clear=button('Очистить очередь',()=>{pending.length=0;feedback.textContent='';drawQueue();});
 const form=styled('form','mx-card mx-document-upload',null,node('h4','Загрузка документов'),drop,
  node('small','PDF, DOC, DOCX, XLSX, PNG или JPEG до 2 МБ на файл.'),queue,clear,
  node('p','После загрузки документ будет доступен для привязки к операциям.'),submit,feedback);
 drawQueue();
 formFeedback(form,feedback);
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(!pending.length)return;
  form.inert=true;file.disabled=true;
  const token=loading,url=endpoint('document'),organizationId=current.profile.id,errors=[];
  let saved=0,reused=0;
  try{
   for(const item of [...pending]){
    if(token!==loading||!form.isConnected)break;
    try{
     const result=await uploadPrimaryDocument(item,url,organizationId);
     if(result.reused)reused++;
     saved++;pending.splice(pending.indexOf(item),1);
    }catch(error){errors.push(item.name+' — '+error.message);}
   }
   if(token===loading&&form.isConnected){
    const text='Сохранено документов: '+saved+'.'+(reused?' Уже были загружены: '+reused+'.':'')+(errors.length?' '+errors.join(' · '):'');
    if(saved&&!pending.length){await load();status.textContent=text;}
    else{
     feedback.textContent=text;
     if(saved){
      const updated=await request(endpoint('state'));
      if(token===loading&&form.isConnected)current=updated;
     }
    }
   }
  }catch(error){if(token===loading)showError(error);}
  finally{form.inert=false;file.disabled=false;drawQueue();}
 });
 return [form,...(current.training?[styled('div','mx-pills',null,...[
  ['production.pdf','Накладная PDF'],['contract.pdf','Договор PDF'],['act.tsv','Строки акта TSV']
 ].map(([file,label])=>link(label,endpoint('training-file',{file}))))]:[])];
}
function primaryDocuments(){
 const file=node('input');Object.assign(file,{type:'file',multiple:true,accept:primaryDocumentFormats});
 const pending=[],queue=node('div'),feedback=node('p'),queueControls=node('div');
 feedback.setAttribute('role','status');
 const submit=node('button','Сохранить документы');submit.type='submit';submit.className='mx-primary';
 const bulkKind=selectField('uploadKind',documentKindOptions());
 let busy=false,sequence=0;
 const remove=items=>{for(const item of items){const index=pending.indexOf(item);if(index>=0)pending.splice(index,1);}drawQueue();};
 const clear=button('Очистить очередь',()=>{pending.length=0;feedback.textContent='';drawQueue();});
 function drawQueue(){
  submit.disabled=busy||!pending.length;clear.hidden=!pending.length;
  const all=node('input');all.type='checkbox';all.checked=pending.length>0&&pending.every(row=>row.selected);all.indeterminate=pending.some(row=>row.selected)&&!all.checked;
  all.addEventListener('change',()=>{for(const row of pending)row.selected=all.checked;drawQueue();});
  queueControls.replaceChildren(...(pending.length?[node('label',null,all,'Выбрать все файлы'),
   button('Назначить вид выбранным',()=>{if(!pending.some(row=>row.selected)){feedback.textContent='Отметьте файлы, для которых нужно изменить вид документа.';return;}if(!bulkKind.value){feedback.textContent='Выберите вид документа.';return;}for(const row of pending)if(row.selected)row.metadata.kind=bulkKind.value;drawQueue();}),
   button('Удалить выбранные файлы',()=>remove(pending.filter(row=>row.selected)))]:[]));
  queue.replaceChildren(...pending.map(row=>{
   const item=row.file,check=node('input');check.type='checkbox';check.checked=row.selected;
   check.setAttribute('aria-label','Выбрать файл '+item.name);
   check.addEventListener('change',()=>{row.selected=check.checked;all.checked=pending.every(row=>row.selected);all.indeterminate=pending.some(row=>row.selected)&&!all.checked;});
   const fields=documentMetadataFields(row.metadata);
   const detail=node('details',null,node('summary','Реквизиты документа'),...fields);
   detail.open=row.open??false;detail.addEventListener('toggle',()=>{row.open=detail.open;});
   const kindText=node('small','Вид документа: '+documentKindLabel(row.metadata.kind));
   for(const input of detail.querySelectorAll('input[name],select[name]'))input.addEventListener('input',()=>{row.metadata[input.name]=input.value;kindText.textContent='Вид документа: '+documentKindLabel(row.metadata.kind);});
   const entry=styled('article','mx-card mx-doc-upload-row',null,
    styled('div','mx-doc-upload-head',null,check,node('strong',item.name),documentRegistryIcon('Удалить '+item.name,'trash',()=>remove([row]))),
    node('small',item.name.split('.').at(-1).toUpperCase()+' · '+numbers.format(item.size)+' байт'),kindText,
    node('p',row.error??(item.size>2*1024*1024?stateErrors.INPUT_TOO_LARGE:'Ожидает проверки содержимого при сохранении')),detail);
   if(row.duplicates?.length){
    const choices=registryDocuments().filter(doc=>row.duplicates.includes(doc.id));
    const existing=selectField('',choices.map(doc=>[doc.id,doc.title+(doc.archived?' · архив':'')]),choices.find(doc=>!doc.archived)?.id??choices[0]?.id??'');
    const reason=requisite('Причина сохранения отдельного документа','',row.separateReason??'',{maxLength:250,required:false});
    reason.querySelector('input').addEventListener('input',event=>{row.separateReason=event.target.value;});
    entry.append(node('p','Сверьте с ранее сохранёнными документами. Совпадение имени само по себе не считается дубликатом.'),
     ...(choices.length?[node('label','Существующий документ',existing),button('Использовать существующий документ',()=>{
      const doc=choices.find(doc=>doc.id===existing.value);
      if(!doc)return;
      if(doc.archived){feedback.textContent='Документ находится в архиве. Восстановите его в реестре.';return;}
      remove([row]);feedback.textContent='Уже были загружены: 1. Использован существующий документ.';
     })]:[]),reason,button('Сохранить отдельно',()=>{if(!row.separateReason?.trim()){feedback.textContent='Укажите фактическое различие документов.';return;}row.forceSeparate=true;submit.click();}));
   }
   return entry;
  }));
 }
 function addFiles(files){
  for(const item of files){
   pending.push({file:item,token:globalThis.crypto?.randomUUID?.()??undefined,metadata:{title:item.name,kind:bulkKind.value,number:'',date:''},selected:false,sequence:++sequence});
  }
  drawQueue();
 }
 const icon=journalReferenceIcon('cloud');icon.classList.add('mx-doc-cloud');
 file.setAttribute('aria-label','Первичный документ');
 const picker=styled('label','mx-document-picker',null,'Выбрать файлы',file);
 const drop=styled('div','mx-document-drop mx-journal-drop mx-doc-drop-reference',null,icon,node('strong','Перетащите документы сюда'),
  node('small','Или выберите один или несколько файлов'),picker);
 drop.addEventListener('dragover',event=>event.preventDefault());
 drop.addEventListener('drop',event=>{event.preventDefault();if(!file.disabled)addFiles(event.dataTransfer.files);});
 file.addEventListener('change',()=>{addFiles(file.files);file.value='';});
 const form=styled('form','mx-card mx-document-upload',null,node('h4','Загрузка документов'),drop,
  styled('label','mx-doc-upload-kind',null,'Вид документа',bulkKind),node('small','PDF, DOC, DOCX, XLSX, PNG или JPEG до 2 МБ на файл.'),
  queueControls,queue,clear,node('p','После загрузки документ будет доступен для привязки к операциям.'),submit,feedback);
 drawQueue();
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(busy||!pending.length)return;
  busy=true;form.inert=true;file.disabled=true;
  const token=loading,url=endpoint('document'),organizationId=current.profile.id,errors=[];
  let saved=0,reused=0;
  try{
   for(const row of [...pending]){
    if(token!==loading||!form.isConnected)break;
    if(row.duplicates?.length&&!row.forceSeparate)continue;
    try{
     const result=await uploadPrimaryDocument(row.file,url,organizationId,{metadata:row.metadata,...(row.token?{uploadToken:row.token}:{}),...(row.forceSeparate?{separateReason:row.separateReason}: {})});
     if(result.reused)reused++;
     saved++;pending.splice(pending.indexOf(row),1);
    }catch(error){row.error=error.message;row.duplicates=error.existingIds??row.duplicates;row.forceSeparate=false;errors.push(row.file.name+' — '+error.message);}
   }
   if(token===loading&&form.isConnected){
    const text='Сохранено документов: '+saved+'.'+(reused?' Уже были загружены: '+reused+'.':'')+(errors.length?' '+errors.join(' · '):'');
    if(saved&&!pending.length){await load();status.textContent=text;}
    else{
     feedback.textContent=text;
     if(saved){
      const updated=await request(endpoint('state'));
      if(token===loading&&form.isConnected){current=updated;const count=workspace.querySelector('.mx-doc-count');if(count)count.textContent=' ('+registryDocuments().filter(item=>!item.archived).length+')';}
     }
    }
   }else if(token===loading&&saved){
    // The upload can finish after the user has left the upload form.
    const updated=await request(endpoint('state'));
    if(token===loading&&current?.profile.id===organizationId){
     current={...current,documents:updated.documents,documentRegistry:updated.documentRegistry};
     if(section==='accounting'&&accountSection==='Документы'&&documentTab==='Реестр документов')render();
    }
   }
  }catch(error){if(token===loading)showError(error);}
  finally{busy=false;form.inert=false;file.disabled=false;drawQueue();}
 });
 const list=styled('div','mx-doc-registry-list'),archiveList=node('div'),linking=node('div'),archiveFeedback=styled('p','mx-form-feedback');archiveFeedback.setAttribute('role','status');
 const operationsByDocument=new Map(),byOperationId=new Map(current.state.operations.map(op=>[op.id,op]));
 for(const op of current.state.operations){
  for(const id of new Set([op.documentId,op.securityOriginal?.id,...(op.exportDetails?.transferDocumentRefs??[]).map(ref=>typeof ref==='string'?ref.split(':')[0]:ref?.id)].filter(Boolean))){
   const ids=operationsByDocument.get(id)??[];ids.push(op.id);operationsByDocument.set(id,ids);
  }
 }
 const docs=registryDocuments().filter(item=>!item.archived),archived=registryDocuments().filter(item=>item.archived&&!item.cleared),cleared=registryDocuments().filter(item=>item.archived&&item.cleared);
 const linkable=current.state.operations.filter(op=>!op.archived);
 function chooseOperation(item,unlink=false){
  const candidates=unlink?linkable.filter(op=>op.documentId===item.id):linkable;
  const operation=selectField('linkOperation',[['','Выберите операцию'],...candidates.map(op=>[op.id,op.date+' · '+op.reference+' · '+op.name])]);
  const edit=button(unlink?'Открыть операцию для снятия привязки':'Открыть операцию для привязки',()=>{
   const selected=candidates.find(op=>op.id===operation.value);
   if(!selected)return;
   linking.replaceChildren(operationEditor({...selected,documentId:unlink?'':item.id,documentVersion:unlink?undefined:item.version},[selected.type],()=>linking.replaceChildren()));
   linking.querySelector('form')?.querySelector('select')?.focus();
  });
  edit.disabled=true;operation.addEventListener('change',()=>{edit.disabled=!operation.value;});
  linking.replaceChildren(node('p',(unlink?'Оригинал останется в реестре: ':'Выбранный оригинал: ')+item.title),node('label','Операция для привязки',operation),edit,button('Отмена',()=>linking.replaceChildren()));
  operation.focus();
 }
 const query=node('input');query.type='search';query.placeholder='Поиск по названию и реквизитам';query.setAttribute('aria-label','Поиск по имени файла');
 const scope=selectField('documentScope',[['','Все документы'],['linked','Связаны с журналом'],['unlinked','Без привязки к операциям']]);
 const kind=selectField('documentKind',[['','Все документы'],...documentKindOptions().filter(([key])=>key)]);
 const mime=selectField('documentMime',[['','Все форматы'],...[...new Set(docs.map(item=>item.mime))].sort().map(value=>[value,value])]);
 const selected=new Set(),opened=new Set(),archiveSelected=new Set();
 let registryMode='Карточки';
 const pickAll=node('input');pickAll.type='checkbox';pickAll.setAttribute('aria-label','Выбрать документы по фильтру');
 const actions=styled('div','mx-pills mx-doc-actions'),archiveActions=styled('div','mx-pills mx-doc-actions');
 let visible=[];
 const revisionItems=items=>items.map(({id,revision})=>({id,revision}));
 async function apply(action,items,metadata,feedback){
  if(!items.length)return;
  status.textContent='Обработка документов…';
  try{await request(endpoint('document-registry'),'PUT',{action,items:revisionItems(items),...(metadata?{metadata}:{})});await load();status.textContent='Обработано документов: '+items.length+'.';}catch(error){showError(error);if(feedback)feedback.textContent=error.message;}
 }
 async function confirmChange(action,items){
  const count=items.reduce((sum,item)=>sum+(operationsByDocument.get(item.id)?.length??0),0);
  if(await registryConfirm(action,(action==='clear'?'Убрать из архива без удаления оригиналов и истории':action==='archive'?'Переместить в архив':'Восстановить')+' документов: '+items.length+'. Связанных операций: '+count+'. Оригиналы и история сохраняются.'))void apply(action,items,undefined,archiveFeedback);
 }
 function editMetadata(items){
  const bulk=items.length>1,form=styled('form','mx-doc-edit-form',null,node('h4',bulk?'Редактирование выбранных документов':'Редактирование реквизитов'),...documentMetadataFields(bulk?{}:items[0],bulk));
  const save=node('button','Сохранить реквизиты');save.type='submit';
  form.append(styled('div','mx-pills',null,save,button('Отмена',()=>linking.replaceChildren())));
  const feedback=formFeedback(form);
  form.addEventListener('submit',async event=>{
   event.preventDefault();if(save.disabled)return;
   const metadata=Object.fromEntries([...new FormData(form)].filter(([,value])=>!bulk||value!==''));
   if(!Object.keys(metadata).length)return;
   save.disabled=true;try{await apply('edit',items,metadata,feedback);}finally{save.disabled=false;}
  });
  linking.replaceChildren(form);form.scrollIntoView({block:'nearest'});form.querySelector('input,select')?.focus();
 }
 function replaceOriginal(item){
  const input=node('input');input.type='file';input.accept=primaryDocumentFormats;
  const save=node('button','Сохранить новую версию');save.type='submit';
  const form=node('form',null,node('h4','Замена оригинала'),node('p','Предыдущие версии и исторические привязки сохраняются. Новую версию можно явно выбрать для новой или редактируемой операции.'),documentFilePicker('Новый оригинал',input),save,button('Отмена',()=>linking.replaceChildren()));
  form.addEventListener('submit',async event=>{
   event.preventDefault();if(save.disabled||!input.files[0])return;
   save.disabled=true;
   try{await uploadPrimaryDocument(input.files[0],endpoint('document'),current.profile.id,{documentId:item.id,expectedVersion:item.version,expectedRevision:item.revision,metadata:{}});await load();status.textContent='Новая версия оригинала сохранена.';}
   catch(error){showError(error);}finally{save.disabled=false;}
  });
  linking.replaceChildren(form);
 }
 async function versions(item){
  try{
   const {originals,history}=await request(endpoint('document-registry',{id:item.id}));
   if(!linking.isConnected)return;
   const title=node('h4','История документа');title.tabIndex=-1;
   linking.replaceChildren(title,table(['Версия файла','Имя оригинала','Дата загрузки','Скачать'],originals.map(row=>[String(row.version),row.fileName,String(row.uploadedAt).slice(0,10),link('Скачать версию '+row.version,fileUrl({...row,id:item.id}))])),
    table(['Редакция реквизитов','Дата','Название','Вид','Номер','Дата документа','Состояние'],history.map(row=>[String(row.revision),String(row.changedAt).slice(0,10),row.snapshot.title??'',documentKindLabel(row.snapshot.kind),row.snapshot.number??'',row.snapshot.date??'',row.snapshot.cleared?'Скрыт из архива':row.snapshot.archived?'Архив':'Действует'])),button('Закрыть историю',()=>linking.replaceChildren()));
   title.focus({preventScroll:true});linking.scrollIntoView({block:'nearest'});
  }catch(error){showError(error);}
 }
 function sync(){
  const matches=visible.filter(item=>selected.has(item.id));
  pickAll.checked=visible.length>0&&matches.length===visible.length;pickAll.indeterminate=matches.length>0&&matches.length<visible.length;pickAll.disabled=!visible.length;
  actions.replaceChildren(node('span','Выбрано: '+matches.length),...(matches.length?[button('Редактировать выбранные',()=>editMetadata(matches)),button('Удалить выбранные',()=>confirmChange('archive',matches)),button('Снять выбор',()=>{selected.clear();draw();}),...matches.map(item=>link('Скачать '+item.title,fileUrl(item)))]:[]));
  compactRegistrySelection(archiveActions,archived,archiveSelected,draw,'Выбрать все архивные документы',matches=>{
   const restore=button('Восстановить выбранные',()=>confirmChange('restore',matches));restore.classList.add('mx-nom-restore');
   const remove=button('Убрать выбранные из архива',()=>confirmChange('clear',matches));remove.classList.add('mx-nom-remove');
   return [restore,remove];
  },button('Очистить архив',()=>confirmChange('clear',archived)));
 }
 function card(item){
  const set=item.archived?archiveSelected:selected,check=node('input');check.type='checkbox';check.checked=set.has(item.id);
  check.setAttribute('aria-label','Выбрать '+item.title);check.addEventListener('change',()=>{if(check.checked)set.add(item.id);else set.delete(item.id);sync();});
  const linked=operationsByDocument.get(item.id),sources=(linked??[]).map(id=>byOperationId.get(id)).filter(op=>op?.documentId===item.id);
  const one=key=>{const values=[...new Set(sources.map(op=>op[key]).filter(Boolean))];return values.length===1?values[0]:null;};
  const derivedKind=item.kind||one('primaryDocumentType'),derivedDate=item.date||one('primaryDocumentDate');
  const label=styled('div','mx-doc-card-title',null,journalReferenceIcon('file'),node('strong',item.title));
  const summary=node('summary',null,label,styled('small','mx-document-card-meta',[documentKindLabel(derivedKind),derivedDate?.split('-').reverse().join('.')].filter(Boolean).join(' · ')),
   styled('small',linked?'mx-doc-linked':'mx-doc-unlinked',linked?'Связанных операций: '+linked.length:'Без привязки'));
  const details=node('details',null,summary,node('p','Имя оригинала: '+item.fileName),node('p','Номер: '+(item.number||'Не указан')),
   node('p','Дата: '+(derivedDate||'Не указана')),node('p',item.mime+' · '+numbers.format(item.size??0)+' байт · версия '+item.version),
   node('p','Дата загрузки: '+(item.uploadedAt?String(item.uploadedAt).slice(0,10):'Не указана')),
   node('p','SHA-256 '+item.sha256),link('Скачать оригинал',fileUrl(item)),button('История версий',()=>versions(item)));
  details.open=opened.has(item.id);details.addEventListener('toggle',()=>{if(details.open)opened.add(item.id);else opened.delete(item.id);});
  if(linked)details.append(button('Открыть связанные операции ('+linked.length+')',()=>openJournalSources(linked)));
  if(!item.archived){
   if(linkable.length)details.append(button('Связать с операцией',()=>chooseOperation(item)));
   if(sources.some(op=>!op.archived))details.append(button('Снять привязку',()=>chooseOperation(item,true)));
   details.append(button('Заменить файл',()=>replaceOriginal(item)));
  }
  if(['image/png','image/jpeg'].includes(item.mime)){const image=node('img');Object.assign(image,{src:fileUrl(item,true),alt:item.title,loading:'lazy',width:160});details.append(image);}
  const download=link('Скачать',fileUrl(item));download.title='Скачать оригинал';download.setAttribute('aria-label','Скачать оригинал '+item.title);
  const controls=styled('div','mx-doc-card-actions',null,download,...(item.archived?[documentRegistryIcon('Восстановить документ','restore',()=>confirmChange('restore',[item])),...(!item.cleared?[documentRegistryIcon('Убрать из архива','trash',()=>confirmChange('clear',[item]))]:[])]:[
   documentRegistryIcon('Изменить документ','pencil',()=>editMetadata([item])),documentRegistryIcon('Архивировать документ','trash',()=>confirmChange('archive',[item]))]));
  if(item.archived)return compactRegistryCard('mx-document-register-card mx-doc-registry-reference',check,details,[...controls.children]);
  return styled('article','mx-card mx-document-register-card mx-doc-registry-reference',null,node('label',null,check),details,controls);
 }
 function selectView(){
  const view=selectField('documentView',[['Карточки','Карточки'],['Таблица','Таблица']],registryMode);
  view.setAttribute('aria-label','Вид реестра');
  view.addEventListener('change',()=>{registryMode=view.value;draw();});
  return view;
 }
 function draw(){
  const needle=registrySearchText(query.value);
  visible=docs.filter(item=>[item.title,item.fileName,item.number,item.date,item.date?.split('-').reverse().join('.'),documentKindLabel(item.kind)].some(value=>registrySearchText(value).includes(needle))&&
   (!kind.value||item.kind===kind.value)&&(!mime.value||item.mime===mime.value)&&(!scope.value||(scope.value==='linked')===operationsByDocument.has(item.id)));
  if(visible.length&&registryMode==='Таблица'){
   const rows=visible.map(item=>{
    const rendered=card(item),check=rendered.querySelector('label'),details=rendered.querySelector('details'),controls=rendered.querySelector('.mx-doc-card-actions');
    return [check,details,documentKindLabel(item.kind),item.number??'',item.date??'',String(operationsByDocument.get(item.id)?.length??0),controls];
   });
   list.replaceChildren(table(['','Документ','Вид','Номер','Дата','Связи','Действия'],rows));
  }else list.replaceChildren(...(visible.length?visible.map(card):[node('p','Документы не найдены.')]));
  archiveList.replaceChildren(...(archived.length?archived.map(card):[node('p','Архив пуст.')]));
  sync();
 }
 for(const control of [query,scope,kind,mime])control.addEventListener('input',draw);
 pickAll.addEventListener('change',()=>{for(const item of visible)if(pickAll.checked)selected.add(item.id);else selected.delete(item.id);draw();});
 draw();
 const archive=styled('details','mx-doc-archive mx-accounting-archive mx-nom-archive',null,compactArchiveSummary('Архив удалённых документов ('+archived.length+')'),
  node('small','Восстановить — вернуть документ в реестр. Убрать из архива — перенести в историю скрытых документов без удаления оригинала и версий.'),archiveActions,archiveFeedback,archiveList);
 const retained=styled('details','mx-accounting-archive mx-doc-retained',null,node('summary','История скрытых документов'),
  node('p','Здесь документы, убранные из видимого архива. Они не удалены навсегда: оригиналы, версии и история сохранены. Можно скачать файл, открыть историю версий или восстановить документ в основной реестр.'),
  ...cleared.map(item=>styled('article','mx-card',null,node('p',item.title),node('small','Скрыт из архива'),styled('div','mx-pills',null,link('Скачать оригинал',fileUrl(item)),button('История версий',()=>versions(item)),documentRegistryIcon('Восстановить документ','restore',()=>confirmChange('restore',[item]))))));
 return {'Загрузка':[form,...(current.training?[styled('div','mx-pills',null,...[
  ['production.pdf','Накладная PDF'],['contract.pdf','Договор PDF'],['act.tsv','Строки акта TSV']
 ].map(([file,label])=>link(label,endpoint('training-file',{file}))))]:[])],
  'Реестр документов':[styled('div','mx-grid mx-doc-stats',null,
   styled('div','mx-card',null,node('p','Всего документов'),node('strong',String(docs.length))),
   styled('div','mx-card',null,node('p','Без привязки к операциям'),node('strong',String(docs.filter(item=>!operationsByDocument.has(item.id)).length)))),
   styled('div','mx-doc-toolbar',null,button('＋ Добавить документы',()=>{documentTab='Загрузка';render();}),
    styled('label','mx-doc-search',null,query),styled('label','mx-doc-kind-filter',null,styled('span','mx-jrn-visually-hidden','Вид документа'),kind),
    selectView()),

   styled('details','mx-doc-filters',null,node('summary','Фильтры: связь с журналом и формат файла'),node('label','Связь с журналом',scope),node('label','Формат файла',mime),button('Сбросить фильтры',()=>{query.value=scope.value=kind.value=mime.value='';draw();})),
   styled('div','mx-doc-selection',null,node('label',null,pickAll,'Выбрать все'),actions),linking,list,...(archived.length?[archive]:[]),...(cleared.length?[retained]:[])]};
}

async function saveOperation(data,duplicateNotice,reasonField){
 const token=++loading;
 status.textContent=data.archive?'Архивирование операции…':'Сохранение операции…';
 try{
  const saved=await request(endpoint('operation',{}),'PUT',{...data,version:current.state.version});
  if(token!==loading)return;
  current=saved;
  if(accountSection==='Журнал'&&journalTab==='manual')journalTab='saved';
  if(['Платежи','Экспорт'].includes(accountSection)&&specializedModes.get(accountSection)==='Ручной ввод')specializedModes.delete(accountSection);
  render();
  status.textContent=data.archive?'Операция архивирована.':'Операция сохранена.';
 }catch(error){
  if(token!==loading)return;
  showError(error);
  if(duplicateNotice?.isConnected)duplicateNotice.textContent=error.message;
  if(error.reason==='DUPLICATE_PAYMENT'&&error.existingIds?.length&&duplicateNotice?.isConnected){
   const open=button('Открыть существующий платёж',()=>openJournalSources(error.existingIds));
   duplicateNotice.replaceChildren(open,button('Закрыть предупреждение',()=>duplicateNotice.replaceChildren()));
   open.focus();
  }
  if(error.reason==='DUPLICATE_OPERATION_LINE'&&error.existingIds?.length&&duplicateNotice?.isConnected){
   const open=button('Открыть существующую операцию',()=>openJournalSources(error.existingIds));
   duplicateNotice.replaceChildren(node('p','Сверьте запись с журналом. Для отдельной позиции укажите фактический номер строки первичного документа.'),
    open,button('Указать фактическую отдельную строку',()=>{
     reasonField.hidden=false;
     reasonField.querySelector('input').required=true;
     reasonField.querySelector('input').focus();
    }),button('Закрыть предупреждение',()=>duplicateNotice.replaceChildren()));
   open.focus();
  }
 }
}
function formFeedback(form, target=styled('p','mx-form-feedback')){
 target.setAttribute('role','status');
 if(!target.parentNode)form.append(target);
 const mark=event=>{
  const input=event.target;
  if(!input.matches('input,select,textarea'))return;
  for(let parent=input.parentElement;parent&&parent!==form;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
  input.setAttribute('aria-invalid','true');
  if(input.type==='date')input.closest('.mx-jrn-local-date')?.querySelector('.mx-date-text')?.setAttribute('aria-invalid','true');
  target.textContent='Проверьте выделенные поля: '+(input.validationMessage||'обязательное значение не заполнено.');
 };
 form.addEventListener('invalid',mark,true);
 form.addEventListener('input',event=>{if(event.target.validity?.valid){event.target.removeAttribute('aria-invalid');if(!form.querySelector('[aria-invalid=true]'))target.textContent='';}});
 return target;
}
function catalogSearch(onChoose,readType=()=> 'production',allCodes=false,onClear){
 let chosen,sequence=0;
 const search=node('input');
 search.type='search';
 const output=node('div');
 const form=styled('div','mx-catalog-search',null,node('label',allCodes?'ОКПД 2, ТН ВЭД, маркировка или название по ПП № 2414':'Код или название по ПП № 2414',search),output);
 search.placeholder=allCodes?'Например: 13.92.11.110, 6301, PAP или одеяла':'Например: 13.92.11.110 или одеяла';
 output.setAttribute('role','status');
 const submit=node('button','Найти в справочнике');
 submit.type='button';
 output.before(submit);
 const resetResults=()=>{++sequence;output.replaceChildren();submit.disabled=false;};
 search.addEventListener('input',resetResults);
 search.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();submit.click();}});
 submit.addEventListener('click',async event=>{
  event.preventDefault();
  const term=search.value.trim();
  resetResults();
  if(term.length<2){if(term)output.textContent='Укажите минимум два символа.';return;}
  submit.disabled=true;
  const id=sequence,type=readType();
  try{
   const {items}=await request(endpoint('catalog',{q:term,type}));
   if(id!==sequence||type!==readType()||!form.isConnected)return;
   const choose=item=>{const check=node('input');check.type='checkbox';check.setAttribute('aria-label','Выбрать '+item.code+' · '+item.name);
    check.checked=chosen?.code===item.code&&chosen?.name===item.name&&chosen?.group===item.group;
    check.addEventListener('change',()=>{
     if(!check.checked){chosen=undefined;onClear?.(item);return;}
     for(const other of output.querySelectorAll('input[type=checkbox]'))if(other!==check)other.checked=false;
     chosen=item;onChoose(item);
    });return check;};
   output.replaceChildren(items.length?table([...(onChoose?['']:[]),allCodes?'Код или маркировка':'ОКПД 2','Наименование','Группа','Норматив'],items.map(item=>
    [...(onChoose?[choose(item)]:[]),item.code,item.name,item.group+' · '+item.groupName+(item.candidate?' · требуется сверка позиции':''),item.norm+' %'])):
    node('p','В выбранной области справочника совпадений нет.'));
  }catch(error){if(id===sequence&&form.isConnected)output.textContent=error.message;}
  finally{if(id===sequence)submit.disabled=false;}
 });
 form.resetResults=resetResults;
 form.resetSelection=()=>{chosen=undefined;for(const check of output.querySelectorAll('input[type=checkbox]'))check.checked=false;};
 return form;
}
function nomenclatureClassificationView(classification,type,expanded=false){
 if(!classification)return '';
 const {status:kind,reason,positions,year,resolution,source}=classification;
 const result=styled('div','mx-nom-classification',null,styled('strong','mx-nom-rop-'+kind,ropStatusLabels[kind]));
 if(kind==='listed'&&positions?.length===1){result.dataset.legalSection=String(positions[0].section);result.dataset.legalGroup=String(positions[0].group);}
 const details=expanded?styled('div','mx-nom-legal-details',null,node('h4','Основание')):node('details',null,node('summary','Основание по ПП № 2414'));
 const imported=['eaeu','nonEaeu'].includes(type);
 if(ropReasons[reason])details.append(node('p',ropReasons[reason]));
 else if(kind==='listed')details.append(node('p','Позиция найдена в применимом разделе перечня.'));
 if(kind==='needs_review'&&!expanded)result.append(node('p','Сверьте код, наименование и примечания в перечне. До уточнения позиция не включается в расчёт обязательств.'));
 const pair=(label,value)=>styled('div','mx-nom-legal-field',null,node('small',label),node('p',String(value)));
 for(const item of positions){
  const block=styled('section','mx-nom-legal-position',null,
   pair('Наименование по перечню',item.name),pair('Группа','№ '+item.group+' — '+item.groupName),
   pair('Раздел перечня',item.section));
  if(imported&&item.section!==3&&item.listCode)block.append(pair('ТН ВЭД ЕАЭС по перечню',item.listCode));
  if(item.okpd)block.append(pair('ОКПД 2 по перечню',item.okpd));
  if(item.packagingCodeText)block.append(pair('Буквенное обозначение',item.packagingMarkingText??'Не указано'),pair('Цифровой код',item.packagingCodeText));
  if(item.norm!=null)block.append(pair('Норматив утилизации за '+year+' год',item.norm+' % · '+item.normBasis));
  for(const note of item.notes??[])block.append(pair('Примечание '+note.number,note.text));
  details.append(block);
 }
 details.append(link(resolution,source));
 result.append(details);
 return result;
}
async function classifyNomenclature(type,name,code,expanded=false){
 const packaging=['eaeu','nonEaeu'].includes(type)&&code.includes('/');
 const {classification}=await request(endpoint('rop-classification'),'POST',{type,name,
  code:packaging?'':code,packagingMark:packaging?code:''});
 return nomenclatureClassificationView(classification,type,expanded);
}
function nomenclatureImport(onSaved){
 const fields={name:'Наименование',code:'Код',type:'Тип',article:'Артикул',unitMassKg:'Масса единицы, кг',characteristics:'Характеристики'};
 const preview=filePreview('Книга номенклатуры (.xlsx)','.xlsx','nomenclature-import',(initial,output,{url,payload,valid,organizationId})=>{
  let mapping,edits={},model=[],layout,issue,busy=false;
  const completed=new Set(),removed=new Set(),selection=new Set();
  const controls=node('div'),list=node('div'),message=node('p'),editor=node('div');message.setAttribute('role','status');
  function accept(result,preserve=false){
   layout=result.layout;issue=result.issue;model=result.rows;
   if(!preserve){selection.clear();for(const row of model)if(!row.reason)selection.add(row.row);}
   else for(const row of model)if(row.reason)selection.delete(row.row);
   draw();
  }
  async function recheck(nextMapping,nextEdits,preserve=true){
   if(busy)return;
   busy=true;output.inert=true;message.textContent='Проверяем строки…';
   try{
    const result=await request(url,'POST',{...payload,mapping:nextMapping,edits:nextEdits},organizationId);
    if(!valid())return;
    mapping=nextMapping;edits=nextEdits;editor.replaceChildren();accept(result,preserve);message.textContent='';
   }catch(error){if(valid())message.textContent=error.message;}
   finally{busy=false;output.inert=false;save.disabled=!model.some(ready);}
  }
  const visible=()=>model.filter(row=>!completed.has(row.row)&&!removed.has(row.row));
  const ready=row=>selection.has(row.row)&&!row.reason&&!completed.has(row.row)&&!removed.has(row.row);
  const save=button('Внести выбранные позиции',async()=>{
   if(busy)return;
   busy=true;output.inert=true;message.textContent='Сохраняем позиции…';let count=0;
   try{
    for(const row of model){
     if(!ready(row)||!valid())continue;
     try{
      await request(endpoint('nomenclature'),'PUT',{...row.candidate,version:0},organizationId);
      completed.add(row.row);selection.delete(row.row);count++;
     }catch(error){row.reason=error.reason??'INVALID_NOMENCLATURE';selection.delete(row.row);}
    }
    if(!valid())return;
    if(count){
     const updated=await request(endpoint('state'));
     if(valid()){current=updated;onSaved?.();}
    }
    if(valid()){message.textContent='Импортировано позиций: '+count+'.';draw();}
   }catch(error){if(valid())message.textContent=error.message;}
   finally{busy=false;output.inert=false;save.disabled=!model.some(ready);}
  });
  function editRows(rows,bulk=false){
   const form=styled('form','mx-nom-import-edit',null,node('h4',bulk?'Редактирование выбранных строк':'Редактирование строки '+rows[0].row));
   for(const [field,label] of Object.entries(fields)){
    const value=bulk?'':rows[0].candidate[field]??'';
    form.append(requisite(label,field,value,{required:false,maxLength:field==='characteristics'?500:150}));
   }
   const submit=node('button','Проверить изменения');submit.type='submit';
   form.append(submit,button('Отмена',()=>editor.replaceChildren()));
   form.addEventListener('submit',event=>{
    event.preventDefault();
    const changes=Object.fromEntries([...new FormData(form)].filter(([,value])=>!bulk||value.trim()));
    const next={...edits};
    for(const row of rows)next[row.row]={...next[row.row],...changes};
    void recheck(mapping,next);
   });
   editor.replaceChildren(form);
  }
  function draw(){
   controls.replaceChildren();
   if(layout){
    const details=styled('details','mx-nom-import-mapping',null,node('summary','Сопоставить столбцы Excel'));
    details.open=Boolean(issue);
    const header=selectField('header',layout.headers.map((row,index)=>[String(index),'Строка '+(index+1)+': '+row.join(' · ').slice(0,120)]),String(layout.header));
    const selectors=node('div'),inputs={};
    const renderColumns=()=>{
     selectors.replaceChildren();
     for(const [field,label] of Object.entries(fields)){
      const choices=[['-1','Не сопоставлено'],...Array.from({length:layout.width},(_,index)=>[String(index),'Столбец '+(index+1)+' · '+(layout.headers[Number(header.value)]?.[index]??'')])];
      const input=selectField(field,choices,String(layout.indexes[field]??-1));input.setAttribute('aria-label',label);inputs[field]=input;
      selectors.append(node('label',label,input));
     }
    };
    header.addEventListener('change',renderColumns);renderColumns();
    const apply=button('Применить сопоставление',()=>{
     if(completed.size){message.textContent='После частичного импорта сопоставление не изменяется. Загрузите новый файл.';return;}
     const columns=Object.fromEntries(Object.entries(inputs).map(([field,input])=>[field,Number(input.value)]));
     removed.clear();void recheck({header:Number(header.value),columns},{},false);
    });
    details.append(node('label','Строка заголовков',header),selectors,apply);
    controls.append(details);
   }
   if(issue)controls.append(node('p',issue));
   const selected=()=>visible().filter(row=>selection.has(row.row));
   controls.append(styled('div','mx-pills',null,
    button('Выбрать все готовые',()=>{for(const row of visible())if(!row.reason)selection.add(row.row);draw();}),
    button('Снять выбор',()=>{selection.clear();draw();}),
    button('Редактировать выбранные строки',()=>{const rows=selected();if(rows.length)editRows(rows,true);}),
    button('Удалить выбранные строки',()=>{for(const row of selected()){removed.add(row.row);selection.delete(row.row);}draw();})));
   list.replaceChildren(...visible().map(row=>{
    const check=node('input');check.type='checkbox';check.checked=selection.has(row.row);
    check.addEventListener('change',()=>{if(check.checked)selection.add(row.row);else selection.delete(row.row);save.disabled=!model.some(ready);});
    return styled('article','mx-card mx-nom-import-row',null,node('label',null,check,row.candidate.name||'Позиция без наименования'),
     node('small','Строка '+row.row+' · '+[row.candidate.code,row.candidate.article].filter(Boolean).join(' · ')),
     ...(row.reason?[node('p',stateErrors[row.reason]??row.reason)]:[nomenclatureClassificationView(row.classification,row.candidate.type)]),
     styled('div','mx-pills',null,button('Редактировать строку',()=>editRows([row])),
     button('Удалить строку',()=>{removed.add(row.row);selection.delete(row.row);draw();})));
   }));
   save.disabled=busy||!model.some(ready);
  }
  output.append(controls,editor,list,save,message);accept(initial);
 });
 return styled('section','mx-card',null,node('h4','Импорт Excel'),
  link('Скачать шаблон XLSX',endpoint('accounting-export',{register:'nomenclature',template:1})),preview);
}
function pp868Block(initial={},variant,type=()=>'',group=()=>null){
 const panel=styled('details','mx-868-details',null,node('summary','Дополнительные реквизиты · ПП № 868'));
 const controls=new Map(),grid=styled('div','mx-grid mx-868-grid');
 let initializedCharacteristic=false;
 function add(key,label,choices=null,decimal=false){
  const values=choices?[['','Не указано'],...choices]:null;
  const wrapper=values?node('label',label,selectField('',values,initial[key]??'')):
   requisite(label,'',initial[key]??'',{maxLength:decimal?24:250,required:false,...(decimal?{pattern:'[0-9]{1,12}(?:[.,][0-9]{1,9})?'}:{})});
  const input=wrapper.querySelector('input,select');if(decimal)input.inputMode='decimal';
  input.dataset.pp868=key;controls.set(key,{wrapper,input});grid.append(wrapper);
  return wrapper;
 }
 add('standard','ГОСТ / ТУ');add('trademark','Товарный знак');
 const yesno=[['yes','Да'],['no','Нет']];
 if(variant==='product'){
  add('alternateCode','Дополнительный код');add('alternateName','Наименование по дополнительному коду');add('tnName','Наименование позиции ТН ВЭД ЕАЭС');
  add('hasPackaging','Наличие упаковки',yesno);
 }else{
  if(variant==='standalone')add('actualMarking','Фактическая маркировка на упаковке');
  add('packPurpose','Предназначение упаковки',enumeration(packPurposes));
  add('packType','Тип упаковки',enumeration(packTypes));
  add('tnved','ТН ВЭД ЕАЭС упаковки');add('tnName','Наименование по ТН ВЭД упаковки');
  add('packOkpd','ОКПД 2 упаковки');add('packOkpdName','Наименование по ОКПД 2 упаковки');
  add('packCharacteristics','Специальные характеристики упаковки',characteristicChoices(group()));
  add('bodyMassGrams','Вес тела единицы упаковки без дополнительных элементов, г',null,true);
  add('extraPresence','Есть дополнительные элементы?',yesno);
  add('extraElements','Дополнительные элементы');add('extraMaterial','Материалы дополнительных элементов по ТР ТС 005/2011');
  add('extraMassGrams','Общий вес дополнительных элементов, г',null,true);
  add('closurePresence','Есть укупорочное средство?',yesno);
  add('closureType','Тип укупорочного средства',enumeration(closurePurposes,9));add('closureName','Наименование укупорочного средства',enumeration(closureNames));
  add('closureMassGrams','Вес укупорочного средства, г',null,true);
 }
 const get=key=>controls.get(key)?.input.value;
 const sync=()=>{
  const hide=(key,condition)=>{const entry=controls.get(key);if(entry){entry.wrapper.hidden=condition;entry.input.disabled=condition;}};
  if(variant==='product'){
   const domestic=['production','packaging'].includes(type());
   controls.get('alternateCode').wrapper.firstChild.textContent=domestic?'Дополнительный ТН ВЭД ЕАЭС (при наличии)':'Дополнительный ОКПД 2 (при наличии)';
   controls.get('alternateName').wrapper.firstChild.textContent=domestic?'Наименование позиции ТН ВЭД ЕАЭС':'Наименование по ОКПД 2';hide('tnName',domestic);
  }else{
   const options=characteristicChoices(group()),input=controls.get('packCharacteristics').input,old=input.value||(!initializedCharacteristic?initial.packCharacteristics:'');
   if(options.length)initializedCharacteristic=true;
   input.replaceChildren(...[['','Не указано'],...options].map(([value,label])=>{const option=node('option',label);option.value=value;return option;}));
   input.value=options.some(([value])=>value===old)?old:'';
   hide('packCharacteristics',!options.length);
   for(const k of ['extraElements','extraMaterial','extraMassGrams'])hide(k,get('extraPresence')!=='yes');
   for(const k of ['closureType','closureName','closureMassGrams'])hide(k,get('closurePresence')!=='yes');
  }
 };
 for(const {input} of controls.values())if(input.tagName==='SELECT')input.addEventListener('change',()=>{
  if(variant!=='product')sync();
 });
 panel.append(node('small',variant!=='product'?'Массы единицы упаковки, не партии. Общая масса берётся из уже введённого поля массы упаковки.':'Справочные сведения используются в отчётности. Масса единицы берётся из существующего поля.'),grid);
 sync();
 return {panel,sync,hasPackagingRows:has=>{const entry=controls.get('hasPackaging');if(entry){entry.wrapper.hidden=has;entry.input.disabled=has;}},read:()=>normalize868Details(Object.fromEntries([...controls].filter(([,v])=>!v.input.disabled).map(([k,v])=>[k,v.input.value])),{kind:variant,type:type(),group:group()}),clear:()=>{for(const {input} of controls.values())input.value='';sync();}};
}
function nomenclaturePackaging(initial=[],onChange=()=>{},positionType=()=> 'production'){
 let rows=initial.map(row=>({...row})),materials=current.packagingMaterials,loading=false,editing=false;
 const panel=styled('details','mx-nom-packaging',null,node('summary','Упаковка'));
 const list=node('div'),draft=node('div'),feedback=node('p');
 feedback.setAttribute('role','status');
 draft.addEventListener('input',event=>event.target.removeAttribute('aria-invalid'));
 draft.addEventListener('change',event=>event.target.removeAttribute('aria-invalid'));
 function close(){editing=false;draft.replaceChildren();feedback.textContent='';}
 function draw(){
  list.replaceChildren(...rows.map((row,index)=>styled('div','mx-card',null,
   node('strong',row.materialName),node('p',['Группа N '+row.group,materials?.find(item=>item.group===row.group)?.groupName].filter(Boolean).join(' · ')),
   node('small',row.referenceMarking),node('p',row.actualMarking?'Маркировка на упаковке: '+row.actualMarking:'Маркировка на упаковке не указана'),
   node('p',row.unitMassKg==null?'Масса на единицу не указана':row.unitMassKg+' кг/ед.'),
   styled('div','mx-pills',null,button('Редактировать упаковку',()=>start(index)),button('Удалить упаковку',()=>{
    rows.splice(index,1);close();draw();onChange();
   })))));
 }
 async function start(index){
  if(loading)return;
  loading=true;
  try{
   materials??=(await request(endpoint('packaging-materials'))).materials;
   if(!panel.isConnected)return;
   const previous=rows[index];
   const found=previous?materials.findIndex(item=>item.group===previous.group&&item.name===previous.materialName):-1;
   const materialLabel=item=>'Группа N '+item.group+' «'+item.groupName+'» — '+item.name;
   const material=selectField('',[['','Выберите материал и группу'],...materials.map((item,key)=>[String(key),materialLabel(item)])],found<0?'':String(found));
   const search=node('input');search.type='search';search.placeholder='Группа, материал, буквенное обозначение или цифровой код';
   const legal=node('div');
   search.addEventListener('input',()=>{
    const terms=registrySearchText(search.value).split(/\s+/).filter(Boolean),selected=material.value;
    material.replaceChildren(...[['','Выберите материал и группу'],...materials.flatMap((item,key)=>{
     const text=registrySearchText([item.group,materialLabel(item),item.markingText,item.codeText].join(' '));
     const codes=markingOptions(item).map(value=>value.split('/').at(-1));
     return String(key)===selected||terms.every(term=>/^\d+$/.test(term)?Number(term)===item.group||codes.some(code=>Number(code)===Number(term)):text.includes(term))?[[String(key),materialLabel(item)]]:[];
    })].map(([value,label])=>{const option=node('option',label);option.value=value;return option;}));
    material.value=selected;
   });
   const marking=selectField('',[['','Выберите маркировку']]);
   const details868=pp868Block(previous?.pp868??{},'packaging',positionType,()=>material.value===''?null:materials[Number(material.value)]?.group);
   details868.panel.hidden=!['eaeu','nonEaeu'].includes(positionType());
   material.addEventListener('change',details868.sync);
   const actual=requisite('Маркировка на упаковке','',previous?.actualMarking??'',{maxLength:40,required:false});
   const mass=requisite('Масса упаковки на единицу продукции, кг','',previous?.unitMassKg??'',{maxLength:18,pattern:'[0-9]{1,8}(?:[.,][0-9]{1,9})?',required:false});
   mass.querySelector('input').inputMode='decimal';
   function sync(preferred=''){
    const selected=material.value===''?undefined:materials[Number(material.value)];
    legal.replaceChildren(...(selected?[node('p',selected.markingText+' · '+selected.codeText)]:[]));
    const options=markingOptions(selected);
    marking.replaceChildren(...[['','Выберите маркировку'],...options.map(value=>[value,value.replace(/^[-]\//,'Код ')])].map(([value,label])=>{
     const option=node('option',label);option.value=value;return option;
    }));
    marking.value=options.includes(preferred)?preferred:options.length===1?options[0]:'';
   }
   material.addEventListener('change',()=>sync());
   sync(previous?.referenceMarking);
   editing=true;
   draft.replaceChildren(node('label','Поиск упаковки по ПП № 2414',search),node('label','Материал и группа по ПП № 2414',material),legal,node('label','Обозначение по перечню',marking),mass,node('details',null,node('summary','Дополнительная маркировка (необязательно)'),actual,node('small','Надпись на самой упаковке, если отличается от обозначения по перечню.')),details868.panel,
    styled('div','mx-pills',null,button('Сохранить упаковку',()=>{
     const selected=material.value===''?undefined:materials[Number(material.value)];
     const value=mass.querySelector('input').value.trim();
     if(!selected||!marking.value||value!==''&&(!mass.querySelector('input').checkValidity()||Number(value.replace(',','.'))<=0)){
      material.setAttribute('aria-invalid',String(!selected));marking.setAttribute('aria-invalid',String(!marking.value));mass.querySelector('input').setAttribute('aria-invalid',String(value!==''&&(!mass.querySelector('input').checkValidity()||Number(value.replace(',','.'))<=0)));feedback.textContent='Выберите материал и маркировку; масса должна быть положительной или не указана.';return;
     }
     if(rows.some((row,key)=>key!==index&&row.group===selected.group&&row.materialName===selected.name&&row.referenceMarking===marking.value)){
      feedback.textContent='Такая упаковка уже добавлена. Измените существующую запись.';return;
     }
     if(index===rows.length&&rows.length>=41){feedback.textContent='Достигнут предел списка материалов.';return;}
     const pp868=details868.panel.hidden?previous?.pp868:details868.read();
     if(pp868===null){details868.panel.open=true;feedback.textContent='Проверьте дополнительные реквизиты ПП № 868.';return;}
     rows[index]={group:selected.group,materialName:selected.name,referenceMarking:marking.value,actualMarking:actual.querySelector('input').value,unitMassKg:value||null,...(pp868===undefined?{}:{pp868})};
     close();draw();onChange();
    }),button('Отмена упаковки',close)));
  }catch(error){feedback.textContent=error.message;}finally{loading=false;}
 }
 panel.append(node('p','Справочные сведения об упаковке на единицу продукции. Не создают операцию и не увеличивают учтённую массу.'),
  list,button('Добавить упаковку',()=>start(rows.length)),draft,styled('div','mx-pills',null,button('Очистить упаковку',()=>{
   if((rows.length||editing)&&window.confirm('Очистить список упаковки?')){rows=[];close();draw();onChange();}
  })),feedback);
 draw();
 return {panel,rows:()=>rows,editing:()=>editing||loading,clear:()=>{rows=[];close();draw();onChange();}};
}
function nomenclature(){
 const editor=styled('div','mx-nom-editor');
 const discard=()=>!editor.hasAttribute('data-dirty')||window.confirm('В номенклатуре есть несохранённые изменения. Закрыть форму?');
 const close=()=>{editor.removeAttribute('data-dirty');editor.replaceChildren();};
 const typeNames=['production','packaging','eaeu','nonEaeu'].map(type=>[type,operationLabels[type]]);
 const start=item=>{
  if(!discard())return;
  close();
  const type=selectField('type',typeNames,item?.type??'production');
  const code=field('Код позиции','code',item?.code??'');
  const name=field('Наименование позиции','name',item?.name??'');
  const submit=node('button','Сохранить позицию');
  submit.type='submit';
  const article=node('input');Object.assign(article,{type:'hidden',name:'article',value:item?.article??''});
  const mass=requisite('Масса единицы, кг','unitMassKg',item?.unitMassKg?.replace(/(\.\d*?[1-9])0+$|\.0+$/,'$1')??'',
   {maxLength:18,pattern:'[0-9]{1,8}(?:[.,][0-9]{1,9})?',required:false});
  const notes=node('input');Object.assign(notes,{type:'hidden',name:'characteristics',value:item?.details?.characteristics??''});
  const packaging=nomenclaturePackaging(item?.details?.packaging??[],()=>{editor.setAttribute('data-dirty','');details868.hasPackagingRows(packaging.rows().length>0);},()=>type.value);
  const details868=pp868Block(item?.details?.pp868??{},'product',()=>type.value);
  let standaloneGroup=null;const standalone868=pp868Block(item?.details?.pp868Packaging??{},'standalone',()=>type.value,()=>standaloneGroup);
  standalone868.panel.hidden=true;
  type.addEventListener('change',details868.sync);details868.hasPackagingRows(packaging.rows().length>0);
  const assessment=node('div');assessment.setAttribute('role','status');
  const fields=styled('div','mx-nom-form-grid',null,node('label','Тип позиции',type),name,code,mass);
  const actions=styled('div','mx-nom-form-actions mx-pills',null,submit,
   button('Отмена',()=>{if(discard())close();}),button('Очистить форму',()=>{
    if(!window.confirm('Очистить сведения о позиции?'))return;
    for(const input of [name,code,mass])input.querySelector('input').value='';
    packaging.clear();details868.clear();standalone868.clear();resetChoice();editor.setAttribute('data-dirty','');refreshClassification();
   }));
  const form=styled('form','mx-nom-compact-form',null,node('h4',item?'Редактирование позиции':'Добавление позиции'),
   fields,article,notes,assessment,details868.panel,standalone868.panel,packaging.panel,actions);
  mass.querySelector('input').inputMode='decimal';
  const codeInput=code.querySelector('input');
  function syncCodeLabel(){
   const domestic=['production','packaging'].includes(type.value);
   code.firstChild.nodeValue=domestic?'Код ОКПД 2':'Код ТН ВЭД ЕАЭС';
   codeInput.inputMode=domestic?'numeric':'text';
  }
  syncCodeLabel();type.addEventListener('change',syncCodeLabel);
  codeInput.addEventListener('input',()=>{
   const domestic=['production','packaging'].includes(type.value);
   const raw=codeInput.value.toUpperCase();
   if(!domestic&&/^[A-Z-]/.test(raw)){codeInput.value=raw.replace(/[^A-Z0-9/-]/g,'').slice(0,13);return;}
   const digits=raw.replace(/\D/g,'').slice(0,domestic?9:10);
   codeInput.value=domestic?[digits.slice(0,2),digits.slice(2,4),digits.slice(4,6),digits.slice(6)].filter(Boolean).join('.'):digits;
  });
  let timer,revision=0;
  function refreshClassification(){
   clearTimeout(timer);
   const requestId=++revision;
   const enteredName=form.elements.name.value.trim(),enteredCode=form.elements.code.value.trim();
   if(!enteredName){assessment.replaceChildren();return;}
   timer=setTimeout(async()=>{
    try{
     const result=await classifyNomenclature(type.value,enteredName,enteredCode);
     if(form.isConnected&&requestId===revision){
      assessment.replaceChildren(result);
      const section3=Number(result?.dataset?.legalSection)===3;
      standaloneGroup=section3?Number(result.dataset.legalGroup):null;
      standalone868.panel.hidden=!section3;standalone868.sync();
      details868.panel.hidden=section3||Boolean(assessment.querySelector('.mx-nom-rop-not_listed'));
      if(assessment.querySelector('.mx-nom-rop-needs_review'))assessment.append(button('Уточнить по перечню',()=>{lookup.open=true;lookup.querySelector('input').focus();}));
     }
    }catch(error){if(form.isConnected&&requestId===revision)assessment.textContent=error.message;}
   },180);
  }
  form.addEventListener('input',event=>{editor.setAttribute('data-dirty','');if(['name','code','type'].includes(event.target.name))refreshClassification();});
  formFeedback(form);
  let selectedCandidate,priorCode,priorName,filledName;
  const search=catalogSearch(candidate=>{
   if(!selectedCandidate){priorCode=form.elements.code.value;priorName=form.elements.name.value;}
   form.elements.code.value=candidate.code;
   editor.setAttribute('data-dirty','');
   if(!form.elements.name.value.trim()||form.elements.name.value===filledName){form.elements.name.value=candidate.name;filledName=candidate.name;}
   selectedCandidate=candidate;refreshClassification();
  },()=>type.value,true,candidate=>{
   if(selectedCandidate?.code!==candidate.code)return;
   if(form.elements.code.value===candidate.code)form.elements.code.value=priorCode;
   if(filledName&&form.elements.name.value===filledName)form.elements.name.value=priorName;
   selectedCandidate=filledName=undefined;
   editor.setAttribute('data-dirty','');refreshClassification();
  });
  form.addEventListener('submit',async event=>{
   event.preventDefault();
   if(submit.disabled)return;
   if(packaging.editing()){packaging.panel.open=true;form.querySelector('.mx-form-feedback').textContent='Сохраните или отмените редактирование упаковки.';return;}
   if(form.elements.unitMassKg.value&&Number(form.elements.unitMassKg.value.replace(',','.'))<=0){form.elements.unitMassKg.setAttribute('aria-invalid','true');form.querySelector('.mx-form-feedback').textContent='Масса единицы должна быть положительной.';return;}
   submit.disabled=true;
   try{
    const pp868=details868.panel.hidden?item?.details?.pp868:details868.read();
    if(pp868===null){details868.panel.open=true;form.querySelector('.mx-form-feedback').textContent='Проверьте дополнительные реквизиты ПП № 868.';return;}
    const pp868Packaging=standalone868.panel.hidden?undefined:standalone868.read();
    if(pp868Packaging===null){standalone868.panel.open=true;form.querySelector('.mx-form-feedback').textContent='Проверьте реквизиты упаковки ПП № 868.';return;}
    await request(endpoint('nomenclature'),'PUT',{...Object.fromEntries(new FormData(form)),...(pp868===undefined?{}:{pp868}),...(pp868Packaging===undefined?{}:{pp868Packaging}),packaging:packaging.rows(),id:item?.id,version:item?.version??0});
    editor.removeAttribute('data-dirty');
    await load();
    status.textContent='Позиция сохранена.';
   }catch(error){showError(error);assessment.append(node('p',error.message));}
   finally{submit.disabled=false;}
  });
  const lookup=styled('details','mx-nom-form-lookup',null,node('summary','Поиск в перечне ПП № 2414'),search);
  function resetChoice(){
   selectedCandidate=filledName=undefined;
   search.resetSelection?.();
  }
  type.addEventListener('change',()=>{resetChoice();search.resetResults();});codeInput.addEventListener('input',resetChoice);
  editor.replaceChildren(styled('section','mx-nom-compact-panel',null,form,lookup));
  refreshClassification();
 };
 let saved=current.nomenclature??[];
 let active=saved.filter(item=>!item.archived), archived=saved.filter(item=>item.archived);
 const selected=new Set(),opened=new Set();
 const controls=styled('div','mx-pills mx-nom-selection'), archiveControls=styled('div','mx-pills mx-nom-selection');
 const archiveList=node('div'),archiveFeedback=styled('div','mx-form-feedback mx-nom-archive-feedback');archiveFeedback.setAttribute('role','status');
 const archive=styled('details','mx-nom-archive mx-accounting-archive',null,compactArchiveSummary('Архив удалённых позиций ('+archived.length+')'),archiveControls,archiveFeedback,archiveList);
 function explainProtected(target,blocked){
  if(!target||!blocked?.length)return;
  target.replaceChildren(node('p','Защищённые позиции оставлены в архиве:'),
   node('ul',null,...blocked.map(item=>node('li',item.name+' · '+item.code+' — '+
    (item.reason==='JOURNAL_HISTORY'?'Связана с историей сводного журнала.':'Связана с операцией сводного журнала.')))));
 }
 async function apply(action,items,fields={}){
  if(action==='edit'&&!Object.keys(fields).length)return;
  const scope=current,scenario=kind;
  try{
   const result=await request(endpoint('nomenclature'),'PUT',{action,items:items.map(({id,version})=>({id,version})),...fields});
   if(current!==scope||!archive.isConnected)return;
   await load();
   if(kind!==scenario||accountSection!=='Номенклатура'||section!=='accounting')return;
   if(action==='purge'){
    status.textContent='Удалено позиций: '+result.count+'.'+(result.blocked?.length?' Защищено: '+result.blocked.length+'.':'');
    if(result.blocked?.length){
     const retained=workspace.querySelector('.mx-nom-archive');
     if(retained){retained.open=true;explainProtected(retained.querySelector('.mx-nom-archive-feedback'),result.blocked);}
    }
   }else status.textContent='Обработано позиций: '+items.length+'.';
  }catch(error){
   if(current!==scope||!archive.isConnected)return;
   showError(error);
   if(action==='purge'&&error.blocked?.length){archive.open=true;explainProtected(archiveFeedback,error.blocked);}
   else archiveFeedback.textContent=error.message;
  }
 }
 async function confirm(action,items){
  if(await registryConfirm(action,(action==='purge'?'Удалить навсегда (без возможности восстановления)':action==='archive'?'Переместить в архив':'Восстановить')+' позиций: '+items.length+'?'+(action==='purge'?' Связанные с журналом или его историей позиции останутся в архиве.':'')))
   void apply(action,items);
 }
 function bulkEdit(items){
  if(!discard())return;
  close();
  const form=node('form',null,node('h4','Редактирование выбранных позиций'),
   requisite('Характеристики','characteristics','',{maxLength:500,required:false}),
   requisite('Масса единицы, кг','unitMassKg','',{maxLength:18,pattern:'[0-9]{1,8}(?:[.,][0-9]{1,9})?',required:false}));
  const submit=node('button','Применить к выбранным');submit.type='submit';
  form.append(submit,button('Отмена',()=>{if(discard())close();}));
  form.addEventListener('input',()=>editor.setAttribute('data-dirty',''));
  form.addEventListener('submit',async event=>{
   event.preventDefault();
   const fields=Object.fromEntries([...new FormData(form)].filter(([,value])=>value.trim()));
   if(!Object.keys(fields).length){status.textContent='Заполните поле для массового изменения.';return;}
   submit.disabled=true;
   try{await apply('edit',items,fields);}finally{submit.disabled=false;}
  });
  editor.replaceChildren(form);
 }
 function selection(rows,target,isArchive){
  compactRegistrySelection(target,rows,selected,draw,isArchive?'Выбрать все архивные позиции':'Выбрать все',matches=>{
   const archiveAction=button(isArchive?'Восстановить выбранные':'Удалить выбранные',()=>confirm(isArchive?'restore':'archive',matches));
   archiveAction.classList.add(isArchive?'mx-nom-restore':'mx-nom-remove');
   const remove=button('Удалить выбранные навсегда',()=>confirm('purge',matches));remove.classList.add('mx-nom-remove');
   return [...(!isArchive?[button('Редактировать выбранные',()=>bulkEdit(matches))]:[]),archiveAction,...(isArchive?[remove]:[])];
  });
 }
 const query=node('input');query.type='search';query.placeholder='Поиск по наименованию, артикулу или коду';
 const filters=selectField('positionType',[['','Все виды'],...typeNames]);
 const list=node('div');
 const activeStat=styled('details','mx-card mx-nom-total',null,node('summary',null,node('p','Всего позиций'),node('strong',String(active.length))));
 const activeList=node('div');activeStat.append(activeList);
 const archiveStat=styled('div','mx-card',null,node('p','Удалённые позиции'),node('strong',String(archived.length)));
 const summary=styled('div','mx-grid mx-nom-stats',null,activeStat,archiveStat);
 function syncCounts(){
  activeStat.querySelector('strong').textContent=String(active.length);
  archiveStat.querySelector('strong').textContent=String(archived.length);
  archiveStat.hidden=!archived.length;archive.hidden=!archived.length;
  archive.querySelector('summary span').textContent='Архив удалённых позиций ('+archived.length+')';
  if(!archived.length)archive.open=false;
  if(activeStat.open)activeList.replaceChildren(...active.map(item=>button(item.name+' · '+item.code,()=>{
   query.value=item.name;filters.value='';draw();list.scrollIntoView({block:'nearest'});
  })));
  else activeList.replaceChildren();
 }
 activeStat.addEventListener('toggle',syncCounts);
 const draw=()=>{
  const text=registrySearchText(query.value);
  const visible=active.filter(item=>(!filters.value||filters.value===item.type)&&
   [item.name,item.code,item.article??''].some(value=>registrySearchText(value).includes(text)));
  selection(visible,controls,false);selection(archived,archiveControls,true);
  if(archived.length&&!archived.some(item=>selected.has(item.id)))archiveControls.append(button('Очистить архив',()=>confirm('purge',archived)));
  const card=item=>{
   const check=node('input');check.type='checkbox';check.checked=selected.has(item.id);
   check.setAttribute('aria-label','Выбрать позицию '+item.name);
   check.addEventListener('change',()=>{if(check.checked)selected.add(item.id);else selected.delete(item.id);
    selection(visible,controls,false);selection(archived,archiveControls,true);
    if(archived.length&&!archived.some(item=>selected.has(item.id)))archiveControls.append(button('Очистить архив',()=>confirm('purge',archived)));});

   const summary=node('summary',null,node('strong',item.name));
   const packagingLabel=row=>{const legal=current.packagingMaterials?.find(v=>v.group===row.group&&v.name===row.materialName);return legal?'Группа N '+legal.group+' «'+legal.groupName+'» · '+legal.name+' · '+legal.markingText+' · '+legal.codeText:row.materialName+' · группа N '+row.group;};
   const subtitle=[item.article,item.unitMassKg==null?null:Number(item.unitMassKg).toLocaleString('ru-RU',{maximumFractionDigits:9})+' кг/ед.'].filter(Boolean);
   if(subtitle.length)summary.append(node('small',subtitle.join(' · ')));
   if(item.details?.packaging?.length)summary.append(node('small','Упаковка: '+item.details.packaging.map(row=>packagingLabel(row)).join('; ')));
   const details=node('details',null,summary);
   const data=node('div');
   const codeLabel=['production','packaging'].includes(item.type)?'ОКПД 2':item.code.includes('/')?'Маркировка':'ТН ВЭД ЕАЭС';
   details.append(node('p',codeLabel+': '+item.code+' · '+operationLabels[item.type]),
    ...(item.details?.characteristics?[node('p',item.details.characteristics)]:[]),data,
    ...(item.details?.packaging?.length?[node('section',null,node('h4','Упаковка'),...item.details.packaging.map(row=>node('p',packagingLabel(row)+(row.actualMarking?' · '+row.actualMarking:'')+' · '+(row.unitMassKg==null?'Масса не указана':row.unitMassKg+' кг/ед.'))))]:[]));
   details.addEventListener('toggle',async()=>{
    if(!details.open){opened.delete(item.id);return;}
    opened.add(item.id);
    data.replaceChildren(node('p','Проверяем классификацию для '+current.year+' года…'));
    try{
     const result=await classifyNomenclature(item.type,item.name,item.code,true);
     if(details.isConnected)data.replaceChildren(result);
    }catch(error){if(details.isConnected)data.textContent=error.message;}
   });
   const iconAction=(label,action,style)=>{
    const control=button(label,action);control.className=style;
    return registryIcon(control,style==='mx-supply-edit'?'pencil':'trash',label);
   };
   const actions=item.archived?[documentRegistryIcon('Восстановить позицию','restore',()=>confirm('restore',[item])),iconAction('Удалить навсегда',()=>confirm('purge',[item]),'mx-registry-delete')]:
    [iconAction('Изменить позицию',()=>start(item),'mx-supply-edit'),iconAction('Архивировать позицию',()=>confirm('archive',[item]),'mx-registry-delete')];
   if(opened.has(item.id))details.open=true;
   return compactRegistryCard('mx-nomenclature-card',check,details,actions);
  };
  list.replaceChildren(...visible.map(card));
  archiveList.replaceChildren(...archived.map(card));
  if(!list.children.length)list.append(node('p','Позиции не найдены.'));
  if(!archiveList.children.length)archiveList.append(node('p','Архив пуст.'));
  syncCounts();
 };
 for(const control of [query,filters])control.addEventListener('input',draw);
 draw();
 const lookupType=selectField('catalogType',[['production','ОКПД 2 · товары'],
  ['packaging','ОКПД 2 · упаковка'],['eaeu','ТН ВЭД ЕАЭС и маркировка']],'production');
 const lookup=catalogSearch(undefined,()=>lookupType.value,true);
 lookup.prepend(node('label','Область поиска в перечне',lookupType));
 lookupType.addEventListener('change',()=>lookup.resetResults());
 const add=button('Добавить позицию',()=>start());add.className='mx-nom-add';
 add.setAttribute('aria-label','Добавить позицию');
 if(reportNomenclatureTarget){
  const target=active.find(item=>item.id===reportNomenclatureTarget);reportNomenclatureTarget=null;
  if(target)queueMicrotask(()=>{if(editor.isConnected){start(target);for(const details of editor.querySelectorAll('.mx-868-details'))details.open=true;editor.scrollIntoView({block:'start'});}});
 }
 const extra=styled('details','mx-nom-extra',null,node('summary','Фильтры и поиск по перечню ПП № 2414'),node('label','Вид сохранённой позиции',filters),lookup);
 return [styled('div','mx-nom-heading',null,node('h3','Номенклатура'),
  node('p','Здесь хранятся сведения о ваших товарах и упаковке. При добавлении записей в журнал можно выбирать ранее сохранённые позиции, не заполняя их повторно.'),
  styled('p','mx-nom-note','Новые позиции из журнала добавляются сюда автоматически.')),
  summary,styled('div','mx-pills mx-nom-toolbar',null,add,
   button('Импорт Excel',()=>{if(!discard())return;close();editor.replaceChildren(nomenclatureImport(()=>{
    saved=current.nomenclature??[];active=saved.filter(item=>!item.archived);archived=saved.filter(item=>item.archived);
    draw();
   }));}),
   link('Экспорт Excel',endpoint('accounting-export',{register:'nomenclature'}))),
  node('small','Поиск по сохранённой номенклатуре'),styled('label','mx-nom-search',null,styled('span','mx-nom-sr','Поиск по наименованию, артикулу и коду'),query),
  extra,controls,editor,list,archive];
}
function markingOptions(material){
 if(!material)return [];
 const codes=new Set(material.codes.concat(material.ranges.flatMap(([low,high])=>
  Array.from({length:Number(high)-Number(low)+1},(_,i)=>String(Number(low)+i)))));
 return [...codes].flatMap(number=>(material.markings.length?material.markings:['-']).map(letter=>letter+'/'+number));
}
function draftPackagingEditor(readMaterials,readType){
 const rows=[];
 const panel=node('details',null,node('summary','Материалы упаковки до сохранения операции'));
 const list=node('div'),editor=node('fieldset');
 editor.hidden=true;
 let editing=false;
 let draftType;
 const label='Материал и группа по ПП № 2414';
 function draw(){
  list.replaceChildren(...rows.map((row,index)=>node('p',null,
   node('span',row.materialName+' · '+row.referenceMarking+' · '+(row.actualMarking||'Фактическая маркировка не указана')+' · '+row.quantity+' кг '),
   button('Редактировать',()=>start(index)),button('Удалить',()=>{rows.splice(index,1);close();draw();}))),
   node('p','Общая масса упаковки: '+sumKg(rows.map(row=>row.quantity))+' кг'));
 }
 function close(){editing=false;editor.hidden=true;editor.replaceChildren();}
 function start(index,preset){
  const materials=readMaterials();
  if(!materials){showError(Error('Дождитесь загрузки справочника материалов.'));return;}
  if(rows.length&&draftType!==readType()){showError(Error('Верните исходный вид операции или очистите перечень упаковки.'));return;}
  const previous=rows[index]??preset;
  const labelFor=item=>'Группа N '+item.group+' «'+item.groupName+'» — '+item.name;
  const material=selectField('',[['','Выберите материал'],...materials.map((item,key)=>[String(key),labelFor(item)])],
   previous?String(previous.materialIndex):'');
  const search=node('input');search.type='search';search.placeholder='Материал, группа, буквенный или цифровой код';
  search.addEventListener('input',()=>{
   const selected=material.value,terms=registrySearchText(search.value).split(/\s+/).filter(Boolean);
   const options=materials.flatMap((item,key)=>{
    const text=registrySearchText([labelFor(item),item.markingText,item.codeText].join(' '));
    const codes=markingOptions(item).map(value=>value.split('/').at(-1));
    return String(key)===selected||terms.every(term=>/^\d+$/.test(term)?Number(term)===item.group||codes.some(code=>Number(code)===Number(term)):text.includes(term))?[[String(key),labelFor(item)]]:[];
   });
   material.replaceChildren(...[['','Выберите материал'],...options].map(([value,label])=>{const option=node('option',label);option.value=value;return option;}));
   material.value=selected;
  });
  const marking=selectField('',[['','Выберите маркировку']]);
  material.setAttribute('aria-label',label);
  marking.setAttribute('aria-label','Справочная маркировка');
  const actual=requisite('Маркировка на упаковке','',previous?.actualMarking??'',{maxLength:40,required:false});
  const mass=requisite('Масса материала, кг','',previous?.quantity??'',{maxLength:18,pattern:'[0-9]{1,8}(?:[.,][0-9]{1,9})?',required:false});
  const domestic=readType()==='production';
  const code=requisite('Код ОКПД 2 упаковки','',previous?.code??'',{maxLength:12,required:false});
  const feedback=node('p');feedback.setAttribute('role','status');
  function markOptions(preferred){
   const items=markingOptions(materials[material.value===''?-1:Number(material.value)]);
   marking.replaceChildren(...[['','Выберите маркировку'],...items.map(value=>[value,value.replace(/^[-]\//,'Код ')])].map(([value,label])=>{
    const option=node('option',label);option.value=value;return option;
   }));
   marking.value=items.includes(preferred)?preferred:items.length===1?items[0]:'';
  }
  material.addEventListener('change',()=>markOptions(''));
  markOptions(previous?.referenceMarking??'');
  editing=true;editor.hidden=false;
  editor.replaceChildren(node('legend','Упаковка'),node('label','Поиск упаковки по ПП № 2414',search),node('label',label,material),node('label','Справочная маркировка',marking),
   actual,mass,...(domestic?[code]:[]),button('Сохранить упаковку',()=>{
    const selected=materials[material.value===''?-1:Number(material.value)];
    const quantity=mass.querySelector('input').value;
    const okpd=code.querySelector('input').value.trim();
    if(!selected||!marking.value||!validJournalKg(quantity)||domestic&&!okpd){
     feedback.textContent='Выберите материал, маркировку и укажите положительную массу. Для российской упаковки укажите код ОКПД 2.';
     return;
    }
    const candidate={materialIndex:Number(material.value),materialName:selected.name,materialGroup:selected.group,
     referenceMarking:marking.value,actualMarking:actual.querySelector('input').value,quantity,...(domestic?{code:okpd}:{})};
    if(rows.some((row,key)=>key!==index&&row.materialIndex===candidate.materialIndex)){
     feedback.textContent='Этот материал уже указан. Измените массу существующей строки.';
     return;
    }
    if(index===rows.length&&rows.length>=41){feedback.textContent='Достигнут предел списка материалов.';return;}
    draftType=readType();
    rows[index]=candidate;
    close();draw();
   }),button('Отмена',close),feedback);
  material.focus();
 }
 panel.append(list,button('Добавить упаковку',()=>start(rows.length)),button('Очистить',()=>{
  if(!rows.length&&!editing)return;
  if(window.confirm('Очистить список материалов упаковки?')){rows.length=0;close();draw();}
 }),editor);
 draw();
 return {panel,rows,editing:()=>editing,type:()=>draftType,startPreset(preset){panel.open=true;start(rows.length,preset);}};
}
const journalDocumentTypes=[
 ['','Выберите вид документа'],['invoice','Инвойс'],['delivery','УПД / накладная'],
 ['customs','Таможенная декларация'],['production','Производственный документ'],['other','Прочее']
];
function journalReferenceIcon(kind){
 const paths={
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  archive:'M3 4h18v4H3zM5 8v12h14V8M9 12h6',
  restore:'M3 10h13a5 5 0 0 1 0 10h-3M8 5l-5 5 5 5',
  cloud:'M7 17a5 5 0 1 1-1-9 7 7 0 0 1 13 3 3.5 3.5 0 0 1 0 7M12 21V13m-4 4 4-4 4 4',
  calendar:'M7 3v4M17 3v4M3 10h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
  copy:'M9 3h10a2 2 0 0 1 2 2v10M5 7h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z',
  file:'M6 3h9l5 5v13H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM15 3v6h5M8 13h8M8 17h6',
  upload:'M12 16V3m-5 5 5-5 5 5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4',
  history:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2',
  pencil:'M13 6l5 5M4 20l5-1L21 7l-4-4L5 15z'
 };
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg');
 for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'16',height:'16',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false',class:'mx-jrn-svg-icon mx-jrn-icon-'+kind}))svg.setAttribute(key,value);
 const path=document.createElementNS(ns,'path');path.setAttribute('d',paths[kind]);svg.append(path);return svg;
}
function refreshJournalDate(wrapper){
 const display=wrapper.querySelector('.mx-jrn-date-value');
 if(!display)return;
 const value=wrapper.querySelector('input[type=date]').value;
 display.textContent=value?value.split('-').reverse().join('.'):'ДД.ММ.ГГГГ';
 const text=wrapper.querySelector('.mx-date-text');
 if(text&&!text.dataset.typing){
  text.value=value?display.textContent:'';
  text.setCustomValidity('');
 }
}
function journalDate(label,name,value,required=true,reference=false,compact=true){
 compact=true;
 const wrapper=rawField(label,name,value,'date');
 const input=wrapper.querySelector('input');
 input.required=required;
 input.lang='ru';
 const trigger=node('summary','Календарь · '+label);
 const popup=styled('details','mx-accounting-calendar-popup',null,trigger);
 const days=styled('div','mx-journal-calendar');
 const today=new Date();
 const initial=()=>input.value?new Date(input.value+'T12:00:00Z'):today;
 let month=initial().getUTCMonth(), year=initial().getUTCFullYear();
 const selectDate=value=>{
  input.value=value;
  input.dispatchEvent(new Event('input',{bubbles:true}));
  input.dispatchEvent(new Event('change',{bubbles:true}));
  popup.open=false;
  popup.querySelector('summary').focus();
 };
 const manual=node('input');manual.type='text';manual.inputMode='numeric';
 manual.placeholder='ДД.ММ.ГГГГ';manual.maxLength=10;
 const message=node('small');message.setAttribute('role','status');
 const apply=()=>{
  const parts=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(manual.value.trim());
  const iso=parts?parts[3]+'-'+parts[2]+'-'+parts[1]:'';
  const parsed=new Date(iso+'T12:00:00Z');
  if(!parts||parts[3]==='0000'||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==iso){
   message.textContent='Укажите действительную дату в формате ДД.ММ.ГГГГ.';return;
  }
  selectDate(iso);
 };
 manual.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();apply();}});
 const title=node('strong');
 const move=step=>{
  const date=new Date(Date.UTC(year,month+step,1));
  year=date.getUTCFullYear();month=date.getUTCMonth();draw();
 };
 const draw=()=>{
  const first=new Date(Date.UTC(year,month,1));
  title.textContent=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric',timeZone:'UTC'}).format(first);
  days.replaceChildren(...['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(day=>node('small',day)));
  for(let i=0;i<(first.getUTCDay()+6)%7;i++)days.append(node('span'));
  for(let day=1;day<=new Date(Date.UTC(year,month+1,0)).getUTCDate();day++){
   const iso=new Date(Date.UTC(year,month,day)).toISOString().slice(0,10);
   const item=button(String(day),()=>selectDate(iso));
   item.setAttribute('aria-label',iso.split('-').reverse().join('.'));
   item.setAttribute('aria-pressed',String(input.value===iso));
   days.append(item);
  }
 };
 popup.querySelector('summary').addEventListener('click',()=>{
  if(popup.open)return;
  manual.value=input.value.split('-').reverse().join('.');message.textContent='';
  month=initial().getUTCMonth();year=initial().getUTCFullYear();draw();
 });
 const navigationButton=(label,symbol,action)=>{
  const control=button(compact?symbol:label,action);
  if(compact){control.setAttribute('aria-label',label);control.title=label;}
  return control;
 };
 const nav=styled('div',compact?'mx-calendar-compact-nav':'mx-pills',null,
  navigationButton('Предыдущий год','«',()=>move(-12)),navigationButton('Предыдущий месяц','‹',()=>move(-1)),
  title,navigationButton('Следующий месяц','›',()=>move(1)),navigationButton('Следующий год','»',()=>move(12)));
 const manualControls=styled('div',compact?'mx-calendar-compact-manual':'mx-pills',null,
  node('label','Дата в формате ДД.ММ.ГГГГ',manual),navigationButton('Применить дату','Применить',apply),
  navigationButton('Очистить дату','Очистить',()=>selectDate('')));
 if(compact){
  const panel=styled('div','mx-calendar-compact-panel',null,nav,days,manualControls,message);
  popup.append(panel);
  popup.addEventListener('toggle',()=>{
   if(popup.open){
    for(const other of workspace.querySelectorAll('.mx-accounting-calendar-popup[open]'))if(other!==popup)other.open=false;
    const anchor=wrapper.getBoundingClientRect();
    const rect=panel.getBoundingClientRect();
    panel.style.left=Math.max(8,Math.min(anchor.left,window.innerWidth-rect.width-8))+'px';
    panel.style.top=Math.max(8,Math.min(anchor.bottom+5,window.innerHeight-rect.height-8))+'px';
   }else panel.classList.remove('mx-calendar-above');
  });
  popup.addEventListener('keydown',event=>{
   if(event.key==='Escape'){event.preventDefault();popup.open=false;trigger.focus();}
  });
 }else popup.append(nav,days,manualControls,message);
 const display=styled('span','mx-jrn-date-value');
 display.hidden=true;
 input.tabIndex=-1;
 input.setAttribute('aria-hidden','true');
 const text=styled('input','mx-date-text');
 Object.assign(text,{placeholder:'ДД.ММ.ГГГГ',inputMode:'numeric',autocomplete:'off'});
 text.setAttribute('aria-label',label);
 wrapper.classList.add('mx-jrn-local-date');
 wrapper.append(display,text);
 trigger.append(journalReferenceIcon('calendar'));
 trigger.setAttribute('aria-label','Календарь · '+label);
 const sync=()=>{
  text.disabled=input.disabled;
  text.required=input.required;
  trigger.hidden=input.disabled;
 };
 new MutationObserver(sync).observe(input,{attributes:true,attributeFilter:['disabled','required']});
 sync();
 text.addEventListener('input',()=>{
  const raw=text.value.trim();
  if(/^\d{8}$/.test(raw))text.value=raw.slice(0,2)+'.'+raw.slice(2,4)+'.'+raw.slice(4);
  const iso=/^\d{2}\.\d{2}\.\d{4}$/.test(text.value.trim())?text.value.trim().split('.').reverse().join('-'):'';
  text.dataset.typing="1";
  input.value=iso;
  text.setCustomValidity(raw&&!input.value?'Укажите действительную дату в формате ДД.ММ.ГГГГ.':'');
  input.dispatchEvent(new Event('input',{bubbles:true}));
  delete text.dataset.typing;
 });
 text.addEventListener('change',()=>{if(text.validity.valid)input.dispatchEvent(new Event('change',{bubbles:true}));});
 const nativeValue=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
 Object.defineProperty(input,'value',{
  get(){return nativeValue.get.call(this);},
  set(value){nativeValue.set.call(this,value);refreshJournalDate(wrapper);}
 });
 input.addEventListener('invalid',()=>text.focus());
 for(const event of ['input','change'])input.addEventListener(event,()=>refreshJournalDate(wrapper));
 refreshJournalDate(wrapper);
 return styled('div','mx-journal-date',null,wrapper,popup);
}
// Existing compact date component: one outside-click handler for every form.
document.addEventListener('pointerdown',event=>{
 for(const popup of workspace.querySelectorAll('.mx-accounting-calendar-popup[open]'))
  if(!popup.parentElement.contains(event.target))popup.open=false;
});
function operationEditor(entry,allowed,cancel){
 const journal=['Журнал','Поставки'].includes(accountSection);
 const supplyEditor=accountSection==='Поставки';
 const paymentEditor=accountSection==='Платежи';
 const journalReference=accountSection==='Журнал';
 const compactAdd=journalReference&&!entry;
 const select=selectField('type',allowed.map(key=>[key,key==='payment'?'Уплата экологического сбора':supplyOperationLabel(key)]),entry?.type??allowed[0]);
 const contract=contractSelector('contract',entry?.contract);
 const journalContractDialog=journal?node('dialog'):null;
 const contractActions=[];
 if(journalContractDialog){
  journalContractDialog.setAttribute('aria-label','Новый договор');
  const createContract=button(journalReference?'＋ Добавить договор':'Создать договор',()=>{
   const scope=current;
   const editor=contractEditor(scope.documents,undefined,saved=>{
    if(!journalContractDialog.isConnected||current!==scope)return;
    const {id,version,snapshot}=saved;
    current={...scope,contracts:[...scope.contracts,saved]};
    const option=node('option',snapshot.number+' · '+snapshot.partyName+' · версия '+version);
    option.value=id+':'+version;
    contract.append(option);
    contract.value=option.value;
    journalContractDialog.close();
    createContract.focus();
    status.textContent='Договор сохранён и выбран для операции.';
   });
   journalContractDialog.replaceChildren(node('h3','Новый договор'),editor,button('Отменить создание договора',()=>journalContractDialog.close()));
   journalContractDialog.showModal();
  });
  contractActions.push(node('p','Привяжите договор, если операция осуществляется в рамках договора. При отсутствии договора этот блок можно пропустить.'),createContract);
 }
 const documentHeads=new Map(registryDocuments().filter(row=>!row.archived).map(row=>[row.id,row]));
 const documentRows=current.documents.map(item=>{
  const head=documentHeads.get(item.id);
  const title=head?.version===item.version?head.title:item.name;
  return [primaryDocumentKey(item.id,item.version),title+(head?.version>1?' · версия '+item.version:'')];
 });
 const savedDocument=primaryDocumentKey(entry?.documentId,entry?.documentVersion??1);
 if(savedDocument&&!documentRows.some(([key])=>key===savedDocument))documentRows.push([savedDocument,'Привязанный оригинал · версия '+(entry?.documentVersion??1)]);
 const document=selectField('documentId',[['','Документ не выбран'],...documentRows],savedDocument);
 const security=selectField('securityOriginal',[['','Документ не выбран'],...current.documents.map(item=>
  [item.id+':'+item.version,item.name])],entry?.securityOriginal?entry.securityOriginal.id+':'+entry.securityOriginal.version:'');
 const securityLabel=node('label','Оригинал обеспечения по ПП № 750',security);
 const syncSecurity=()=>{
  securityLabel.hidden=select.value!=='nonEaeu';
  security.disabled=securityLabel.hidden;
 };
 select.addEventListener('change',syncSecurity);
 syncSecurity();
 const attached=entry?.recyclingAct;
 const attachedValue=attached?attached.id+':'+attached.version:'';
 const actPlaceholder=['','Черновик акта не выбран'];
 const recyclingAct=selectField('recyclingAct',[actPlaceholder,
  ...(attached?[[attachedValue,attached.number+' · версия '+attached.version]]:[])],attachedValue);
 const actLabel=node('label','Технический черновик акта № 762',recyclingAct);
 const date=journalDate(journal?'Дата операции':'Дата','date',entry?.date??'',true,journalReference,compactAdd);
 let actChoices,loadingActs;
 const syncActs=async()=>{
  actLabel.hidden=select.value!=='recycling';
  recyclingAct.disabled=actLabel.hidden;
  if(actLabel.hidden)return;
  if(!actChoices){
   try{
    loadingActs??=request(endpoint('act-intake',{summary:1})).then(result=>result.drafts);
    actChoices=await loadingActs;
   }catch(error){loadingActs=null;showError(error);return;}
  }
  if(select.value!=='recycling')return;
  const previous=recyclingAct.value;
  const value=date.querySelector('input').value;
  const choices=actChoices.filter(act=>act.id+':'+act.version===previous||!value||value>=act.start&&value<=act.end)
   .sort((a,b)=>b.date.localeCompare(a.date));
  recyclingAct.replaceChildren(...choices.map(act=>{
   const option=node('option',act.number+' · '+act.date+' · версия '+act.version);
   option.value=act.id+':'+act.version;
   return option;
  }));
  const empty=node('option',actPlaceholder[1]);empty.value='';recyclingAct.prepend(empty);
  if(attached&&![...recyclingAct.options].some(option=>option.value===attachedValue)){
   const option=node('option',attached.number+' · привязанная версия '+attached.version);
   option.value=attachedValue;recyclingAct.append(option);
  }
  recyclingAct.value=[...recyclingAct.options].some(option=>option.value===previous)?previous:'';
 };
 select.addEventListener('change',syncActs);
 date.addEventListener('change',syncActs);
 const reference=field('Реквизиты первичного документа','reference',entry?.reference??'');
 const documentType=selectField('primaryDocumentType',documentKindOptions(),entry?.primaryDocumentType??'');
 const documentDate=journalDate('Дата документа','primaryDocumentDate',entry?.primaryDocumentDate??'',false,journalReference,compactAdd);
 const documentDateInput=documentDate.querySelector('input');
 const importDate=journalDate('Фактическая дата ввоза','importDate',entry?.importDate??'',false,journalReference,compactAdd);
 const importDatePanel=styled('fieldset','mx-import-date',null,importDate);
 const syncImportDate=()=>{
  const active=['eaeu','nonEaeu'].includes(select.value)&&!entry?.packagingParentId;
  importDatePanel.hidden=!active;importDatePanel.disabled=!active;
 };
 select.addEventListener('change',syncImportDate);syncImportDate();

 let suggestedDocumentReference='',suggestedType='',suggestedDate='';
 const suggestDocumentReference=()=>{
  const text=reference.querySelector('input');
  const chosen=primaryDocumentChoice(document.value);
  const head=registryDocuments().find(doc=>!doc.archived&&doc.id===chosen.id&&doc.version===chosen.version);
  const rows=current.state.operations.filter(op=>chosen.id&&op.documentId===chosen.id&&(op.documentVersion??1)===chosen.version);
  const unique=key=>{
   const values=new Set(rows.map(op=>op[key]?.trim()).filter(Boolean));
   return values.size===1?[...values][0]:'';
  };
  if(!text.value.trim()||text.value===suggestedDocumentReference)text.value=suggestedDocumentReference=head?.number||unique('reference');
  if(!documentType.value||documentType.value===suggestedType)documentType.value=suggestedType=head?.kind||unique('primaryDocumentType');
  if(!documentDateInput.value||documentDateInput.value===suggestedDate){documentDateInput.value=suggestedDate=head?.date||unique('primaryDocumentDate');refreshJournalDate(documentDate);}
 };
 document.addEventListener('change',suggestDocumentReference);
 if(!entry?.id&&document.value)suggestDocumentReference();
 const journalDocumentUpload=[];
 if(journal){
  const file=node('input');Object.assign(file,{type:'file',accept:primaryDocumentFormats});
  const result=node('p');result.setAttribute('role','status');
  const upload=button('Загрузить первичный документ',async()=>{
   const selected=file.files[0];
   if(!selected)return;
   const scope=current;
   upload.disabled=file.disabled=submit.disabled=true;
   try{
    const {original,reused}=await uploadPrimaryDocument(selected,endpoint('document'),scope.profile.id);
    if(!file.isConnected||current!==scope)return;
    const updated=await request(endpoint('state'));
    if(!file.isConnected||current!==scope)return;
    current={...scope,documents:updated.documents,documentRegistry:updated.documentRegistry};
    const originalKey=primaryDocumentKey(original.documentId,original.version);
    if(![...document.options].some(option=>option.value===originalKey)){
     const option=node('option',original.fileName);option.value=originalKey;document.append(option);
    }
    document.value=originalKey;
    suggestDocumentReference();
    file.value='';document.dispatchEvent(new Event('change'));
    result.textContent=reused?'Выбран оригинал из реестра.':'Оригинал сохранён в реестре и выбран для операции.';
   }catch(error){if(file.isConnected)result.textContent=error.message;}
   finally{file.disabled=submit.disabled=false;upload.disabled=!file.files.length;}
  });
  upload.disabled=true;
  file.addEventListener('change',()=>{upload.disabled=!file.files.length;result.textContent='';});
  journalDocumentUpload.push(node('label','Новый первичный документ',file),upload,result,
   node('p','Укажите документ, на основании которого вы учитываете производство или импорт товаров и упаковки.'));
 }
 let suggestedReference='',suggestedOriginal='',suggestedContract='';
 recyclingAct.addEventListener('change',()=>{
  const selected=actChoices?.find(act=>act.id+':'+act.version===recyclingAct.value);
  const input=reference.querySelector('input');
  if(!input.value.trim()||input.value===suggestedReference){
   suggestedReference=selected?'Акт № '+selected.number+' от '+selected.date:'';
   input.value=suggestedReference;
  }
  if(document.value===suggestedOriginal)document.value='';
  if(selected?.original_id&&!document.value&&[...document.options].some(option=>option.value===selected.original_id)){
   suggestedOriginal=selected.original_id;
   document.value=suggestedOriginal;
  }
  if(contract.value===suggestedContract)contract.value='';
  if(selected?.contract&&!contract.value){
   const value=selected.contract.id+':'+selected.contract.version;
   if(![...contract.options].some(option=>option.value===value)){
    const option=node('option','Договор из акта · версия '+selected.contract.version);
    option.value=value;contract.append(option);
   }
   suggestedContract=value;
   contract.value=suggestedContract;
  }
 });
 void syncActs();
 const sourceLine=requisite('Номер строки первичного документа','sourceLine',entry?.sourceLine??'',{maxLength:40,required:false});
 const sourceLineInput=sourceLine.querySelector('input');
 const syncSourceLine=()=>{
  const payment=select.value==='payment';
  // A manually entered payment is identified by its payment requisites, not an
  // invented spreadsheet line. Preserve actual imported/previous source data.
  sourceLine.hidden=payment&&!entry?.sourceLine;
  sourceLineInput.disabled=sourceLine.hidden;
  sourceLineInput.readOnly=entry?.importedFromWorkbook===true||payment&&Boolean(entry?.sourceLine);
  sourceLine.firstChild.textContent=payment&&entry?.sourceLine?'Сохранённая строка источника':'Номер строки первичного документа';
 };
 select.addEventListener('change',syncSourceLine);syncSourceLine();
 const quantity=field('Фактическая масса, кг','quantity',entry?.quantity??'');
 const quantityInput=quantity.querySelector('input');
 const updateQuantityUnit=()=>{
  const payment=select.value==='payment';
  quantity.firstChild.textContent=payment?'Сумма платежа, руб.':'Фактическая масса, кг';
  quantityInput.inputMode='decimal';
  quantityInput.maxLength=payment?11:18;
  quantityInput.pattern=payment?'[0-9]{1,8}(?:[.,][0-9]{1,2})?':'[0-9]{1,8}(?:[.,][0-9]{1,9})?';
  quantityInput.title=payment?'Введите сумму в рублях с точностью до копеек.':'Введите фактическую массу в кг, до 9 знаков после запятой.';
 };
 select.addEventListener('change',updateQuantityUnit);
 updateQuantityUnit();
 const legacyMark=/^[A-Z-]{1,10}\/[0-9]{1,2}$/i.test(entry?.code??'');
 const code=field('Код ОКПД 2 / ТН ВЭД','code',legacyMark?'':entry?.code??'');
 const codeInput=code.querySelector('input');
 const syncCodeFormat=()=>{
  const imported=['eaeu','nonEaeu'].includes(select.value);
  const domestic=['production','packaging'].includes(select.value);
  code.firstChild.textContent=imported?'Код ТН ВЭД ЕАЭС':domestic?'Код ОКПД 2':'Код ОКПД 2 / ТН ВЭД';
  codeInput.inputMode=imported||domestic?'numeric':'text';
 };
 codeInput.addEventListener('input',()=>{
  const imported=['eaeu','nonEaeu'].includes(select.value);
  if(!imported&&!['production','packaging'].includes(select.value))return;
  const before=codeInput.value.slice(0,codeInput.selectionStart).replace(/\D/g,'').length;
  const digits=codeInput.value.replace(/\D/g,'').slice(0,imported?10:9);
  const formatted=imported?digits:[digits.slice(0,2),digits.slice(2,4),digits.slice(4,6),digits.slice(6)].filter(Boolean).join('.');
  if(formatted===codeInput.value)return;
  codeInput.value=formatted;
  let caret=0,passed=0;
  while(caret<formatted.length&&passed<before){
   if(formatted[caret]!=='.')passed++;
   caret++;
  }
  codeInput.setSelectionRange(caret,caret);
 });
 syncCodeFormat();
 const packaging=field('Маркировка импортной упаковки','packagingMark',entry?.packagingMark??(legacyMark?entry.code:''));
 packaging.querySelector('input').required=false;
 const ropResult=node('div');ropResult.setAttribute('aria-live','polite');
 code.querySelector('input').required=false;
 const packageGroup=selectField('packagingGroup',[['','Товар или упаковка по коду операции']]);
 const packageCode=selectField('referenceMarking',[['','Выберите материал']]);
 const actualMarking=requisite('Фактическая маркировка (например, PP/5)','actualMarking',entry?.actualMarkingRaw??entry?.actualMarking??'',{maxLength:40,required:false});
 const packageStatus=selectField('packagingStatus',[['','Нет сведений'],['none','Без упаковки']],entry?.packagingStatus??'');
 const statusLabel=node('label','Сведения об упаковке товара',packageStatus);
 const packageParent=selectField('packagingParentId',[['','Без привязки']]);
 const parentLabel=node('label','Связанная товарная позиция',packageParent);
 const materialLabel=node('label','Материал и группа по ПП № 2414',packageGroup);
 const markingLabel=node('label','Справочная маркировка',packageCode);
 const panel=node('details',null,node('summary','Упаковка'),statusLabel,materialLabel,markingLabel,actualMarking,parentLabel);
 panel.open=Boolean(entry?.packagingParentId||entry?.packagingGroup||entry?.packagingMaterial||entry?.packagingStatus);
 let materials, materialRequest;
 function syncPackaging(parentId=packageParent.value){
  const imported=['eaeu','nonEaeu'].includes(select.value), domestic=select.value==='packaging';
  const packaging=(imported||domestic)&&Boolean(packageGroup.value);
  panel.hidden=!imported&&!domestic&&select.value!=='production';
  materialLabel.hidden=!imported&&!domestic;packageGroup.disabled=materialLabel.hidden;
  markingLabel.hidden=actualMarking.hidden=!packaging;
  actualMarking.querySelector('input').disabled=!packaging;
  packageCode.disabled=!packaging;
  statusLabel.hidden=packaging||domestic||panel.hidden;packageStatus.disabled=statusLabel.hidden;
  parentLabel.hidden=!packaging&&!domestic;packageParent.disabled=parentLabel.hidden;
  const parents=current.state.operations.filter(op=>!op.archived&&!op.packagingParentId&&op.packagingStatus!=='none'&&
   op.date===date.querySelector('input').value&&op.id!==entry?.id&&
   (domestic?op.type==='production':op.type===select.value&&/^\d{10}$/.test(op.code)));
  packageParent.replaceChildren(...[['','Без привязки'],...parents.map(op=>[op.id,op.name+' · '+op.reference])].map(([value,label])=>{
   const option=node('option',label);option.value=value;return option;
  }));
  if(parentId&&![...packageParent.options].some(option=>option.value===parentId)){
   const option=node('option','Привязанная товарная позиция');option.value=parentId;packageParent.append(option);
  }
  packageParent.value=parentId??'';
 }
 function updateMarkings(preferred){
  const selected=materials?.[Number(packageGroup.value)-1];
  const options=markingOptions(selected);
  packageCode.replaceChildren(...[['','Выберите маркировку'],...options.map(code=>[code,code.replace(/^[-]\//,'Код ')])].map(([value,label])=>{
   const option=node('option',label);option.value=value;return option;
  }));
  packageCode.value=options.includes(preferred)?preferred:'';
  packageCode.required=Boolean(selected);
 }
 function loadMaterials(){
  if(materials)return Promise.resolve();
  if(materialRequest)return materialRequest;
  materialRequest=request(endpoint('packaging-materials')).then(({materials:list})=>{
   materials=list;
   let selected='';
   for(const [index,item] of list.entries()){
    const option=node('option',item.name+' · группа '+item.group+' · '+item.groupName);
    option.value=String(index+1);packageGroup.append(option);
    const number=Number((entry?.packagingMaterial?.reference??entry?.packagingMark??entry?.code)?.split('/')[1]);
    if((entry?.packagingMaterial?.group??entry?.packagingGroup)===item.group&&(item.codes.some(code=>Number(code)===number)||
       item.ranges.some(([low,high])=>number>=Number(low)&&number<=Number(high))))selected=option.value;
   }
   packageGroup.value=selected;
   updateMarkings(entry?.packagingMaterial?.reference??entry?.packagingMark??entry?.code);
   checkRop();
   syncPackaging(entry?.packagingParentId??'');
  }).catch(error=>{materialRequest=null;showError(error);});
  return materialRequest;
 }
 packageGroup.addEventListener('change',()=>{
  updateMarkings('');
  const chosen=materials?.[Number(packageGroup.value)-1];
  if(chosen&&select.value!=='packaging'&&!form.elements.name.value.trim())form.elements.name.value=chosen.groupName;
  syncPackaging();
  checkRop();
 });
 packageCode.addEventListener('change',()=>{
  if(packageCode.value&&select.value!=='packaging')code.querySelector('input').value='';
  checkRop();
 });
 panel.addEventListener('toggle',()=>{if(panel.open)loadMaterials();});
 select.addEventListener('change',()=>syncPackaging());
 date.addEventListener('change',()=>syncPackaging());
 syncPackaging(entry?.packagingParentId??'');
 if(panel.open)loadMaterials();
 const draftPackaging=!entry&&journal?draftPackagingEditor(()=>materials,()=>select.value):null;
 if(draftPackaging){
  const updateAvailability=()=>{
   draftPackaging.panel.hidden=!['production','eaeu','nonEaeu'].includes(select.value)||Boolean(packageGroup.value)||
    (select.value==='production'&&!allowed.includes('packaging'))||packageStatus.value==='none';
  };
  for(const control of [select,packageGroup,packageStatus])control.addEventListener('change',updateAvailability);
  panel.append(draftPackaging.panel);
  updateAvailability();
 }
 const source=selectField('sourceOperationId',[['','Исходная операция не выбрана']],'');
 const sourceLabel=node('label','Исходная операция',source);
 function updateSources(previous){
  const type=select.value;
  sourceLabel.hidden=!['export','secondary','recycling'].includes(type);
  source.disabled=sourceLabel.hidden;
  source.replaceChildren(...[['','Исходная операция не выбрана'],...current.state.operations.filter(item=>
   (!item.archived||item.id===entry?.sourceOperationId)&&
   (type==='secondary'?['production','packaging']:accountingTypes['Поставки']).includes(item.type)
  ).map(item=>[item.id,(journalReference?journalDisplayDate(item.date):item.date)+' · '+item.reference+(item.archived?' · архив':'')])].map(([value,label])=>{
   const option=node('option',label);
   option.value=value;
   return option;
  }));
  source.value=[...source.options].some(option=>option.value===previous)?previous:'';
 }
 updateSources(entry?.sourceOperationId);
 select.addEventListener('change',()=>updateSources(source.value));

 const customs=entry?.exportDetails??{};
 const customsType=selectField('customsType',[['','Не заполнено'],['DT','Декларация на товары'],['CN23','CN 23'],['STAT','Статистическая форма']],customs.type??'');
 const customsRows=[
  ['sourceLineKey','Номер строки первичного документа'],
  ['tnved','Код ТН ВЭД ЕАЭС (10 цифр)'],
  ['tnvedName','Наименование позиции ТН ВЭД ЕАЭС'],
  ['description','Описание товара или упаковки'],
  ['declarationNumber','Регистрационный номер ДТ'],
  ['cn23RegistrationNumber','Регистрационный номер CN 23'],
  ['postalTrackingNumber','Почтовый идентификатор'],
  ['statFormRegistrationNumber','Регистрационный номер статистической формы'],
  ['grossKg','Масса брутто, кг'],['netKg','Масса нетто, кг'],
  ['additionalQuantity','Количество в дополнительной единице']
 ].map(([key,label])=>{
  const wrapper=field(label,'customs_'+key,customs[key]??'');
  const input=wrapper.querySelector('input');input.required=false;
  input.maxLength=key==='description'?1000:250;
  return {key,wrapper,input};
 });
 const extraUnit=selectField('customsUnit',[['no','Нет'],['yes','Да']],customs.additionalUnitApplicable?'yes':'no');
 const thirdParty=selectField('customsThirdParty',[['no','Самостоятельно'],['yes','Третьим лицом']],customs.thirdParty?'yes':'no');
 const transfer=selectField('customsTransfer',current.documents.map(d=>[d.id+':'+d.version,d.name+' · версия '+d.version]));
 transfer.multiple=true;
 for(const option of transfer.options)option.selected=(customs.transferDocumentRefs??[]).includes(option.value);
 const transferLabel=node('label','Копии документов о передаче третьему лицу',transfer);
 const customsPanel=node('fieldset',null,node('legend','Сведения о вывозе · ПП № 1486'),
  node('label','Вид таможенного документа',customsType),...customsRows.map(r=>r.wrapper),
  node('label','Предусмотрена дополнительная единица измерения',extraUnit),
  node('label','Способ вывоза',thirdParty),transferLabel,
  node('p','Заполнение сведений не подтверждает право на уменьшение экологического сбора.'));
 const syncCustoms=()=>{
  const active=select.value==='export',route=customsType.value;
  customsPanel.hidden=!active;customsPanel.disabled=!active;
  for(const {key,wrapper,input} of customsRows){
   const applicable=Boolean(route)&&(!['declarationNumber','cn23RegistrationNumber','postalTrackingNumber','statFormRegistrationNumber','grossKg','description','additionalQuantity'].includes(key)||
    key==='declarationNumber'&&route==='DT'||['cn23RegistrationNumber','postalTrackingNumber'].includes(key)&&route==='CN23'||
    key==='statFormRegistrationNumber'&&route==='STAT'||key==='grossKg'&&route!=='STAT'||key==='description'&&route!=='CN23'||
    key==='additionalQuantity'&&extraUnit.value==='yes');
   wrapper.hidden=!applicable;input.disabled=!applicable;input.required=active&&applicable;
  }
  extraUnit.disabled=!route;thirdParty.disabled=!route;
  transferLabel.hidden=!active||!route||thirdParty.value!=='yes';transfer.disabled=transferLabel.hidden;
 };
 select.addEventListener('change',syncCustoms);customsType.addEventListener('change',syncCustoms);extraUnit.addEventListener('change',syncCustoms);thirdParty.addEventListener('change',syncCustoms);syncCustoms();

 const exportPanel=node('fieldset',null,node('legend','Сведения о вывозе'),
  node('label','Категория вывоза',selectField('exportKind',[['','Уточняется'],['goods','Товары'],['packaging','Упаковка']],entry?.exportKind??'')),
  requisite('Страна назначения','destinationCountry',entry?.destinationCountry??'',{maxLength:80,required:false}),
  requisite('Третье лицо','exportThirdParty',entry?.exportThirdParty??'',{required:false}));
 const syncExport=()=>{exportPanel.hidden=select.value!=='export';exportPanel.disabled=exportPanel.hidden;};
 select.addEventListener('change',syncExport);syncExport();
 const material=entry?.secondaryDetails??{};
 const materialProcedure=selectField('materialProcedure',[['','Не заполнено'],['ROP','Понижающий коэффициент РОП'],['SHARE','Подтверждение доли вторсырья']],material.procedure??'');
 const materialRows=[
 ['sourceLineId','Строка производственной ведомости'],['secondaryName','Наименование вторсырья'],['secondaryOkpd2','ОКПД 2 вторсырья'],
 ['grade','Марка, сорт'],['qualityCharacteristics','Качественные характеристики'],
 ['totalRawMassKg','Общая масса сырья, кг'],['ropBaseMassKg','Масса товаров до применения норматива, кг'],
 ['totalUsedSecondaryKg','Всего использовано вторсырья, кг'],['eligibleUsedSecondaryKg','Учитываемое вторсырьё, кг'],
 ['usedEligibleSecondaryKg','Использовано учитываемого вторсырья, кг'],['openingStockKg','Остаток на начало, кг'],
 ['receivedKg','Поступление, кг'],['otherInKg','Прочий приход, кг'],['otherOutKg','Прочий расход, кг'],['closingStockKg','Остаток на конец, кг'],
 ['suppliers','Поставщики'],['receiptDocumentsAndUpstreamConfirmation','Документы поступления и подтверждения'],
 ['receiptDocumentsAndUpstreamRegistry','Документы поступления и реестровые записи'],['note','Примечание']
 ].map(([key,label])=>{const wrapper=field(label,'material_'+key,material[key]??'');const input=wrapper.querySelector('input');input.maxLength=1000;return {key,wrapper,input};});
 const materialPanel=node('fieldset',null,node('legend','Материальный баланс · ПП № 1991'),node('label','Процедура',materialProcedure),
 ...materialRows.map(r=>r.wrapper),node('p','Предварительный баланс. Не подтверждает право на понижающий коэффициент. Выберите исходную операцию производства.'));
 const syncMaterial=()=>{
  const active=select.value==='secondary',p=materialProcedure.value;
  materialPanel.hidden=!active;materialPanel.disabled=!active;
  for(const {key,wrapper,input} of materialRows){
   const applicable=Boolean(p)&&(!['ropBaseMassKg','totalUsedSecondaryKg','eligibleUsedSecondaryKg','receiptDocumentsAndUpstreamConfirmation','usedEligibleSecondaryKg','receiptDocumentsAndUpstreamRegistry'].includes(key)||
    p==='ROP'&&['ropBaseMassKg','totalUsedSecondaryKg','eligibleUsedSecondaryKg','receiptDocumentsAndUpstreamConfirmation'].includes(key)||
    p==='SHARE'&&['usedEligibleSecondaryKg','receiptDocumentsAndUpstreamRegistry'].includes(key));
   wrapper.hidden=!applicable;input.disabled=!applicable;
   input.required=active&&applicable&&!['ropBaseMassKg','grade','qualityCharacteristics','suppliers','receiptDocumentsAndUpstreamConfirmation','receiptDocumentsAndUpstreamRegistry','note'].includes(key);
   if(key==='ropBaseMassKg'){input.readOnly=true;input.value=current.state.operations.find(op=>op.id===source.value&&!op.archived)?.quantity??'';}
  }
 };
 select.addEventListener('change',syncMaterial);materialProcedure.addEventListener('change',syncMaterial);source.addEventListener('change',syncMaterial);syncMaterial();
 const duplicateNotice=node('div');
 duplicateNotice.setAttribute('role','status');
 const reasonField=requisite('Причина самостоятельной операции','distinctOperationReason',entry?.distinctOperationReason??'',{maxLength:250,required:false});
 reasonField.hidden=!entry?.distinctOperationReason;
 const submit=node('button',compactAdd?'Сохранить запись':'Сохранить операцию');
 submit.type='submit';
 const operationType=node('label',compactAdd?'Что учитываем':supplyEditor?'Вид создаваемой операции':'Вид операции',select);
 if(supplyEditor)select.setAttribute('aria-label','Вид операции');
 if(journalReference&&!compactAdd)operationType.append(node('small','Доступные операции определяются видами деятельности, указанными в разделе «Организация».'));
 const operationName=field('Наименование','name',entry?.name??'');
 if(supplyEditor)operationName.querySelector('input').placeholder='Например: монитор ЖК или поддон деревянный';
 const syncPaymentName=()=>{const payment=select.value==='payment';operationName.firstChild.textContent=payment?'Назначение платежа':'Наименование';code.hidden=payment;if(payment)reference.firstChild.textContent='Номер платёжного поручения';else if(!journalReference)reference.firstChild.textContent='Реквизиты первичного документа';else reference.firstChild.textContent='Номер документа';};
 select.addEventListener('change',syncPaymentName);syncPaymentName();
 let suggestedSourceName='',suggestedSourceCode='';
 const suggestSourcePosition=()=>{
  const selected=select.value==='export'?current.state.operations.find(item=>item.id===source.value):undefined;
  const nameInput=operationName.querySelector('input');
  if(!nameInput.value.trim()||nameInput.value===suggestedSourceName)nameInput.value=suggestedSourceName=selected?.name??'';
  if(!codeInput.value.trim()||codeInput.value===suggestedSourceCode)codeInput.value=suggestedSourceCode=selected?.code||selected?.packagingMark||'';
 };
 source.addEventListener('change',()=>{if(select.value==='export')suggestSourcePosition();});
 select.addEventListener('change',()=>{if(suggestedSourceName||suggestedSourceCode)suggestSourcePosition();});
 if(compactAdd){operationName.querySelector('input').placeholder='Введите наименование';codeInput.placeholder='Введите код';}
 const original=node('label','Сохранённый оригинал',document);
 const unlinkDocument=button('Снять привязку документа',()=>{document.value='';document.dispatchEvent(new Event('change'));});
 const syncUnlink=()=>{unlinkDocument.hidden=!document.value;};document.addEventListener('change',syncUnlink);syncUnlink();
 new MutationObserver(syncUnlink).observe(document,{childList:true});
 const contractField=node('label','Договор по операции',contract);
 if(journalReference){
  for(const [wrapper,control,caption] of [[original,document,'Выбрать из реестра'],[contractField,contract,'Выбрать договор']]){
   const label=wrapper.firstChild.textContent;
   wrapper.firstChild.remove();
   wrapper.classList.add('mx-journal-compact-choice');
   control.setAttribute('aria-label',label);
   control.options[0].textContent=caption;
  }
  reference.firstChild.textContent=select.value==='payment'?'Номер платёжного поручения':'Номер документа';
  reference.querySelector('input').placeholder='Укажите номер';
 }
 const cancelButton=button('Отмена',cancel);
 const form=node('form');
 const operationCard=journal?styled('section','mx-card mx-journal-form-card',null,
  ...(compactAdd?[node('h3','Добавление записи'),styled('div','mx-jrn-add-grid',null,operationType,date,operationName),
   styled('div','mx-jrn-add-grid',null,code,quantity),packaging]:[
   node('h3','Сведения об операции'),styled('div','mx-grid',null,operationType,date),operationName,
   node('small','Укажите наименование товара или упаковки из первичного документа либо выберите сохранённую позицию номенклатуры.'),
   styled('div','mx-grid',null,code,quantity),packaging]),importDatePanel,
  styled('div','mx-card mx-journal-classification',null,node('strong','Проверка по ПП № 2414'),ropResult)):null;
 if(journal){
  const [filePicker,upload,result,explanation]=journalDocumentUpload;
  const additional=node('details',null,node('summary','Дополнительные реквизиты'),sourceLine);
  additional.open=Boolean(entry?.sourceLine);
  const syncAdditional=()=>{additional.hidden=sourceLine.hidden;};
  select.addEventListener('change',syncAdditional);syncAdditional();
  if(journalReference)additional.classList.add('mx-jrn-additional');
  const queuedFile=filePicker.querySelector('input');
  const clearFile=button('Убрать выбранный файл',()=>{queuedFile.value='';queuedFile.dispatchEvent(new Event('change'));});
  const syncFile=()=>{clearFile.hidden=!queuedFile.files.length;};queuedFile.addEventListener('change',syncFile);syncFile();
  new MutationObserver(syncFile).observe(upload,{attributes:true,attributeFilter:['disabled']});
  let documentControls=[original,styled('div','mx-pills',null,filePicker,upload,clearFile)];
  if(supplyEditor)documentControls=[styled('div','mx-supply-document-controls',null,original,styled('div','mx-pills mx-supply-file-controls',null,filePicker,upload,clearFile))];
  if(journalReference){
   const file=filePicker.querySelector('input');
   filePicker.firstChild.textContent='Загрузить документ';
   file.setAttribute('aria-label','Новый первичный документ');
   filePicker.classList.add('mx-journal-file-choice');
   const filename=styled('small','mx-journal-file-name');
   original.classList.add('mx-jrn-document-choice');
   original.prepend(journalReferenceIcon('copy'));
   filePicker.prepend(journalReferenceIcon('upload'));
   upload.hidden=true;
   const updateFile=()=>{upload.hidden=!file.files.length;filename.textContent=file.files[0]?.name??'';};
   file.addEventListener('change',updateFile);
   // Existing upload action and validation remain authoritative.
   const observer=new MutationObserver(updateFile);
   observer.observe(upload,{attributes:true,attributeFilter:['disabled']});
   const empty=styled('p','mx-journal-document-empty',current.documents.length?'':'В реестре пока нет сохранённых документов.');
   document.addEventListener('change',()=>{empty.textContent=document.options.length>1?'':'В реестре пока нет сохранённых документов.';});
   const optionsObserver=new MutationObserver(()=>{empty.textContent=document.options.length>1?'':'В реестре пока нет сохранённых документов.';});
   optionsObserver.observe(document,{childList:true});
   documentControls=[styled('div','mx-journal-compact-actions',null,original,filePicker,upload,clearFile,filename),empty];
  }
  const documentKind=node('label','Вид документа',documentType);
  const primary=styled('section','mx-card mx-journal-form-card'+(supplyEditor?' mx-supply-primary':''),null,
   ...(compactAdd?[styled('div','mx-jrn-add-grid',null,documentKind,reference,documentDate)]:supplyEditor?[
    node('h3','Первичный документ'),explanation,styled('div','mx-jrn-add-grid mx-supply-primary-grid',null,documentKind,reference,documentDate)]:[
    node('h3','Первичный документ'),explanation,documentKind,styled('div','mx-grid',null,reference,documentDate)]),
   ...documentControls,unlinkDocument,result,additional,securityLabel,actLabel);
  const [contractExplanation,createContract]=contractActions;
  const agreement=styled('section','mx-card mx-journal-form-card',null,node('h3','Договор'),
   contractExplanation,...(journalReference?[styled('div','mx-journal-compact-actions',null,contractField,createContract)]:[contractField,createContract]));
  panel.classList.add('mx-card','mx-journal-packaging');
  if(journalReference){
   panel.classList.add('mx-journal-reference-packaging');
   const heading=panel.querySelector('summary');
   const description=styled('span','mx-journal-packaging-state');
   const update=()=>{
    description.textContent=packageStatus.value==='none'?'Без упаковки':
     (packageGroup.value||draftPackaging?.rows.length||entry?.packagingMaterial||entry?.packagingGroup||entry?.packagingParentId)?'Сведения об упаковке указаны':'Нет сведений об упаковке';
   };
   const actionText=node('span',panel.open?'Свернуть':'Указать');
   const action=styled('span','mx-jrn-packaging-action',null,journalReferenceIcon('pencil'),actionText);
   action.setAttribute('aria-hidden','true');
   heading.replaceChildren(node('span','Упаковка'),action,description);
   panel.addEventListener('toggle',()=>{actionText.textContent=panel.open?'Свернуть':'Указать';});
   panel.addEventListener('change',update);
   panel.addEventListener('toggle',update);
   panel.addEventListener('click',()=>queueMicrotask(update));
   update();
  }
  form.classList.add('mx-journal-editor');
  if(journalReference)form.classList.add('mx-journal-reference');
  for(const event of ['input','change'])form.addEventListener(event,()=>{form.dataset.dirty='';});
  submit.classList.add('mx-dark');
  const clear=button('Очистить форму',()=>{
   if(!window.confirm('Очистить введённые сведения? Сохранённые операции останутся в журнале.'))return;
   const editor=form.closest('.mx-journal-editor-wrapper');
   editor.replaceWith(operationEditor(entry,allowed,cancel));
  });
  const actions=styled('div','mx-journal-form-actions',null,submit,...(compactAdd?[]:[clear]));
  if(journalReference&&!entry)cancelButton.classList.add('mx-jrn-cancel-draft');
  actions.append(cancelButton);
  if(compactAdd){
   form.classList.add('mx-jrn-add-compact','mx-card');
   const more=styled('details','mx-jrn-add-details',null,node('summary','Первичный документ и дополнительные сведения'),primary,agreement,panel);
   form.addEventListener('invalid',event=>{
    for(let parent=event.target.parentElement;parent&&parent!==form;parent=parent.parentElement)
     if(parent.tagName==='DETAILS')parent.open=true;
   },true);
   form.append(operationCard,more,sourceLabel,exportPanel,customsPanel,materialPanel,actions,duplicateNotice,reasonField);
  }else form.append(operationCard,primary,agreement,sourceLabel,panel,exportPanel,customsPanel,materialPanel,actions,duplicateNotice,reasonField);
 }else if(paymentEditor){
  form.classList.add('mx-payment-editor');
  form.append(styled('div','mx-grid mx-payment-core',null,operationType,date,operationName,quantity,reference,original),
   sourceLine,code,packaging,ropResult,securityLabel,actLabel,contractField,unlinkDocument,sourceLabel,panel,exportPanel,customsPanel,materialPanel,
   styled('div','mx-pills mx-payment-actions',null,submit,cancelButton),duplicateNotice,reasonField);
 }else form.append(operationType,date,operationName,code,packaging,ropResult,quantity,reference,sourceLine,original,
  securityLabel,actLabel,contractField,unlinkDocument,sourceLabel,panel,exportPanel,customsPanel,materialPanel,submit,cancelButton,duplicateNotice,reasonField);
 formFeedback(form,duplicateNotice);
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  submit.disabled=true;
  duplicateNotice.replaceChildren();
  try{
   if(draftPackaging?.editing()||draftPackaging?.rows.length&&
      (draftPackaging.panel.hidden||draftPackaging.type()!==select.value||form.elements.packagingMark.value)){
    duplicateNotice.textContent='Завершите или отмените редактирование упаковки. Для смены вида операции или отказа от упаковки очистите список материалов.';
    return;
   }
   const values=Object.fromEntries(new FormData(form));
   // Specialized editors use the same selected original, although its metadata fields are not displayed.
   if(!journal){
    values.primaryDocumentType=documentType.value;
    values.primaryDocumentDate=documentDateInput.value;
   }
   values.quantity=values.quantity.replace(',','.');
   if(draftPackaging?.rows.length)values.packagingRows=draftPackaging.rows;
   if(!values.distinctOperationReason?.trim())delete values.distinctOperationReason;
   const chosenDocument=primaryDocumentChoice(values.documentId);
   values.documentId=chosenDocument.id;
   if(chosenDocument.id)values.documentVersion=chosenDocument.version;
   const link=parseContract(values.contract);
   const securityOriginal=security.disabled?undefined:parseContract(values.securityOriginal);
   const linkedAct=recyclingAct.disabled?undefined:parseContract(values.recyclingAct);
   if((entry?.packagingGroup||entry?.packagingMaterial)&&!materials){
    duplicateNotice.textContent='Дождитесь загрузки справочника материалов.';
    return;
   }
   const selectedMaterial=packageGroup.disabled?null:materials?.[Number(packageGroup.value)-1];
   const packagingGroup=selectedMaterial?.group??null;
   values.actualMarking=packagingGroup?values.actualMarking??null:null;
   const domestic=select.value==='packaging';
   const materialReference=domestic&&packagingGroup?packageCode.value:null;
   if(!domestic&&packagingGroup){values.code='';values.packagingMark=packageCode.value;}
   delete values.referenceMarking;
   delete values.packagingGroup;
   values.packagingStatus=packageStatus.disabled?null:packageStatus.value||null;
   values.packagingParentId=packageParent.disabled?null:packageParent.value||null;

   delete values.contract;
   delete values.securityOriginal;
   delete values.recyclingAct;
   const route=customsType.value;
   const exportDetails=select.value==='export'&&route?{type:route,destination:route==='STAT'?'EAEU':'NON_EAEU',
    additionalUnitApplicable:extraUnit.value==='yes',thirdParty:thirdParty.value==='yes',transferDocumentRefs:transfer.disabled?[]:[...transfer.selectedOptions].map(o=>o.value),
    ...Object.fromEntries(customsRows.filter(r=>!r.input.disabled).map(r=>[r.key,r.input.value]))}:null;
   for(const key of Object.keys(values))if(key.startsWith('customs'))delete values[key];
   const secondaryDetails=select.value==='secondary'&&materialProcedure.value?{procedure:materialProcedure.value,...Object.fromEntries(materialRows.filter(r=>!r.input.disabled&&r.key!=='ropBaseMassKg').map(r=>[r.key,r.input.value]))}:null;
   for(const key of Object.keys(values))if(key.startsWith('material'))delete values[key];
   await saveOperation({...values,packagingGroup,materialReference,securityOriginal,recyclingAct:linkedAct,exportDetails,secondaryDetails,sourceOperationId:values.sourceOperationId??'',id:entry?.id,contractId:link?.id,contractVersion:link?.version},duplicateNotice,reasonField);
  }
  finally{submit.disabled=false;}
 });
 let ropRequest=0,timer;
 const checkRop=()=>{
  const number=++ropRequest;
  clearTimeout(timer);
  const type=select.value,imported=['eaeu','nonEaeu'].includes(type);
  const material=imported?materials?.[Number(packageGroup.value)-1]:null;
  packaging.hidden=!imported||Boolean(material);
  form.elements.packagingMark.disabled=packaging.hidden;
  syncCodeFormat();
  if(imported&&!form.elements.packagingMark.value)form.elements.code.pattern='[0-9]{10}';
  else form.elements.code.removeAttribute('pattern');
  if(!accountingTypes['Поставки'].includes(type)){ropResult.replaceChildren();return;}
  if(!form.elements.name.value.trim()&&!codeInput.value&&!form.elements.packagingMark.value&&!material){ropResult.replaceChildren(node('p','Укажите наименование и код для автоматической классификации.'));return;}
  if(!ropResult.children.length)ropResult.append(node('p','Выполняется автоматическая классификация…'));
  timer=setTimeout(async()=>{
   try{
    const {classification}=await request(endpoint('rop-classification'),'POST',{type,name:form.elements.name.value,
     code:material?'':form.elements.code.value,packagingMark:material?packageCode.value:imported?form.elements.packagingMark.value:'',
     packagingGroup:material?String(material.group):''});
    if(number===ropRequest&&form.isConnected)ropResult.replaceChildren(ropClassificationView(classification));
   }catch(error){if(number===ropRequest&&form.isConnected)ropResult.textContent=error.message;}
  },180);
 };
 form.addEventListener('input',event=>{if(['name','code','packagingMark'].includes(event.target.name))checkRop();});
 select.addEventListener('change',checkRop);
 checkRop();
 const catalog=node('details',null,node('summary','Проверить РОП по ПП № 2414'),
  catalogSearch(item=>{
   if(['eaeu','nonEaeu'].includes(select.value)&&item.code.includes('/')){
    form.elements.packagingMark.value=item.code;form.elements.code.value='';
   }else{form.elements.code.value=item.code;form.elements.packagingMark.value='';}
   if(!form.elements.name.value.trim())form.elements.name.value=item.name.slice(0,150);
   checkRop();
   catalog.open=false;
   duplicateNotice.textContent='Позиция перечня выбрана. Проверьте код и наименование.';
   form.elements.code.focus();
  },()=>select.value,true));
 select.addEventListener('change',()=>catalog.querySelector('.mx-catalog-search').resetResults());
 const positions=(current.nomenclature??[]).filter(item=>!item.archived&&allowed.includes(item.type));
 const reuse=selectField('nomenclatureId',[['','Выберите позицию'],...positions.map(item=>[item.id,item.code+' · '+item.name])],'');
 const massHint=node('p'),packageHint=node('div');
 const reuseHint=styled('div','mx-reuse-hint',null,massHint,packageHint);
 const units=requisite('Количество единиц','', '',{maxLength:8,pattern:'[1-9][0-9]{0,7}',required:false});
 const unitsInput=units.querySelector('input');units.hidden=true;
 let reusedItem,calculatedQuantity='';
 unitsInput.addEventListener('input',()=>{
  if(!reusedItem?.unitMassKg||!unitsInput.validity.valid||!unitsInput.value){if(calculatedQuantity&&quantityInput.value===calculatedQuantity)quantityInput.value='';calculatedQuantity='';return;}
  const [whole,fraction='']=String(reusedItem.unitMassKg).split('.');
  const scale=10n**BigInt(fraction.length);
  const kg=BigInt(whole+fraction)*BigInt(unitsInput.value);
  if(kg>=100000000n*scale||kg===0n){if(calculatedQuantity&&quantityInput.value===calculatedQuantity)quantityInput.value='';calculatedQuantity='';massHint.textContent='Масса превышает допустимый диапазон. Укажите фактическую массу.';return;}
  quantityInput.value=calculatedQuantity=decimalUnits(kg,fraction.length);quantityInput.dispatchEvent(new Event('input',{bubbles:true}));
  massHint.textContent='Масса заполнена по количеству и массе единицы. Проверьте фактическую массу.';
 });
 reuse.addEventListener('change',()=>{
  const item=positions.find(item=>item.id===reuse.value);
  if(calculatedQuantity&&quantityInput.value===calculatedQuantity)quantityInput.value='';calculatedQuantity='';
  reusedItem=item;unitsInput.value='';units.hidden=!item?.unitMassKg;unitsInput.disabled=units.hidden;massHint.textContent='';packageHint.replaceChildren();
  if(!item)return;
  if(item.unitMassKg)massHint.textContent='Масса единицы: '+exactUnitMass(item.unitMassKg)+' кг. Укажите количество или фактическую массу.';
  if(item.details?.packaging?.length){
   packageHint.append(node('p','Упаковка: '+item.details.packaging.map(row=>row.materialName+' · '+row.referenceMarking).join('; ')),button('Открыть учёт упаковки',()=>{panel.open=true;if(draftPackaging&&!draftPackaging.panel.hidden)draftPackaging.panel.open=true;panel.scrollIntoView({block:'nearest'});}));
   if(draftPackaging)for(const row of item.details.packaging)packageHint.append(button('Добавить упаковку: '+row.materialName,async()=>{
    panel.open=true;await loadMaterials();
    if(!materials||!form.isConnected||reusedItem!==item)return;
    if(draftPackaging.editing()){duplicateNotice.textContent='Сначала сохраните или отмените редактирование упаковки.';return;}
    if(draftPackaging.panel.hidden){duplicateNotice.textContent='Выбранный вид операции не позволяет добавить материал упаковки в эту поставку.';return;}
    const materialIndex=materials.findIndex(material=>material.group===row.group&&material.name===row.materialName);
    if(materialIndex<0){duplicateNotice.textContent='Материал не найден в справочнике. Проверьте упаковку.';return;}
    let quantity='';
    if(row.unitMassKg&&/^[1-9][0-9]{0,7}$/.test(unitsInput.value)){
     const [w,f='']=String(row.unitMassKg).split('.'),scale=10n**BigInt(f.length),mass=BigInt(w+f)*BigInt(unitsInput.value);
     if(mass>0n&&mass<100000000n*scale)quantity=decimalUnits(mass,f.length);
    }
    draftPackaging.startPreset({materialIndex,referenceMarking:row.referenceMarking,actualMarking:row.actualMarking,quantity});
    panel.scrollIntoView({block:'nearest'});
   }));
  }
  select.value=item.type;
  select.dispatchEvent(new Event('change'));
  const marking=['eaeu','nonEaeu'].includes(item.type)&&item.code.includes('/');
  form.elements.code.value=marking?'':item.code;
  form.elements.packagingMark.value=marking?item.code:'';
  form.elements.name.value=item.name;
  checkRop();
 });
 const showCatalog=()=>{catalog.hidden=!accountingTypes['Поставки'].includes(select.value);};
 select.addEventListener('change',showCatalog);
 showCatalog();
 const savedPosition=node('label','Сохранённая позиция',reuse);
 if(journal){
  if(positions.length){if(compactAdd)savedPosition.classList.add('mx-jrn-add-reuse');operationName.after(savedPosition,units,reuseHint);}
  if(journalReference){catalog.classList.add('mx-jrn-catalog');catalog.querySelector('summary').textContent='Поиск в перечне';}
  operationCard.querySelector('.mx-journal-classification').append(catalog);
  return styled('div','mx-journal-editor-wrapper',null,form,journalContractDialog);
 }
 return node('div',null,...(positions.length?[savedPosition]:[]),form,catalog);
}
const specializedAccounts={
 'Поставки':{scope:'supply',description:'Учёт произведённых и импортированных товаров и упаковки. Все добавленные операции автоматически сохраняются в журнале и используются для расчёта обязательств по РОП.'},
 'Утилизация':{scope:'recycling',description:'Загружайте акты утилизации, проверяйте их содержание и контролируйте исполнение обязательств по каждой группе товаров и упаковки.',
  modes:['Реестр утилизации','Ручной ввод','Загрузка актов','Контроль обязательств']},
 'Платежи':{scope:'payment',description:'Учитывайте платежи по экологическому сбору и прикрепляйте подтверждающие документы. MIRLEX сопоставляет учтённые платежи с начисленным экологическим сбором и определяет остаток к уплате или возможную переплату.',
  modes:['Реестр платежей','Ручной ввод','Загрузка документов']},
 'Экспорт':{scope:'export',description:'Учитывайте товары и упаковку, вывезенные из Российской Федерации. MIRLEX использует подтверждённые сведения о вывозе при расчёте обязательств по РОП.',
  modes:['Реестр экспорта','Ручной ввод','Импорт Excel']}
};
const specializedModes=new Map(),specializedFilters=new Map();
let reviewedActTransfer;
function actWordUpload(){
 const input=node('input');Object.assign(input,{type:'file',accept:'.doc,.docx',multiple:true});
 input.setAttribute('aria-label','Перетащите или выберите акты Word');
 const results=node('div'),queue=node('ul');
 let pending=[];
 const upload=button('Распознать и проверить акт',()=>run(pending.slice()));
 const clear=button('Очистить очередь',()=>{pending=[];drawQueue();});
 function drawQueue(){
  upload.disabled=running||!pending.length;
  clear.hidden=!pending.length;
  clear.disabled=input.disabled=choose.disabled=running;
  queue.replaceChildren(...pending.map((file,index)=>{
   const remove=button('Удалить '+file.name,()=>{pending.splice(index,1);drawQueue();});
   remove.disabled=running;
   return node('li',null,file.name,remove);
  }));
 }
 input.hidden=true;
 const choose=button('Выбрать акты Word',()=>input.click());
 const picker=node('div',null,choose,input);
 const icon=journalReferenceIcon('cloud');
 const drop=styled('div','mx-document-drop mx-utilization-drop',null,icon,node('strong','Перетащите акты сюда'),
  node('small','Документы Word — один или несколько файлов'),picker);
 function addFiles(files){if(!running){pending.push(...files);drawQueue();}}
 input.addEventListener('change',()=>{addFiles(input.files);input.value='';});
 drop.addEventListener('dragover',event=>event.preventDefault());
 drop.addEventListener('drop',event=>{event.preventDefault();addFiles(event.dataTransfer.files);});
 const panel=styled('section','mx-card mx-document-upload',null,node('h4','Загрузка актов утилизации'),drop,queue,clear,upload,results);
 let running=false;
 drawQueue();
 async function run(files){
  if(running||!files.length)return;
  running=true;drawQueue();results.replaceChildren();
  const organizationId=current.profile.id,previewUrl=endpoint('act-word-preview'),storeUrl=endpoint('document');
  try{
   for(const file of files){
    const row=node('details',null,node('summary',file.name));row.open=true;results.append(row);
    try{
     if(!/\.docx?$/i.test(file.name))throw Error('Выберите акт в формате DOC или DOCX.');
     if(file.size>2*1024*1024)throw Error(stateErrors.INPUT_TOO_LARGE);
     const bytes=await readFileAsBase64(file);
     const data=await request(previewUrl,'POST',{name:file.name,file:bytes},organizationId);
     if(!drop.isConnected)return;
     const mimeType=/\.docx$/i.test(file.name)?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'application/msword';
     const stored=await request(storeUrl,'POST',{file:bytes,fileName:file.name,mimeType},organizationId);
     const original={id:stored.original.documentId,version:stored.original.version,name:stored.original.fileName};
     const editor=node('textarea');editor.rows=8;editor.cols=40;
     editor.value=[...data.paragraphs,...data.rows.map(cells=>cells.join('\t'))].join('\n');
     row.append(link('Скачать сохранённый оригинал',fileUrl(original)),
      node('p','Распознанная масса сырья: '+data.acceptedKg+' кг. Масса продукции: '+data.productKg+' кг.'),
      ...(data.warnings??[]).map(warning=>node('p',warning)),
      node('label','Распознанные реквизиты и строки для сверки',editor),
      node('p','Проверьте реквизиты, площадки и строки. Распознавание не подтверждает акт и не добавляет массу к зачёту.'),
      button('Открыть форму проверки акта',async()=>{
       if(!drop.isConnected)return;
       reviewedActTransfer={organizationId,year:current.year,original,fields:data.fields,structuredRows:data.structuredRows,reviewText:editor.value};
       specializedModes.set('Утилизация','Ручной ввод');
       await load().catch(showError);
      }));
    }catch(error){row.append(node('p',error.message));}
   }
  }finally{running=false;drawQueue();}
 }
 return panel;
}
function specializedOverview(scope,operations){
 const card=(title,value)=>styled('article','mx-card',null,node('p',title),node('strong',value));
 const grid=(...cards)=>styled('div','mx-grid',null,...cards);
 const active=operations.filter(op=>!op.archived);
 const packaging=supplyPackaging;
 const sum=rows=>sumKg(rows.map(row=>row.quantity));
 if(scope==='supply'){
  const total=card('Всего операций',String(active.filter(op=>!op.packagingParentId).length));
  total.classList.add('mx-supply-total');
  const packed=new Set(active.map(op=>op.packagingParentId).filter(Boolean));
  const unknown=active.some(op=>!packaging(op)&&op.packagingStatus!=='none'&&!packed.has(op.id));
  const materials=active.filter(packaging);
  const overview=grid(total,card('Масса товаров',kg(sum(active.filter(op=>!packaging(op))))),
   card('Масса упаковки',unknown&&!materials.length?'Не указана':kg(sum(materials))));
  overview.classList.add('mx-supply-overview');
  const planned=active.filter(isPlannedSupply);
  const goods=planned.filter(op=>!packaging(op)),packs=planned.filter(packaging);
  const details=(target,lines)=>{if(lines.length)target.append(styled('details','mx-supply-stat-details',null,node('summary','Подробности'),...lines.map(line=>node('small',line))));};
  details(overview.children[1],goods.length?['Из них запланировано: '+kg(sum(goods))+'.']:[]);
  if(unknown)overview.children[2].append(node('small','Есть операции без сведений об упаковке.'));
  details(overview.children[2],[...(packs.length?['Из них запланировано: '+kg(sum(packs))+'.']:[]),
   ...(unknown?['Масса упаковки учитывает только указанные сведения. Неуказанная масса не считается нулевой.']:[])]);
  overview.append(styled('small','mx-supply-overview-note','Все активные поставки за выбранный год, включая запланированные. Обзор отражает текущий учёт для расчёта.'));
  return overview;
 }
 if(scope==='payment'){
  const approved=new Set(current.confirmedPaymentIds??[]);
  const money=rows=>exactPaymentRubles(rows.reduce((total,row)=>total+paymentKopecks(row.quantity),0n));
  const total=card('Всего внесено платежей',money(active));
  total.style.gridColumn='1 / -1';
  return grid(total,styled('article','mx-card mx-registry-confirmed',null,node('p','Сопоставлено с платёжным источником'),node('strong',money(active.filter(op=>approved.has(op.id))))),
   card('Внесено в учёт без сверки',money(active.filter(op=>!approved.has(op.id)))));
 }
 if(scope==='export'){
  const kind=op=>current.exportCategories?.[op.id]??op.exportKind;
  const cardFor=(label,key)=>{
   const rows=active.filter(op=>kind(op)===key);
   const total=sum(rows);
   const confirmed=sumKg(rows.map(row=>String(current.verifiedExports?.[row.id]?.kg??'0')));
   return styled('article','mx-card',null,node('h3',label),node('p','Всего вывезено'),node('strong',kg(total)),
    node('hr'),node('p','Прошло проверку'),styled('strong','mx-registry-confirmed',kg(confirmed)),
    node('p','Требует проверки'),node('strong',kg(decimalUnits(exactKgUnits(total)-exactKgUnits(confirmed)))));
  };
  return node('div',null,grid(cardFor('Товары','goods'),cardFor('Упаковка','packaging')),
   node('p','Строки без категории: '+active.filter(op=>!kind(op)).length+'. Наличие документа не подтверждает вычет.'));
 }
 const technical=card('По техническим версиям актов','Загрузка…');
 const value=technical.querySelector('strong');
 request(endpoint('act-intake',{rollup:1})).then(({count,technicalKg})=>{
  value.textContent=kg(technicalKg);
  technical.append(node('p',count?'Актов на документальной проверке: '+count+'.':'Сохранённых технических актов нет.'));
 }).catch(error=>{value.textContent=error.message;});
 return grid(technical,card('Масса по журналу',kg(sum(active))),
  card('Допущено расчётом',kg(current.calculation.recycledKg)));
}
function openActMode(mode,draft=null){
 reviewedActTransfer=draft?{...draft,organizationId:current.profile.id,year:current.year}:null;
 specializedModes.set('Утилизация',mode);
 render();
}
function actRegistry(){
 const dashboard=styled('div','mx-grid mx-utilization-overview'), list=node('div'),paging=styled('div','mx-pills');
 const pending=node('p','Загружаем реестр актов…');
 const actions=styled('div','mx-pills'), archiveActions=styled('div','mx-pills'), archiveList=node('div');
 const archiveTitle=compactArchiveSummary('Архив удалённых актов');
 const archive=styled('details','mx-accounting-archive mx-nom-archive',null,archiveTitle,archiveActions,archiveList);
 const selected=new Set();
 let archived=[], busy=false;

 const query=node('input');query.type='search';query.placeholder='Поиск по номеру акта, утилизатору или ИНН';
 query.setAttribute('aria-label',query.placeholder);
 const method=selectField('actMethodFilter',[['','Все акты'],['own','С использованием собственной инфраструктуры'],['contract','Путём заключения договора с утилизатором']]);
 method.setAttribute('aria-label','Способ самостоятельной утилизации');
 query.maxLength=150;
 const group=selectField('actGroupFilter',[['','Все группы'],...Array.from({length:52},(_,i)=>[String(i+1),'Группа № '+(i+1)])]);
 group.setAttribute('aria-label','Группа РОП');
 const from=documentDate('Дата акта с','actFrom','',false),to=documentDate('Дата акта по','actTo','',false);
 const filters=node('details',null,node('summary','Дополнительные фильтры'),group,styled('div','mx-grid',null,from,to));
 const section=node('section',null,dashboard,styled('div','mx-pills',null,
  button('＋ Добавить акт',()=>openActMode('Ручной ввод')),button('Загрузить акты',()=>openActMode('Загрузка актов'))),
  styled('div','mx-registry-filters',null,query,method),filters,pending,actions,list,paging,archive);
 const recent=endpoint('act-intake',{register:1}),totals=endpoint('act-intake',{rollup:1});
 let offset=0, items=[],more=false;
 const kilograms=new Intl.NumberFormat('ru-RU',{minimumFractionDigits:3,maximumFractionDigits:3});
 request(totals).then(data=>{
  if(!section.isConnected)return;
  archiveTitle.querySelector('span').textContent='Архив удалённых актов ('+data.archivedCount+')';
  for(const [label,value] of [['Всего актов',data.count],['Масса по актам',kilograms.format(data.technicalKg)+' кг'],
   ['Требует проверки',kilograms.format(data.technicalKg)+' кг'],['Допущено к расчёту','0,000 кг']])
   dashboard.append(styled('article','mx-card',null,node('p',label),node('strong',String(value))));
 }).catch(error=>{if(section.isConnected)dashboard.textContent=error.message;});
 async function change(action,rows){
  if(busy||!rows.length)return;
  if(!await registryConfirm(action,(action==='archive'?'Перенести в архив':'Восстановить')+' актов: '+rows.length+'?'))return;
  busy=true;
  const organizationId=current.profile.id,year=current.year;
  try{
   await request(endpoint('act-intake'),'PUT',{action,items:rows.map(({id,version})=>({id,version}))},organizationId);
   if(section.isConnected&&organizationId===current.profile.id&&year===current.year){
    await load();
    status.textContent='Обработано актов: '+rows.length+'.';
   }
  }catch(error){if(section.isConnected)showError(error);}
  finally{busy=false;}
 }
 function choices(rows,target,isArchive){
  if(isArchive){
   compactRegistrySelection(target,rows,selected,draw,'Выбрать архивные акты',marked=>{
    const restore=button('Восстановить выбранные акты',()=>change('restore',marked));restore.classList.add('mx-nom-restore');return [restore];
   });
   return;
  }
  const marked=rows.filter(item=>selected.has(item.id));
  const all=node('input');all.type='checkbox';all.disabled=!rows.length;
  all.checked=rows.length>0&&marked.length===rows.length;
  all.indeterminate=marked.length>0&&marked.length<rows.length;
  all.addEventListener('change',()=>{for(const item of rows)if(all.checked)selected.add(item.id);else selected.delete(item.id);draw();});
  target.replaceChildren(node('label',null,all,isArchive?'Выбрать архивные акты':'Выбрать все акты'),node('span','Выбрано: '+marked.length),
   ...(marked.length?[button(isArchive?'Восстановить выбранные акты':'Архивировать выбранные акты',
    ()=>change(isArchive?'restore':'archive',marked)),button('Снять выбор',()=>{for(const item of rows)selected.delete(item.id);draw();})]:[]));
 }
 function draw(){
  const matches=items;
  const card=(item,isArchive)=>{
   const {id,version,snapshot}=item;
   const check=node('input');check.type='checkbox';check.checked=selected.has(id);
   check.setAttribute('aria-label','Выбрать акт '+snapshot.act.actNumber);
   check.addEventListener('change',()=>{if(check.checked)selected.add(id);else selected.delete(id);
    choices(matches,actions,false);choices(archived,archiveActions,true);});

   const {act,original,contract,registry}=snapshot;
   const grams=act.sites.flatMap(site=>site.rows).reduce((sum,row)=>sum+actMassMicros(row.acceptedKg),0n);
   const detail=node('details',null,node('summary',null,node('strong','Акт № '+act.actNumber),
    node('small',act.actDate.split('-').reverse().join('.')+' · '+act.executorIdentity),
    node('small',actMassLabel(grams)+(isArchive?' · В архиве':' · Требуется проверка'))),
    node('p','ИНН '+act.executorInn+' · '+act.periodStart+' — '+act.periodEnd+' · версия '+version),
    node('p',act.ownInfrastructure?'С использованием собственной инфраструктуры':'Договор № '+act.contractNumber),
    node('p',registry?.status==='STAGING_EVIDENCE_MATCH'?'Сведения реестра сопоставлены.':'Реестровые сведения не подтверждены.'),
    ...act.sites.map(site=>node('div',null,node('strong',site.siteAddress),table(
     ['Отходы / вторсырьё','Код','Группа','Принято, кг','Продукция','Выпущено, кг'],
     site.rows.map(row=>[row.inputName,row.inputCode,String(row.ropGroup),row.acceptedKg,row.productName,row.productKg])))),
    styled('div','mx-pills',null,actDraftPreview({id,version},'Предпросмотр акта'),
     ...(original?[link('Скачать оригинал',fileUrl({id:original.documentId,version:original.version}))]:[]),
     ...(isArchive?[documentRegistryIcon('Восстановить акт','restore',()=>change('restore',[item]))]:[
      documentRegistryIcon('Изменить акт','pencil',()=>openActMode('Ручной ввод',{fields:act,sites:act.sites,contract,
       original:original?{id:original.documentId,version:original.version,name:original.fileName}:null})),
      documentRegistryIcon('Архивировать акт','trash',()=>change('archive',[item]))])));
   if(isArchive){const restore=detail.querySelector('button[aria-label="Восстановить акт"]');return compactRegistryCard('mx-act-register-card',check,detail,[restore]);}
   return styled('article','mx-card mx-act-register-card',null,check,detail);
  };
  choices(matches,actions,false);
  choices(archived,archiveActions,true);
  actions.hidden=!matches.length;
  list.replaceChildren(...matches.map(item=>card(item,false)));
  archiveList.replaceChildren(...(archived.length?archived.map(item=>card(item,true)):[node('p','Нет архивных актов.')]));
  if(!matches.length)list.append(styled('div','mx-utilization-empty',null,journalReferenceIcon('file'),node('strong',query.value||method.value||group.value||from.querySelector('input').value||to.querySelector('input').value?'По заданным условиям актов нет.':'Нет сохранённых актов'),node('small','Добавьте акт вручную или загрузите Word.')));
  paging.replaceChildren(...(offset?[button('Предыдущие акты',()=>loadPage(offset-100))]:[]),
   ...(more?[button('Следующие акты',()=>loadPage(offset+100))]:[]));
 }
 let generation=0,filterTimer;
 async function loadPage(next){
  const expected=++generation;
  items=[];more=false;actions.replaceChildren();list.replaceChildren();
  pending.textContent='Загружаем реестр актов…';
  paging.replaceChildren();
  try{
   const params=new URLSearchParams({offset:String(next),q:query.value,method:method.value,group:group.value,
    from:from.querySelector('input').value,to:to.querySelector('input').value});
   if(params.get('from')&&params.get('to')&&params.get('from')>params.get('to')){
    pending.textContent='Дата начала периода позже даты окончания. Проверьте даты акта.';
    return;
   }
   const data=await request(recent+'&'+params);
   if(!section.isConnected||expected!==generation)return;
   items=data.drafts;more=data.hasMore;offset=next;pending.textContent='';draw();
  }catch(error){if(section.isConnected&&expected===generation)pending.textContent=error.message;}
 }
 let archiveOffset=0,archiveGeneration=0;
 const archivePaging=styled('div','mx-pills');
 archive.append(archivePaging);
 async function loadArchive(next){
  const expected=++archiveGeneration;
  try{
   const data=await request(recent+'&archived=1&offset='+next);
   if(!section.isConnected||expected!==archiveGeneration)return;
   archived=data.drafts;archiveOffset=next;draw();
   archivePaging.replaceChildren(...(archiveOffset?[button('Предыдущие архивные акты',()=>loadArchive(archiveOffset-100))]:[]),
    ...(data.hasMore?[button('Следующие архивные акты',()=>loadArchive(archiveOffset+100))]:[]));
  }catch(error){if(section.isConnected&&expected===archiveGeneration)archiveList.textContent=error.message;}
 }
 archive.addEventListener('toggle',()=>{if(archive.open)void loadArchive(0);});
 for(const control of [query,method,group,from,to])control.addEventListener('input',()=>{
  clearTimeout(filterTimer);
  ++generation;
  actions.replaceChildren();list.replaceChildren();paging.replaceChildren();items=[];more=false;
  pending.textContent='Загружаем реестр актов…';
  filterTimer=setTimeout(()=>{if(section.isConnected)void loadPage(0);},180);
 });
 void loadPage(0);
 return section;
}
function recyclingObligations(){
 const ratio=value=>Number(value.numerator)/Number(value.denominator);
 const kilos=new Intl.NumberFormat('ru-RU',{minimumFractionDigits:3,maximumFractionDigits:3});
 const groups=new Map();
 for(const row of current.calculation.positions??[]){
  const group=groups.get(row.group)??[0,0,0];
  group[0]+=ratio(row.requiredKg);group[1]+=ratio(row.creditedKg);group[2]+=ratio(row.remainingKg);
  groups.set(row.group,group);
 }
 const content=styled('div','mx-grid mx-act-obligation-grid');
 const description='Контролируйте исполнение обязательств по каждой группе товаров и упаковки. Необходимая масса поступает из расчёта MIRLEX, зачтённая — из проверенных актов утилизации.';
 const status=node('p',groups.size?'Загружаем сведения по актам…':'Нет рассчитанных обязательств по группам за выбранный год.');
 if(groups.size)request(endpoint('act-intake',{rollup:1})).then(data=>{
  if(!content.isConnected)return;
  status.textContent='';
  const technical=new Map(data.groups.map(group=>[group.group,group.kg]));
  for(const [group,[required,credited,remaining]] of [...groups].sort(([a],[b])=>a-b)){
   const mass=(label,value)=>node('p',label+' · '+kilos.format(value)+' кг');
   const byAct=technical.get(group)??0;
   content.append(styled('article','mx-card',null,node('h4','Группа № '+group),
    mass('Необходимо утилизировать',required),mass('Масса по сохранённым актам',byAct),
    mass('Масса актов на проверке',byAct),mass('Зачтено в расчёте',credited),mass('Осталось',remaining),
    ...(credited>required?[mass('Превышение',credited-required)]:[]),
    required?node('p','Исполнение · '+numbers.format(credited/required*100)+' %'):node('p','Исполнение · —'),
    progress(credited,required),node('small','Основание · ПП РФ № 2414 и применимый норматив выбранного года.')));
  }
 }).catch(error=>{if(status.isConnected)status.textContent=error.message;});
 return node('section',null,node('h4','Контроль обязательств'),node('p',description),status,content);
}
const accountingTypes={'Поставки':['production','packaging','eaeu','nonEaeu'],'Экспорт':['export'],'Вторсырьё':['secondary'],
  'Утилизация':['recycling'],'Платежи':['payment']};
function workingAccounting({profile,state},children,supplyImport){
 if(!state.visited){
  const missing=Object.keys(organizationErrors(profile)).map(key=>organizationFields[key].label);
  if(!profile.activities.length)missing.push('Вид деятельности');
  return [...children,node('p','Сначала сохраните организацию. Проверьте реквизиты: '+missing.join(', ')+'.'),
   button('Перейти к организации',()=>navigate('organization'))];
 }
 if(accountSection==='Номенклатура')return [...children,...nomenclature()];
 if(accountSection==='Документы'){
  const content=documentTab==='Договоры'?[contractDocuments()]:primaryDocuments()[documentTab];
  const modes=pills('Подразделы документов',['Загрузка','Реестр документов','Договоры'],documentTab,value=>{documentTab=value;});
  const count=styled('span','mx-doc-count',' ('+registryDocuments().filter(item=>!item.archived).length+')');
  count.setAttribute('aria-hidden','true');
  modes.children[1].append(count);
  return [...children,styled('div','mx-docs-heading',null,node('h3','Документы'),
   node('p','Единое хранилище документов, подтверждающих сведения учёта и исполнение обязательств по РОП. Загружайте документы один раз и используйте их при заполнении журнала, расчёте и подготовке отчётности.')),
   modes,
   ...content];
 }
 const specialized=specializedAccounts[accountSection];
 const ownTypes=accountingTypes[accountSection];
 const scoped=state.operations.filter(op=>ownTypes?.includes(op.type));
 const mode=specialized&&(specializedModes.get(accountSection)??specialized.modes?.[0]);
 const filters=specialized?(specializedFilters.get(accountSection)??{query:'',type:'',from:'',to:'',archive:false,order:specialized.scope==='supply'?'asc':'desc'}):journalFilters;
 if(specialized){
  specializedFilters.set(accountSection,filters);
  const compactRegistry=['payment','export'].includes(specialized.scope);
  children.push(...(compactRegistry||['supply','recycling'].includes(specialized.scope)?[node('h3',accountSection)]:[]),node('p',specialized.description));
  if(!compactRegistry&&specialized.scope!=='recycling')children.push(specializedOverview(specialized.scope,scoped));
  if(specialized.modes){
   const registry=specialized.modes[0];
   const counted=['payment','export'].includes(specialized.scope)?
    registry+' ('+scoped.filter(op=>!op.archived).length+')':registry;
   const labels=compactRegistry?[...specialized.modes.slice(1),counted]:
    specialized.scope==='recycling'?['Ручной ввод','Загрузка актов',counted,'Контроль обязательств']:[counted,...specialized.modes.slice(1)];
   const modeNav=pills('Режим работы',labels,mode===registry?counted:mode,
    value=>specializedModes.set(accountSection,value===counted?registry:value));
   children.push(modeNav);
   if(specialized.scope==='recycling'){
    const registryButton=[...modeNav.querySelectorAll('button')].find(button=>button.textContent===registry);
    if(registryButton)request(endpoint('act-intake',{rollup:1})).then(data=>{
     if(registryButton.isConnected)registryButton.textContent=registry+' ('+data.count+')';
    }).catch(()=>{});
   }
  }
  if(compactRegistry&&mode===specialized.modes[0])children.push(specializedOverview(specialized.scope,scoped));
  if(specialized.scope==='recycling'&&mode==='Ручной ввод'){
   const transfer=reviewedActTransfer?.organizationId===profile.id&&reviewedActTransfer.year===current.year?reviewedActTransfer:null;
   const source=node('textarea');source.rows=6;source.value=transfer?.reviewText??'';
   return [...children,...(transfer?.reviewText?[node('label','Распознанные строки для сверки с оригиналом',source)]:[]),
    ...workingAct(transfer??undefined,{manual:true})];
  }
  if(specialized.scope==='recycling'&&mode===specialized.modes[0])children.push(actRegistry());

  if(mode==='Загрузка актов')return [...children,actWordUpload()];
  if(mode==='Загрузка документов')return [...children,...specializedPrimaryUpload()];
  if(mode==='Импорт Excel')return [...children,journalImport(specialized.scope)];
  if(mode==='Контроль обязательств')return [...children,recyclingObligations()];
 }
 const interactive=accountSection==='Журнал'||Boolean(specialized);
 const allowed=[...profile.activities,...profile.flags,'payment'].filter(key=>accountSection==='Журнал'||accountingTypes[accountSection]?.includes(key)).filter(key=>accountSection!=='Журнал'||profile.activities.length>0);
 const paymentRegistry=specialized?.scope==='payment';
 const exportRegistry=specialized?.scope==='export';
 const supplyRegistry=specialized?.scope==='supply';
 const confirmedPayments=paymentRegistry?new Set(current.confirmedPaymentIds??[]):null;
 if((paymentRegistry||exportRegistry)&&mode==='Ручной ввод'){
  const cancel=()=>{
   specializedModes.delete(accountSection);
   render();
  };
  return [...children,...(allowed.length?[operationEditor(null,allowed,cancel)]:
   [node('p','Укажите соответствующий вид деятельности или признак в разделе «Организация».')])];
 }
 let paymentExportIds=[];
 const exportPayments=!specialized||paymentRegistry||supplyRegistry?button(specialized?'Экспорт Excel':'Скачать Excel',async()=>{
  if(!paymentExportIds.length)return;
  exportPayments.disabled=true;
  const reportYear=current.year;
  try{
   const response=await fetch(specialized?endpoint('specialized-ledger',{scope:specialized.scope}):endpoint('accounting-export',{register:'journal'}),{
    method:'POST',headers:mutationHeaders(),body:JSON.stringify({ids:paymentExportIds})
   });
   if(!response.ok)throw Error('Не удалось выгрузить выбранные записи.');
   const url=URL.createObjectURL(await response.blob());
   const download=node('a');
   download.href=url;
   download.download='mirlex-'+(specialized?.scope??'journal')+'-'+reportYear+'.xlsx';
   download.click();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(error){showError(error);}
  finally{exportPayments.disabled=!paymentExportIds.length;}
 }):null;
 const hasSeparateArchive=paymentRegistry||exportRegistry||supplyRegistry;
 const archivedRows=scoped.filter(op=>op.archived&&!op.archiveCleared);
 const archiveList=node('div'),archiveBulk=styled('div','mx-pills');
 const archive=hasSeparateArchive?styled('details','mx-accounting-archive mx-nom-archive',null,compactArchiveSummary(
  (paymentRegistry?'Архив удалённых платежей':'Архив удалённых операций')+' ('+archivedRows.length+')'),archiveBulk,archiveList):null;
 if(archive){
  archive.open=Boolean(filters.archiveOpen);
  archive.addEventListener('toggle',()=>{filters.archiveOpen=archive.open;});
 }
 const editor=node('div'),list=node('div');
 const selection=new Set();
 const openEntries=new Set();
 const bulk=styled('div','mx-pills');
 const countLabel=node('span'),pages=styled('div','mx-pills');
 const supplyCount=node('span');supplyCount.setAttribute('role','status');
 let supplyReset;
 const journalView=accountSection==='Журнал'&&!specialized;
 if(journalView){
  bulk.classList.add('mx-journal-sticky');
  const scope=profile.id+':'+current.year;
  if(scope!==journalFilterScope){
   for(const key of Object.keys(filters))delete filters[key];
   Object.assign(filters,emptyJournalFilters());journalFilterScope=scope;
  }
 }
 const supplyById=new Map(supplyRegistry?scoped.map(item=>[item.id,item]):[]);
 const supplyChildren=new Map();
 for(const item of supplyById.values()){
  if(!item.packagingParentId)continue;
  const children=supplyChildren.get(item.packagingParentId)??[];
  children.push(item);
  supplyChildren.set(item.packagingParentId,children);
 }
 // Keep the journal rows intact, but count and display a supply once.
 function supplyRoots(rows){
  if(!supplyRegistry)return rows;
  const ids=new Set(rows.map(item=>item.id));
  return rows.filter(item=>!ids.has(item.packagingParentId));
 }
 const archivedSupplies=supplyRegistry?supplyRoots(archivedRows):[];
 if(supplyRegistry){
  archive.classList.add('mx-supply-archive');
  archiveBulk.classList.add('mx-supply-selection');
  archive.firstElementChild.querySelector('span').textContent='Архив удалённых операций ('+archivedSupplies.length+')';
 }
 function supplyGroupIds(ids,archived,includeParents=false){
  const result=new Set(ids);
  for(const id of result){
   const item=supplyById.get(id);
   for(const child of supplyChildren.get(id)??[])
    if(Boolean(child.archived)===archived)result.add(child.id);
   if(includeParents&&item?.packagingParentId&&supplyById.get(item.packagingParentId)?.archived)
    result.add(item.packagingParentId);
  }
  return [...result];
 }
 async function confirmStatus(action,ids){
  if(journalView&&!discardJournalDraft())return;
  const restoring=action==='restore',clearing=action==='clear',hiding=action==='hide-archived';
  if(supplyRegistry&&!clearing)ids=supplyGroupIds(ids,restoring||hiding,restoring);
  const count=clearing?state.operations.filter(op=>!op.archived).length:
   supplyRegistry?supplyRoots(ids.map(id=>supplyById.get(id))).length:ids.length;
  const message=hiding?'Удалить из архива за '+current.year+' год? Количество операций: '+count+'. Записи и связанные документы останутся в истории журнала.':supplyRegistry?
   (restoring?'Восстановить поставки за ':'Перенести в архив поставки за ')+current.year+' год? Количество операций: '+count+
   (restoring?'. Связанная упаковка вернётся в учёт.':'. Операции и связанная упаковка будут исключены из активного учёта и связанных показателей. Их можно восстановить из архива.'):
   (restoring?'Вернуть в расчёт':'Перенести в архив')+' '+count+' операций за '+current.year+' год?';
  if(!await registryConfirm(action,message))return;
  try{
   const token=++loading;
   const updated=await request(endpoint('journal-status'),'PUT',{version:state.version,action,...(clearing?{}:{ids})});
   if(token!==loading)return;
   current=updated;
   if(restoring)filters.archive=false;
   render();
   status.textContent=(hiding?'Удалено из архива: ':restoring?'Восстановлено операций: ':'Перенесено в архив: ')+count+'.';
  }catch(error){showError(error);}
 }
 function editSelectedRequisites(entries){
  if(supplyRegistry)list.before(editor);
  const type=selectField('primaryDocumentType',journalDocumentTypes);
  const date=journalDate('Дата документа','primaryDocumentDate','',false);
  const save=node('button','Применить к выбранным');save.type='submit';
  const form=node('form',null,node('h3','Реквизиты выбранных операций'),
   node('p','Записей: '+entries.length+'. Пустые поля сохраняют прежние значения.'),
   node('label','Вид документа',type),date,save,button('Отмена',()=>editor.replaceChildren()));
  form.addEventListener('submit',async event=>{
   event.preventDefault();
   const values=Object.fromEntries(new FormData(form));
   if(!values.primaryDocumentType&&!values.primaryDocumentDate){status.textContent='Укажите вид или дату документа.';return;}
   save.disabled=true;
   try{
    const token=++loading;
    const updated=await request(endpoint('journal-status'),'PUT',{version:state.version,action:'edit-requisites',
     ids:entries.map(entry=>entry.id),...values});
    if(token!==loading)return;
    current=updated;render();
    status.textContent='Реквизиты обновлены: '+entries.length+'.';
   }catch(error){showError(error);}
   finally{save.disabled=false;}
  });
  editor.replaceChildren(form);
  type.focus();
 }
 function drawBulk(entries,target=bulk){
  if(hasSeparateArchive){
   const inArchive=target===archiveBulk;
   compactRegistrySelection(target,entries,selection,draw,inArchive?'Выбрать все архивные записи':supplyRegistry?'Выбрать все':'Выбрать видимые операции',matches=>{
    const ids=matches.map(item=>item.id);
    const marked=button(inArchive?'Восстановить выбранные':'Архивировать выбранные',()=>confirmStatus(inArchive?'restore':'archive',ids));
    marked.classList.add(inArchive?'mx-nom-restore':'mx-nom-remove');
    const remove=button('Удалить выбранные из архива',()=>confirmStatus('hide-archived',ids));remove.classList.add('mx-nom-remove');
    return [...(supplyRegistry&&!inArchive?[button('Редактировать выбранные',()=>editSelectedRequisites(matches))]:[]),marked,...(inArchive?[remove]:[])];
   },inArchive?button('Очистить архив',()=>confirmStatus('hide-archived',entries.map(item=>item.id))):undefined);
   return;
  }
  const selected=entries.filter(op=>selection.has(op.id));
  const active=selected.filter(op=>!op.archived), archived=selected.filter(op=>op.archived);
  const selectVisible=node('input');selectVisible.type='checkbox';
  selectVisible.checked=entries.length>0&&selected.length===entries.length;
  selectVisible.indeterminate=selected.length>0&&selected.length<entries.length;
  selectVisible.disabled=!entries.length;
  selectVisible.addEventListener('change',()=>{
   for(const op of entries)if(selectVisible.checked)selection.add(op.id);else selection.delete(op.id);
   draw();
  });
  target.replaceChildren(node('label',null,selectVisible,target===archiveBulk?'Выбрать все архивные записи':supplyRegistry?'Выбрать все':journalView?'Выбрать все найденные':'Выбрать видимые операции'),
   node('span','Выбрано: '+selected.length),
   ...((hasSeparateArchive||!specialized)&&selected.length?[button('Снять выбор',()=>{for(const entry of entries)selection.delete(entry.id);draw();})]:[]),
   ...(supplyRegistry&&active.length?[button('Редактировать выбранные',()=>editSelectedRequisites(active))]:[]),
   ...(active.length?[button('Архивировать выбранные',()=>confirmStatus('archive',active.map(op=>op.id)))]:[]),
   ...(archived.length?[button('Восстановить выбранные',()=>confirmStatus('restore',archived.map(op=>op.id)))]:[]),
   ...(target===archiveBulk&&archived.length?[button('Удалить выбранные из архива',()=>confirmStatus('hide-archived',archived.map(op=>op.id)))]:[]),
   ...(target===archiveBulk&&entries.length&&!selected.length?[button('Очистить архив',()=>confirmStatus('hide-archived',entries.map(op=>op.id)))]:[]));
 }
 const add=button(paymentRegistry?'＋ Добавить платёж':exportRegistry||supplyRegistry?'＋ Добавить операцию':'＋ Добавить',()=>{
  if(supplyRegistry)list.before(editor);
  editor.replaceChildren(operationEditor(null,allowed,()=>{editor.replaceChildren();add.focus();}));
  editor.querySelector('select').focus();
 });
 add.className='mx-dark';
 add.disabled=!allowed.length;
 if(journalView){
  children.push(node('h3','Сводный журнал'),styled('p','mx-journal-description','Все данные о производстве, импорте, утилизации, вывозе товаров и упаковки, а также уплате экологического сбора за выбранный отчётный период. Здесь можно просматривать, добавлять, редактировать и удалять записи учёта'));
  const switchTo=tab=>{if(discardJournalDraft())showJournal(tab);};
  const create=button('Добавить запись',()=>switchTo('manual'));
  create.className='mx-dark';
  const upload=button('Загрузить Excel',()=>switchTo('import'));
  const back=button('К записям',()=>switchTo('saved'));
  if(!journalSourceSelection)children.push(styled('div','mx-pills mx-journal-tools',null,
   ...(journalTab==='saved'?[create,upload,exportPayments]:journalTab==='manual'?[upload]:[back,create])));
  if(journalTab==='import')return [...children,journalImport()];
  if(journalTab==='manual')return [...children,...(allowed.length?
   [operationEditor(null,allowed,()=>showJournal())]:(()=>{const empty=selectField('type',[['','Выберите виды деятельности']]);empty.disabled=true;return [styled('div','mx-card',null,node('label','Вид операции',empty,node('small','Доступные операции определяются видами деятельности, указанными в разделе «Организация».')))];})())];
 }else if(!hasSeparateArchive)children.push(styled('div','mx-line',null,node('h3',specialized?.scope==='recycling'?'Операции журнала':accountSection),add),
  node('p',{Поставки:'Учитывайте выпуск продукции и поставки товаров и упаковки.',Экспорт:'Учитывайте вывоз и его подтверждающие документы.',
   Вторсырьё:'Ведите записи об использовании вторичного сырья.',Утилизация:'Связывайте операции с документами об утилизации.',
   Платежи:'Учитывайте платежи экологического сбора.'}[accountSection]));

 const sourceIds=accountSection==='Журнал'&&journalSourceSelection?.organizationId===profile.id&&
  journalSourceSelection.year===current.year?journalSourceSelection.ids:null;
 const linkedFields=journalView||supplyRegistry||exportRegistry?documentSearchIndex(current.documents,registryDocuments()):null;
 const supplyContracts=new Map(supplyRegistry?current.contracts.map(row=>[row.id+':'+row.version,row.snapshot]):[]);
 const supplyContract=item=>item.contract&&supplyContracts.get(item.contract.id+':'+item.contract.version);
 const nomenclatureArticles=new Map((current.nomenclature??[]).map(item=>[JSON.stringify([item.type,item.code,item.name]),item.article]));
 let supplyOptions;
 const draw=()=>{
  const query=registrySearchText(filters.query);
  const matches=item=>matchesRegistryQuery(item,query,specialized?.scope,linkedFields,nomenclatureArticles);
  const supplyMatch=item=>{
   if(filters.type&&filters.type!==item.type||filters.from&&item.date<filters.from||filters.to&&item.date>filters.to||
    filters.ropStatus&&item.ropStatus!==filters.ropStatus)return false;
   if(matches(item))return true;
   const contract=supplyContract(item);
   return contract&&[contract.number,contract.partyName,contract.date,contract.date?.split('-').reverse().join('.')]
    .some(field=>registrySearchText(field).includes(query));
  };
  const matchesSupplyGroup=item=>!supplyById.has(item.packagingParentId)&&
   (supplyMatch(item)||supplyChildren.get(item.id)?.some(child=>!child.archived&&supplyMatch(child)));
  const entries=state.operations.filter(item=>sourceIds?sourceIds.has(item.id):
   (!journalView||filters.to!=='invalid'&&journalMatches(item,filters,current.journalRop?.[item.id],linkedFields))&&
   (accountSection==='Журнал'||accountingTypes[accountSection]?.includes(item.type))&&
   (!interactive||(supplyRegistry?matchesSupplyGroup(item):(!filters.type||filters.type===item.type)&&
    (!filters.from||item.date>=filters.from)&&(!filters.to||item.date<=filters.to)&&
    (!filters.paymentStatus||(filters.paymentStatus==='confirmed')===confirmedPayments?.has(item.id))&&matches(item)))&&

   (!item.archived||!hasSeparateArchive&&interactive&&filters.archive)).sort((a,b)=>filters.order==='asc'?a.date.localeCompare(b.date):b.date.localeCompare(a.date));
  let visible=entries;
  if(supplyRegistry)supplyCount.textContent='Найдено: '+entries.length+' из '+supplyRoots(scoped.filter(op=>!op.archived)).length;
  if(journalView&&!sourceIds){
   const last=Math.max(0,Math.ceil(entries.length/50)-1);
   filters.page=Math.min(filters.page,last);
   visible=entries.slice(filters.page*50,filters.page*50+50);
   countLabel.textContent='Найдено: '+entries.length;
   pages.replaceChildren();
   if(last){
    const step=delta=>{filters.page+=delta;draw();bulk.scrollIntoView({block:'start'});};
    const prev=button('Назад',()=>step(-1)),next=button('Далее',()=>step(1));
    prev.disabled=!filters.page;next.disabled=filters.page===last;
    pages.append(prev,node('span',String(filters.page+1)+' / '+(last+1)),next);
   }
  }
  const archivedEntries=supplyRegistry?archivedSupplies:archive?archivedRows:[];
  if((journalView||supplyRegistry)&&list.contains(editor)||supplyRegistry&&archiveList.contains(editor))list.before(editor);
  list.replaceChildren();
  archiveList.replaceChildren();
  if(archive){
   drawBulk(archivedEntries,archiveBulk);
   if(!archivedEntries.length)archiveList.append(node('p','В архиве нет записей.'));
  }
  if(interactive&&!sourceIds)drawBulk(entries);
  if(exportPayments){
   const selected=entries.filter(item=>selection.has(item.id));
   paymentExportIds=(selected.length?selected:entries).map(item=>item.id);
   if(supplyRegistry)paymentExportIds=supplyGroupIds(paymentExportIds,false);
   exportPayments.disabled=!paymentExportIds.length;
   if(supplyRegistry)exportPayments.title=(selected.length?'Выгрузить выбранные операции: ':'Выгрузить по фильтру: ')+(selected.length||entries.length);
  }
  if(!allowed.length)list.append(node('p','Укажите соответствующий вид деятельности или признак в разделе «Организация».'));
  if(!entries.length)list.append(node('p',supplyRegistry?'Операций по выбранным условиям нет. Сбросьте фильтры, чтобы показать все поставки.':'Операций по выбранным условиям нет.'));
  const sources=new Map(state.operations.map(item=>[item.id,item]));
  const packages=new Map();
  for(const item of state.operations){
   if(!item.packagingParentId||item.archived)continue;
   const ids=packages.get(item.packagingParentId)??[];
   ids.push(item.id);packages.set(item.packagingParentId,ids);
  }
  for(const entry of [...visible,...archivedEntries]){
   const inArchive=Boolean(archive&&entry.archived);
   const target=inArchive?archiveList:list;
   const actions=styled('div','mx-pills');
   if(!entry.archived){
    const edit=button('Изменить',()=>{
     if(journalView&&!discardJournalDraft())return;
     if(journalView||supplyRegistry||paymentRegistry){(card.closest('.mx-registry-entry')??card).after(editor);editor.scrollIntoView({block:'nearest'});}
     editor.replaceChildren(operationEditor(entry,[...new Set([entry.type,...allowed])],()=>{editor.replaceChildren();edit.focus();}));
     editor.querySelector('select').focus();
    });
    actions.append(edit,button('Архивировать',async()=>{
     if(journalView&&!discardJournalDraft())return;
     if(supplyRegistry){void confirmStatus('archive',[entry.id]);return;}
     if(await registryConfirm('archive','Перенести в архив «'+entry.name+'»? Архивная операция исключается из новых расчётов.'))
      await saveOperation({id:entry.id,archive:true});
    }));
   }
   if(entry.archived){
    actions.append(button('Восстановить',()=>confirmStatus('restore',[entry.id])));
    if(hasSeparateArchive)actions.append(button('Удалить из архива',()=>confirmStatus('hide-archived',[entry.id])));
   }
   if(interactive&&!sourceIds){
    const checked=node('input');checked.type='checkbox';checked.checked=selection.has(entry.id);
    checked.addEventListener('change',()=>{
     if(checked.checked)selection.add(entry.id);else selection.delete(entry.id);
     if(hasSeparateArchive)draw();else {
      drawBulk(entries);
      if(journalView){
       const chosen=entries.filter(item=>selection.has(item.id));
       paymentExportIds=(chosen.length?chosen:entries).map(item=>item.id);
      }
     }
    });
    checked.setAttribute('aria-label','Выбрать '+entry.reference);
    actions.append(node('label',null,checked,'Выбрать '+entry.reference));
   }
   actions.append(button('История изменений',async()=>{
    try{
     if(journalView&&!discardJournalDraft())return;
     const {history}=await request(endpoint('operation-history',{id:entry.id}));
     if(!editor.isConnected)return;
     if(supplyRegistry){if(!card.isConnected)return;card.closest('.mx-registry-entry').after(editor);}
     else if(journalView)card.after(editor);
     const original=(id,version)=>current.documents.find(item=>item.id===id&&(!version||item.version===version));
     editor.replaceChildren(node('h3','История изменений'),table(['Версия','Операция','Дата записи','Количество','Документ','Статус'],
      history.map(({version,snapshot,created_at:created})=>{
       const file=original(snapshot.documentId,snapshot.documentVersion??1)??(snapshot.documentId?{id:snapshot.documentId,version:snapshot.documentVersion??1,name:'Исторический оригинал'}:undefined);
       const security=original(snapshot.securityOriginal?.id,snapshot.securityOriginal?.version);
       const reference=node('div',null,node('p',snapshot.reference),
        ...(snapshot.distinctOperationReason?[node('p','Причина самостоятельной операции · '+snapshot.distinctOperationReason)]:[]),
        ...(snapshot.sourceLine?[node('p','Строка '+snapshot.sourceLine)]:[]),
        ...(file?[link(file.name,fileUrl(file))]:[]),
        ...(security?[node('p',null,node('span','Обеспечение · '),link(security.name,fileUrl(security)))]:[]),
        ...(snapshot.recyclingAct?[actDraftPreview(snapshot.recyclingAct,'Технический акт · '+snapshot.recyclingAct.number)]:[]));
       return [String(version),operationLabels[snapshot.type],new Date(created).toLocaleString('ru-RU'),snapshot.quantity,
        reference,snapshot.archiveCleared?'Удалена из архива':snapshot.archived?'Архив':'Действующая'];
      })));
     if(journalView||supplyRegistry)editor.append(button('Закрыть историю',()=>{editor.replaceChildren();if(supplyRegistry)list.before(editor);}));
     if(supplyRegistry)editor.scrollIntoView({block:'nearest'});
    }catch(error){showError(error);}
   }));
   const document=current.documents.find(item=>item.id===entry.documentId&&item.version===(entry.documentVersion??1));
   const securityOriginal=current.documents.find(item=>item.id===entry.securityOriginal?.id&&item.version===entry.securityOriginal.version);
   const linked=sources.get(entry.sourceOperationId);
   const parent=sources.get(entry.packagingParentId);
   const childIds=supplyRegistry&&entry.archived?(supplyChildren.get(entry.id)??[]).filter(child=>child.archived).map(child=>child.id):packages.get(entry.id)??[];
   const childType=entry.type==='production'?'packaging':entry.type;
   if(!entry.archived&&entry.packagingStatus!=='none'&&
      (entry.type==='production'||['eaeu','nonEaeu'].includes(entry.type)&&/^\d{10}$/.test(entry.code))&&allowed.includes(childType)){
    actions.append(button('Добавить упаковку',()=>{
     editor.replaceChildren(operationEditor({type:childType,date:entry.date,reference:entry.reference,documentId:entry.documentId,documentVersion:entry.documentVersion,
      packagingParentId:entry.id},[childType],()=>editor.replaceChildren()));
     editor.querySelector('select').focus();
    }));
   }
   if(supplyRegistry){
    const materials=(supplyChildren.get(entry.id)??[]).filter(child=>Boolean(child.archived)===Boolean(entry.archived));
    if(materials.length)actions.append(styled('div','mx-supply-materials',null,node('strong','Упаковка'),
     ...materials.map(child=>node('p',[child.packagingMaterial?.name??child.name,
      child.packagingMaterial?.reference??child.packagingMark??child.code,
      child.actualMarkingRaw??child.actualMarking,kg(child.quantity)].filter(Boolean).join(' · ')))));
   }
   if(childIds.length)actions.append(button('Связанные строки упаковки ('+childIds.length+')',()=>openJournalSources(childIds)));

   const scope=current.operationScope?.[entry.id];
   const route=scope?.status==='APPLICABLE'?(scope.beforeRelease?
    'ПП № 750 · довыпускной порядок и годовая отчётность':'ПП № 750 · годовая отчётность'):
    scope?.status==='NOT_APPLICABLE'?'ПП № 750 · поставка вне эксперимента':'';
   const hasRelease=scope?.planned&&scope.beforeRelease&&(current.massReleaseChoices??[]).some(choice=>
    choice.date===entry.date&&choice.reference===entry.reference);
   const card=styled(hasSeparateArchive?'div':'article','mx-card',null,styled('div','mx-line',null,
    node('div',null,node('strong',operationLabels[entry.type]+' · '+entry.name),...(supplyRegistry?[]:[node('p',entry.date+' · '+entry.reference)]),...(entry.contract?[node('small','Договор · версия '+entry.contract.version)]:[])),
    node('strong',entry.type==='payment'?exactPaymentRubles(paymentKopecks(entry.quantity)):kg(entry.quantity))),
    ...(document?[link(document.name,fileUrl(document))]:[]),
    ...(supplyRegistry&&(parent?.importDate??entry.importDate)?[node('small','Фактическая дата ввоза · '+(parent?.importDate??entry.importDate).split('-').reverse().join('.'))]:[]),
    ...(entry.primaryDocumentType||entry.primaryDocumentDate?[node('small',[documentKindOptions().find(([value])=>value===entry.primaryDocumentType)?.[1],entry.primaryDocumentDate?.split('-').reverse().join('.')].filter(Boolean).join(' · '))]:[]),
    ...(entry.sourceLine&&(entry.type!=='payment'||entry.importedFromWorkbook)?[node('small',(entry.type==='payment'?'Строка исходной книги Excel':'Строка первичного документа')+' · '+entry.sourceLine)]:[]),
    ...(entry.distinctOperationReason?[node('p','Причина самостоятельной операции · '+entry.distinctOperationReason)]:[]),
    ...(entry.packagingGroup||entry.packagingMaterial?[node('p','Справочная группа материала '+(entry.packagingMaterial?.group??entry.packagingGroup)+' · справочная маркировка '+(entry.packagingMaterial?.reference??entry.packagingMark??entry.code)+
     ' · фактическая '+(entry.actualMarkingRaw??entry.actualMarking??'не указана'))]:[]),
    ...(parent?[button('Товарная позиция · '+parent.name,()=>openJournalSources([parent.id]))]:[]),
    ...(!entry.packagingGroup&&['production','eaeu','nonEaeu'].includes(entry.type)&&!childIds.length&&
      !entry.packagingMark&&!entry.code.includes('/')?[node('small',entry.packagingStatus==='none'?'Без упаковки':'Сведения об упаковке отсутствуют')]:[]),

    ...(securityOriginal?[node('p',null,node('span','Приложенный оригинал обеспечения · '),link(securityOriginal.name,fileUrl(securityOriginal)))]:[]),
    ...(entry.recyclingAct?[actDraftPreview(entry.recyclingAct,'Технический акт · '+entry.recyclingAct.number+' · версия '+entry.recyclingAct.version)]:[]),
    ...(specialized?[button('Открыть операцию в журнале',()=>openJournalSources([entry.id]))]:[]),
    ...(route&&!entry.archived?[node('small',route)]:[]),
    ...(hasRelease?[button('Открыть довыпускные формы',()=>{
     reportReleaseSelection={organizationId:profile.id,year:current.year,date:entry.date,reference:entry.reference};
     agency='Все';reportSection='Формы';openedReports.add('741');openedReports.add('750');navigate('reports');
    })]:[]),
    ...(linked?[button('Исходная операция · '+linked.reference+(linked.archived?' · архив':''),()=>openJournalSources([linked.id]))]:[]),
    ...(exportRegistry&&entry.destinationCountry?[node('small','Страна назначения: '+entry.destinationCountry)]:[]),
    ...(entry.archived?[node('small','Архивная операция')]:[]),actions);
   if(journalView){
    const heading=card.firstElementChild;
    const identity=heading.firstElementChild;
    const reference=identity.querySelector('p');
    const date=journalDisplayDate(entry.date);
    reference.textContent='Первичный документ · '+entry.reference;
    const info=styled('details','mx-entry-more',null,node('summary','Первичный документ и сведения'),
     reference,...identity.querySelectorAll('small'),...[...card.children].filter(child=>child!==heading&&child!==actions));
    const review=current.journalRop?.[entry.id];
    const groups=[...new Set((review?.positions??[]).map(position=>position.group))];
    const group=groups.length?groups.join(', '):entry.packagingGroup??'—';
    const meta=styled('div','mx-entry-meta',null,node('time',date),node('span',operationLabels[entry.type]),
     node('span','Код '+(entry.packagingMark||entry.code||'—')),node('span','Группа РОП '+group));
    identity.replaceChildren(node('strong',entry.name||operationLabels[entry.type]),meta);
    if(entry.archived&&entry.ropStatus)meta.append(node('strong','В архиве'));
    if(isPlannedSupply(entry))meta.append(node('span','Запланировано'));
    for(const action of [...actions.children]){
     if(action.tagName==='BUTTON'&&!['Изменить','Архивировать','Восстановить','История изменений'].includes(action.textContent))info.append(action);
    }
    card.append(info);
    if(!entry.ropStatus)card.append(styled('small','mx-entry-status',entry.archived?'Архивная операция':'В учёте'));
    card.classList.add('mx-jrn-saved-card');
    if(entry.archived)card.classList.add('mx-entry-archived');
    actions.classList.add('mx-jrn-saved-actions');
    heading.classList.add('mx-jrn-saved-heading');
    const selectionLabel=[...actions.children].find(child=>child.tagName==='LABEL');
    if(selectionLabel){
     selectionLabel.classList.add('mx-jrn-saved-select');
     heading.prepend(selectionLabel);
    }
    for(const control of actions.children){
     if(control.tagName!=='BUTTON'||!['Изменить','Архивировать','Восстановить','История изменений'].includes(control.textContent))continue;
     const caption=control.textContent;
     control.classList.add('mx-jrn-card-icon');
     registryIcon(control,caption==='Изменить'?'pencil':caption==='История изменений'?'history':caption==='Восстановить'?'restore':'trash',caption);
    }
   }
   if((!specialized||supplyRegistry)&&entry.ropStatus){
    const detail=node('details',null,node('summary','Подробнее о проверке'));
    const output=node('div');
    detail.append(output);
    detail.addEventListener('toggle',async()=>{
     if(!detail.open||output.childNodes.length)return;
     output.textContent='Загрузка…';
     try{
      const {classification}=await request(endpoint('rop-classification'),'POST',{type:entry.type,name:entry.name,
       code:entry.code.includes('/')?'':entry.code,packagingMark:entry.packagingMark??(entry.code.includes('/')?entry.code:''),
       packagingGroup:String(entry.packagingGroup??entry.packagingMaterial?.group??'')});
      output.replaceChildren(ropClassificationView(classification));
      if(journalView){
       output.prepend(node('p',entry.name+' · '+(entry.packagingMark||entry.code)+' · '+current.year));
       const basis=output.querySelector('details');
       if(basis)basis.open=true;
      }
     }catch(error){output.textContent=error.message;}
    });
    if(journalView){
     const key=current.journalRop?.[entry.id]?.status??entry.ropStatus;
     detail.firstChild.textContent=ropStatusLabels[key];
     detail.firstChild.className='mx-jrn-rop-state mx-jrn-rop-'+key;
     detail.className='mx-entry-review';card.append(detail);
    }else card.append(styled('small',!specialized&&accountSection==='Журнал'?'mx-jrn-rop-state mx-jrn-rop-'+entry.ropStatus:'',ropStatusLabels[entry.ropStatus]??''),detail);
   }
   if(hasSeparateArchive&&!supplyRegistry){
    const proof=current.verifiedExports?.[entry.id];
    const partial=exportRegistry&&proof&&exactKgUnits(proof.kg)>0n&&exactKgUnits(proof.kg)<exactKgUnits(entry.quantity);
    const verified=paymentRegistry?confirmedPayments.has(entry.id):Boolean(proof&&exactKgUnits(proof.kg)===exactKgUnits(entry.quantity));
    const kind=current.exportCategories?.[entry.id]??entry.exportKind;
    const date=entry.date.split('-').reverse().join('.');
    const summary=node('summary',null,node('strong',paymentRegistry?entry.reference:entry.name),
     node('small',date+(exportRegistry&&entry.destinationCountry?' · '+entry.destinationCountry:'')),
     node('span',paymentRegistry?exactPaymentRubles(paymentKopecks(entry.quantity)):
      (kind==='goods'?'Товары: ':kind==='packaging'?'Упаковка: ':'Масса без категории: ')+kg(entry.quantity)),
     styled('small',verified?'mx-registry-confirmed':paymentRegistry?'mx-registry-recorded':'mx-registry-review',
      entry.archived?'В архиве':verified?(paymentRegistry?'Сопоставлен с источником':'Проверено'):paymentRegistry?'Внесён в учёт':partial?'Проверено '+kg(proof.kg)+' · требует проверки '+
       kg(decimalUnits(exactKgUnits(entry.quantity)-exactKgUnits(proof.kg))):'Требуется проверка'));
    const controls=[...actions.children].filter(child=>child.tagName==='LABEL'||['Изменить','Архивировать','Восстановить','Удалить из архива'].includes(child.textContent));
    for(const control of controls){
     if(control.tagName!=='BUTTON')continue;
     const caption=control.textContent;
     control.classList.add('mx-jrn-card-icon');
     registryIcon(control,caption==='Изменить'?'pencil':caption==='Восстановить'?'restore':'trash',caption);
    }
    const details=node('details',null,summary,card);
    details.open=openEntries.has(entry.id);
    details.addEventListener('toggle',()=>{if(details.open)openEntries.add(entry.id);else openEntries.delete(entry.id);});
    if(paymentRegistry&&!entry.archived)card.append(node('p','Отчётный период: '+current.year),node('p',verified?'Платёж сопоставлен с проверенным источником для расчёта остатка.':'Платёж внесён в журнал. Для проверенного остатка требуется сопоставление с платёжным источником; отдельное ручное подтверждение не предусмотрено.'));
    if(proof)card.append(node('p','Допустимо к расчёту: '+kg(proof.kg)+' · группа '+proof.group));
    const choice=controls.find(control=>control.tagName==='LABEL'),check=choice?.querySelector('input');choice?.remove();
    target.append(compactRegistryCard('mx-registry-entry',check,details,controls.filter(control=>control!==choice)));
   }else if(supplyRegistry){
    const packaging=entry.type==='packaging'||entry.packagingGroup||entry.packagingMaterial||entry.packagingMark||entry.code.includes('/');
    const linkedMass=sumKg(childIds.map(id=>sources.get(id).quantity));
    const packageLabel=packaging?kg(entry.quantity):childIds.length?kg(String(linkedMass)):entry.packagingStatus==='none'?'Без упаковки':'Не указана';
    const summary=node('summary',null,node('strong',entry.name),
     node('small',entry.date.split('-').reverse().join('.')+' · '+supplyOperationLabel(entry.type)),
     node('span','Товары: '+kg(packaging?0:entry.quantity)+' · Упаковка: '+packageLabel),
     ...(isPlannedSupply(entry)?[node('small','Запланировано')]:[]));
    const contract=supplyContract(entry);
    if(contract){
     const {number,date,partyName}=contract;
     card.querySelector('small').textContent=['Договор № '+number,date?.split('-').reverse().join('.'),partyName,'версия '+entry.contract.version].filter(Boolean).join(' · ');
    }
    card.append(node('p','Код продукции: '+entry.code),node('p','Первичный документ: '+entry.reference));
    const details=node('details',null,summary,card);
    details.open=openEntries.has(entry.id);
    details.addEventListener('toggle',()=>{if(details.open)openEntries.add(entry.id);else openEntries.delete(entry.id);});
    const controls=[...actions.children].filter(child=>child.tagName==='LABEL'||['Изменить','Архивировать','Восстановить','Удалить из архива'].includes(child.textContent));
    for(const control of controls){
     if(control.tagName!=='BUTTON')continue;
     const caption=control.textContent;
     control.classList.add('mx-jrn-card-icon');
     registryIcon(control,caption==='Изменить'?'pencil':caption==='Восстановить'?'restore':'trash',caption);
    }
    const choice=controls.find(control=>control.tagName==='LABEL'),check=choice?.querySelector('input');choice?.remove();
    target.append(compactRegistryCard('mx-registry-entry mx-supply-entry',check,details,controls.filter(control=>control!==choice)));
   }else{
    if(!journalView)for(const control of actions.children){
     if(control.tagName!=='BUTTON')continue;
     const icon={Изменить:'pencil',Архивировать:'trash',Восстановить:'restore','История изменений':'history'}[control.textContent];
     if(icon)registryIcon(control,icon);
    }
    target.append(card);
   }
  }
 };
 if(sourceIds){
  const title=node('h3','Операции из выбранного источника');
  title.tabIndex=-1;
  title.dataset.journalSources='';
  children.push(title,button('Показать весь журнал',()=>{journalSourceSelection=null;render();}));
 }else if(interactive){
  const query=node('input');
  Object.assign(query,{type:'search',value:filters.query});
  const type=selectField('journal-type',[['',exportRegistry||supplyRegistry?'Все операции':'Все виды'],...Object.entries(operationLabels).filter(([id])=>!specialized||ownTypes.includes(id)).map(([id,label])=>[id,supplyRegistry?supplyOperationLabel(id):label])],filters.type);
  const paymentStatus=paymentRegistry?selectField('payment-status',[
   ['','Все платежи'],['confirmed','Сопоставленные с источником'],['unconfirmed','Без сверки с источником']
  ],filters.paymentStatus??''):null;
  if(paymentStatus)paymentStatus.addEventListener('change',()=>{filters.paymentStatus=paymentStatus.value;draw();});
  const fromField=!hasSeparateArchive||supplyRegistry?journalDate('Дата с','journal-from',filters.from,false,true):null;
  const toField=!hasSeparateArchive||supplyRegistry?journalDate('Дата по','journal-to',filters.to,false,true):null;
  const from=fromField?.querySelector('input')??node('input');
  const to=toField?.querySelector('input')??node('input');
  const archived=node('input');
  Object.assign(from,{type:'date',value:filters.from});
  Object.assign(to,{type:'date',value:filters.to});
  Object.assign(archived,{type:'checkbox',checked:filters.archive});
  for(const [key,control] of Object.entries({query,type,from,to,archive:archived}))control.addEventListener('input',()=>{
   if(journalView||supplyRegistry){if(journalView)filters.page=0;selection.clear();}
   filters[key]=key==='archive'?control.checked:control.value;
   if(journalView&&control.type==='date'&&control.parentNode.querySelector('.mx-date-text').validity.customError)
    filters[key]='invalid';
   draw();
  });
  if(!hasSeparateArchive&&specialized&&specialized.scope!=='recycling')children.push(journalImport(specialized.scope));
  if(journalView)children.push(styled('div','mx-journal-count',null,countLabel,pages));
  if(!hasSeparateArchive)children.push(bulk);
  if(specialized){
   const order=selectField('ledger-order',[['desc','Сначала новые'],['asc','Сначала ранние']],filters.order);
   order.addEventListener('change',()=>{filters.order=order.value;draw();});
   const download=exportPayments??link('Выгрузить Excel',endpoint('specialized-ledger',{scope:specialized.scope}));
   if(hasSeparateArchive){
    const paymentImport=supplyImport??(paymentRegistry||supplyRegistry?journalImport(specialized.scope):null);
    const importControl=button('Импорт Excel',()=>{
     if(!paymentImport){specializedModes.set(accountSection,'Импорт Excel');render();return;}
     paymentImport.hidden=!paymentImport.hidden;
     importControl.setAttribute('aria-expanded',String(!paymentImport.hidden));
    });
    if(paymentImport){paymentImport.hidden=!supplyImport;importControl.setAttribute('aria-expanded',String(!paymentImport.hidden));}
    children.push(styled('div',supplyRegistry?'mx-pills mx-supply-toolbar':'mx-pills',null,add,importControl,download),...(paymentImport?[paymentImport]:[]));
    const options=node('details',null,node('summary','Дополнительные фильтры'),node('label','Сортировка',order),
     styled('div',supplyRegistry?'mx-grid mx-journal-reference':'mx-grid',null,fromField??node('label','Дата с',from),toField??node('label','Дата по',to)));
    if(supplyRegistry){
     supplyOptions=options;
     options.className='mx-supply-options';
     options.open=Boolean(filters.ropStatus||filters.from||filters.to);
     const summary=options.firstElementChild;
     const describeFilters=()=>{
      const count=[filters.ropStatus,filters.from,filters.to].filter(Boolean).length;
      summary.textContent='Дата, статус РОП и сортировка'+(count?' ('+count+')':'');
     };
     options.addEventListener('input',describeFilters);
     describeFilters();
     const rop=selectField('supply-status',[['','Все статусы'],...Object.entries(ropStatusLabels)],filters.ropStatus??'');
     rop.addEventListener('change',()=>{filters.ropStatus=rop.value;selection.clear();describeFilters();draw();});
     options.append(node('label','Статус проверки РОП',rop));
     supplyReset=button('Сбросить фильтры',()=>{
      Object.assign(filters,{query:'',type:'',from:'',to:'',ropStatus:'',order:'asc'});
      query.value=type.value=from.value=to.value=rop.value='';order.value='asc';
      for(const field of [fromField,toField]){
       const text=field?.querySelector('.mx-date-text');
       if(text){delete text.dataset.typing;text.setCustomValidity('');}
       if(field)refreshJournalDate(field);
       const calendar=field?.querySelector('.mx-accounting-calendar-popup');if(calendar)calendar.open=false;
      }
      selection.clear();describeFilters();draw();
     });
     const active=scoped.filter(op=>!op.archived);
     if(active.length)options.append(button('Очистить поставки за '+current.year+' год',
      ()=>confirmStatus('archive',active.map(op=>op.id))));
    }else children.push(options);
   }else children.push(node('label','Сортировка',order),download);
  }
  const searchLabel=paymentRegistry?'Поиск по номеру платёжного поручения':
   exportRegistry?'Поиск по товару, стране или документу':supplyRegistry?'Поиск по наименованию или документу':'Поиск по наименованию, коду или документу';
  if(hasSeparateArchive){
   query.placeholder=searchLabel;query.setAttribute('aria-label',searchLabel);
   (paymentStatus??type).setAttribute('aria-label',paymentRegistry?'Статус платежа':'Вид операции');
  }
  children.push(styled('div',hasSeparateArchive?'mx-registry-filters':'mx-card',null,hasSeparateArchive?query:node('label',searchLabel,query),
   paymentStatus?paymentStatus:supplyRegistry?styled('label','mx-supply-type-filter','Фильтр по виду операции',type):exportRegistry?type:node('label','Вид операции',type),...(!hasSeparateArchive?[styled('div','mx-grid',null,fromField??node('label','Дата с',from),toField??node('label','Дата по',to)),
    node('label',null,archived,'Показать архивные операции')]:[])));
  if(supplyRegistry)children.push(styled('div','mx-line mx-supply-filter-result',null,supplyCount,supplyReset));
  if(journalView){
   const fields=children.pop();
   fields.classList.add('mx-jrn-saved-filters');
   const search=fields.firstChild;
   const panel=styled('details','mx-advanced mx-journal-filter-popover',null,node('summary','Фильтры и сортировка'),fields);
   const updatePanel=()=>{
    const active=['type','from','to','exact','name','okpd','tn','group','kind','ropStatus','min','max','doc','norm'].filter(key=>filters[key]);
    panel.firstChild.textContent='Фильтры и сортировка'+(active.length?' ('+active.length+')':'');
   };
   panel.addEventListener('input',updatePanel);updatePanel();
   panel.addEventListener('toggle',()=>{
    if(!panel.open)return;
    const rect=panel.getBoundingClientRect();
    const below=window.innerHeight-rect.bottom-12,above=rect.top-12;
    const upward=below<fields.scrollHeight&&above>below;
    panel.classList.toggle('mx-filters-above',upward);
    fields.style.maxHeight=Math.max(80,upward?above:below)+'px';
   });
   const more=styled('div','mx-grid');
   const exact=journalDate('Точная дата','exact',filters.exact??'',false);
   more.append(exact);
   const bind=(key,control)=>control.addEventListener('input',()=>{
    selection.clear();filters.page=0;
    filters[key]=control.type==='date'&&control.parentNode.querySelector('.mx-date-text').validity.customError?'invalid':control.value;
    draw();
   });
   bind('exact',exact.querySelector('input'));
   for(const [key,label,options] of [
    ['name','Наименование'],['okpd','ОКПД 2'],['tn','ТН ВЭД'],['group','Группа РОП'],
    ['kind','Вид позиции',[['goods','Товар'],['pack','Упаковка']]],
    ['ropStatus','Статус РОП',Object.entries(ropStatusLabels)],['min','Масса от, кг'],['max','Масса до, кг'],
    ['doc','Первичный документ'],['norm','Норматив утилизации, %']
   ]){
    const control=options?selectField(key,[['','Все'],...options],filters[key]??''):node('input');
    if(!options){control.value=filters[key]??'';control.name='filter-'+key;}
    if(['min','max','norm'].includes(key))control.inputMode='decimal';
    bind(key,control);more.append(node('label',label,control));
   }
   fields.append(more,styled('div','mx-pills mx-journal-filter-actions',null,
    button('Применить',()=>{updatePanel();draw();panel.open=false;panel.firstChild.focus();}),
    button('Сбросить фильтры',()=>{
     if(!discardJournalDraft())return;
     for(const key of Object.keys(filters))delete filters[key];
     Object.assign(filters,emptyJournalFilters());render();
     workspace.querySelector('.mx-journal-filter-popover > summary')?.focus();
    })));
   const order=selectField('journal-order',[['desc','Сначала новые'],['asc','Сначала ранние']],filters.order);
   bind('order',order);
   children.pop();
   fields.prepend(node('label','Сортировка',order));
   const counter=children.pop();
   children.push(styled('div','mx-journal-search',null,search,panel,archived.parentNode,counter),bulk);
  }
  if(hasSeparateArchive){if(supplyRegistry)bulk.classList.add('mx-supply-selection');children.push(bulk);}
 }
 draw();
 children.push(editor,list,...(supplyOptions?[supplyOptions]:[]),...(archive?[archive]:[]));
 if(accountSection!=='Журнал'&&!supplyRegistry)children.push(node('p','Записи сохраняются в журнале. Вычеты и зачёт требуют подтверждённых документов.'));
 if(accountSection==='Утилизация'&&profile.flags.includes('recycling')){
  const review=node('details',null,node('summary','Проверка актов утилизации'),...workingAct());
  children.push(review);
 }
 return children;
}
function accounting({record,calculation,supplyImport}){
 let tabs=['Номенклатура','Документы','Поставки','Экспорт','Вторсырьё','Утилизация','Платежи','Журнал'];
 if(isWorking()&&current.state.visited){
  const available=new Set([...current.profile.activities,...current.profile.flags,'payment',...current.state.operations.map(op=>op.type)]);
  tabs=tabs.filter(tab=>!accountingTypes[tab]||accountingTypes[tab].some(type=>available.has(type)));
  if(!tabs.includes(accountSection))accountSection='Журнал';
 }
 if(!tabs.includes(accountSection))accountSection='Журнал';
 try{sessionStorage.setItem('mirlex-account-section-'+kind+'-'+current.profile.id,accountSection);}catch{}
 const children=[styled('div','mx-line',null,node('h2','РОП-Учёт')),pills('Подразделы учёта',tabs,accountSection,value=>{accountSection=value;journalSourceSelection=null;if(value==='Журнал')journalTab='saved';})];
 if(isWorking())return workingAccounting(current,children,supplyImport);
 const isProducer=kind==='producer';
 const entry=(title,value,description='Учебная запись')=>styled('article','mx-card mx-line',null,
  node('div',null,node('strong',title),node('p',description)),node('strong',value));
 const operation=isProducer?'Производство товаров':kind==='importer'?'Поставка из ЕАЭС':'Поставка по эксперименту № 750';
 if(accountSection==='Журнал'){
  const editor=edit('Масса товаров, кг','grossKg',record.grossKg,'calculation','number');
  editor.hidden=true;
  const add=button('＋ Добавить',()=>{
   editor.hidden=!editor.hidden;
   add.setAttribute('aria-expanded',String(!editor.hidden));
   if(!editor.hidden)editor.querySelector('input').focus();
  });
  add.className='mx-dark';
  add.setAttribute('aria-expanded','false');
  children.push(styled('div','mx-line',null,node('h3','Журнал операций'),add),editor,
   entry(operation,kg(record.grossKg)),entry('Вывезено из России',kg(record.exportKg)),
   entry('Утилизировано',kg(calculation.recycledKg)));
 }else if(accountSection==='Номенклатура'){
  children.push(table(['Товар','Код','Масса'],[[record.name,record.okpd??record.tnved,kg(record.grossKg)]]));
 }else if(accountSection==='Документы'||accountSection==='Утилизация'){
  if(accountSection==='Утилизация')children.push(entry('Учтено по учебному акту',kg(calculation.recycledKg)));
  else children.push(node('p','Подключена загрузка оригиналов актов № 762. Импорт остальных первичных документов не подключён.'));
  children.push(styled('div','mx-card',null,actDocuments()));
 }else if(accountSection==='Поставки'){
  children.push(isProducer?node('p','В сценарии производителя импортных поставок нет.'):entry(operation,kg(record.grossKg)));
 }else if(accountSection==='Экспорт'){
  children.push(entry('Масса вывоза в учёте',kg(record.exportKg)),node('p','Ввод подтверждающих документов по вывозу здесь пока не подключён.'));
 }else{
  children.push(node('p',accountSection==='Платежи'?'Журнал платежей пока не подключён.':'Учёт вторичного сырья пока не подключён.'));
 }
 return children;
}
function workingSettlement({record,calculation:c,totals,calculationHistory=[],calculationDigest},amount){
 if(calcSection==='Нормативная база')calcSection='Утилизация';
 const calculable=c.feeKopecks!=null&&c.positions?.length>0&&!c.issues?.length&&!c.evidenceWarning;
 const valid=calculable&&!c.moneyRoundingReviewRequired;
 const preliminary=calculable&&c.moneyRoundingReviewRequired;
 const hasMass=c.feeKopecks!=null&&c.positions?.length>0;
 const ratio=value=>value?Number(value.numerator)/Number(value.denominator):null;
 const fraction=value=>{
  if(value!==null&&typeof value==='object')return {numerator:BigInt(value.numerator),denominator:BigInt(value.denominator)};
  const [whole,decimal='']=String(value).split('.');
  return {numerator:BigInt(whole+decimal),denominator:10n**BigInt(decimal.length)};
 };
 const exactRatio=value=>{
  if(value==null)return '—';
  let {numerator:n,denominator:d}=fraction(value);
  let a=n<0n?-n:n,b=d;while(b){[a,b]=[b,a%b]}if(a){n/=a;d/=a;}
  const sign=n<0n?'−':'',abs=n<0n?-n:n;
  let remainder=abs%d,digits='';
  while(remainder&&digits.length<20){remainder*=10n;digits+=String(remainder/d);remainder%=d;}
  return remainder?String(n)+'/'+String(d):sign+numbers.format(abs/d)+(digits?','+digits:'');
 };
 const mass=value=>value==null?'—':exactRatio(value)+' кг';
 const fee=value=>value==null?'—':exactPaymentRubles(BigInt(value));
 const exactFee=value=>{
  if(!value)return '—';
  const n=BigInt(value.numerator),d=BigInt(value.denominator);
  return fee((n*2n+d)/(2n*d));
 };
 // Preserve the exact result in roubles when official rounding is unresolved.
 const rawFee=value=>value==null?'—':exactRatio({numerator:value.numerator,denominator:String(BigInt(value.denominator)*100n)})+' руб.';
 const shownFee=value=>calculable?(preliminary?rawFee(value):exactFee(value)):'—';
 const feeLabel=label=>preliminary?label+' (предварительно)':label;
 const legalLink=basis=>{const anchor=link(basis.label,basis.url);anchor.target='_blank';anchor.rel='noopener noreferrer';return anchor;};
 const detail=(label,value,basis)=>styled('div','mx-calc-field'+(['Учтено утилизации','Подтверждённые платежи'].includes(label)?' mx-calc-credit':''),null,node('small',label),node('strong',value),
  ...(basis?[node('small',null,legalLink(basis))]:[]));
 const fields=(...items)=>styled('div','mx-calc-fields',null,...items);
 const normDetail=p=>detail('Норматив утилизации',p.normPercent+' %',p.normBasis);
 const route=form=>form.startsWith('APP3_')?'ПП № 750 · годовой расчёт':'Общий порядок РОП · ПП № 1990';
 const origin={production_rf:'Производство в России',import_eaeu:'Импорт из ЕАЭС',import_non_eaeu:'Импорт вне ЕАЭС'};
 const balance=c.paymentBalance;
 const operations=new Map(current.state.operations.map(op=>[op.id,op]));
 const confirmed=balance?.status==='RECONCILED'?balance.forms.reduce((sum,item)=>sum+BigInt(item.paidKopecks),0n):null;
 const head=styled('div','mx-calc-heading',null,node('h2','РОП-Расчёт'));
 const content=[head,node('p','Расчёт по сохранённым операциям РОП-Учёта. Данные на '+c.asOf.split('-').reverse().join('.')+'.'),
  pills('Подразделы расчёта',['Утилизация','Экосбор'],calcSection,value=>{calcSection=value;})];
 content[2].classList.add('mx-calc-tabs');
 if(c.analyticalRequiredKgExact!=null&&positionsHaveFractionalGross(c.positions))content.push(node('p','Точная аналитическая масса до вычетов: '+mass(c.analyticalRequiredKgExact)+'. Нормативные формы используют установленное для них округление.'));
 if(c.moneyRoundingReviewRequired)content.push(node('p','Суммы показаны предварительно, без округления до копеек. Правило округления требует проверки перед выпуском формы.'));
 const messages={
  VERIFIED_JOURNAL_EVIDENCE_OUTDATED:'Подтверждение относится к прежней версии операции. В расчёте оно не учтено.',
  VERIFIED_JOURNAL_EVIDENCE_AMBIGUOUS:'В учёте несколько активных подтверждений. Уточните применимую версию.',
  CLASSIFICATION_REQUIRED:'Проверьте код и наименование товара или упаковки.',
  PACKAGING_SHIPMENT_LINK_REQUIRED:'Укажите реквизиты поставки, к которой относится упаковка.',
  DUPLICATE_OPERATION_LINE:'В журнале повторяется строка одного первичного документа.',
  TYRE_SCOPE_UNVERIFIED:'Для применения ставки нужны подтверждённые сведения о шинах и сертификате.',
  REPORT_ORGANIZATION_REQUIRED:'Заполните реквизиты организации для выпуска документа.',
  OVER_ALLOCATED:'Предъявленная к зачёту масса превышает подтверждённую.'
 };
 const reasons=new Set([c.evidenceWarning,c.reportWarning,...(c.issues??[]).map(issue=>issue.reason)].filter(Boolean));
 const planned=plannedSupplyNotice();
 const plannedIssues=c.plannedIssues??[];
 if(reasons.size||planned.length||plannedIssues.length||!hasMass){
  const review=styled('article','mx-card mx-calc-review',null,node('h3','Данные расчёта'));
  if(!hasMass)review.append(node('p','Нет завершённого расчёта по активным операциям журнала.'));
  for(const reason of reasons){
   review.append(node('p',messages[reason]??'Проверьте подтверждённые данные ('+reason+').'));
   const sources=(c.issues??[]).filter(issue=>issue.reason===reason&&operations.has(issue.operationId)).map(issue=>issue.operationId);
   if(sources.length)review.append(button('Открыть операции с замечанием',()=>openJournalSources(sources)));
  }
  review.append(...planned);
  for(const reason of new Set(plannedIssues.map(issue=>issue.reason))){
   const sourceIds=plannedIssues.filter(issue=>issue.reason===reason&&operations.has(issue.operationId)).map(issue=>issue.operationId);
   review.append(node('p','Запланированные операции: '+(messages[reason]??'Требуется проверка ('+reason+').')));
   if(sourceIds.length)review.append(button('Уточнить запланированные операции',()=>openJournalSources(sourceIds)));
  }
  content.push(review);
 }
 const toolbar=styled('div','mx-pills mx-calc-toolbar',null,button('Перейти к отчётности',()=>{
  agency='Все';reportSection='Формы';
  const forms=new Set(c.settlementForms?.map(form=>form.id)??[]);
  openedReports.clear();
  if([...forms].some(id=>id.startsWith('APP1_'))||current.forms.includes('PP1990_APP1'))openedReports.add('fee');
  if([...forms].some(id=>id.startsWith('APP3_'))||current.forms.some(id=>id==='PP1990_APP2'||id==='PP1990_APP3'))openedReports.add('750');
  // If prerequisites are missing, expose the source notes rather than a blank transition.
  if(!openedReports.size){
   if(current.profile.activities.some(role=>role!=='nonEaeu'))openedReports.add('fee');
   if(current.profile.activities.includes('nonEaeu'))openedReports.add('750');
   if(!openedReports.size)openedReports.add('fee');
  }
  navigate('reports');
  const summary=workspace.querySelector('.mx-report[open] > summary');
  summary?.focus({preventScroll:true});
  summary?.scrollIntoView({block:'nearest'});
 }));
 if(valid){
  const save=button('Сохранить версию',async()=>{
   save.disabled=true;
   try{
    await request(endpoint('calculation'),'POST',{version:Math.max(0,...calculationHistory.map(r=>Number(r.version))),digest:calculationDigest});
    await load();status.textContent='Версия расчёта сохранена.';
   }catch(error){showError(error);}finally{save.disabled=false;}
  });
  toolbar.prepend(save,link('Скачать Excel',endpoint('calculation',{format:'xlsx'})));
 }
 const positions=c.positions??[];
 const eco=calcSection==='Экосбор';
 const sum=(rows,get)=>{
  let n=0n,d=1n;
  for(const row of rows){
   const value=get(row);if(value==null)return null;
   const f=fraction(value);n=n*f.denominator+f.numerator*d;d*=f.denominator;
   let a=n<0n?-n:n,b=d;while(b){[a,b]=[b,a%b];}n/=a;d/=a;
  }
  return {numerator:String(n),denominator:String(d)};
 };
 const total=(rows,key)=>sum(rows,p=>p[key]);
 const accrued=rows=>sum(rows,p=>p.accrued);
 const percent=(part,whole)=>whole>0?Math.max(0,Math.min(100,part/whole*100)):0;
 const bar=(label,part,whole)=>{
  const value=percent(part,whole),element=progress(value,100);
  element.setAttribute('aria-label',label);
  return node('div',null,element,node('small',label+' '+numbers.format(Math.round(value*10)/10)+'%'));
 };
 const collapsible=(className,summary,...body)=>styled('details',className,null,node('summary',null,summary),...body);
 const source=(title,ids,rows=[])=>{
  const box=styled('div','mx-calc-source',null,...rows);
  if(ids.length)box.append(button(title,()=>openJournalSources(ids)));
  else box.append(node('small',title));
  return box;
 };
 const ids=rows=>[...new Set(rows.flatMap(p=>p.sourceIds))].filter(id=>operations.has(id));
 const evidence=rows=>{
  const sources=new Set(ids(rows));
  return [...new Set(rows.flatMap(p=>p.evidenceIds??[]))].filter(id=>{
   const op=operations.get(id);
   return op&&!op.archived&&sources.has(op.sourceOperationId)&&['recycling','export','secondary'].includes(op.type);
  });
 };
 const groups=rows=>{
  const map=new Map();
  for(const p of rows){const items=map.get(p.group)??[];items.push(p);map.set(p.group,items);}
  return [...map.values()].sort((a,b)=>a[0].group-b[0].group);
 };
 const grossField=(rows,key,label,section)=>{
  const originIds=ids(rows),exportIds=Object.entries(current.verifiedExports??{}).filter(([,v])=>originIds.includes(v.sourceOperationId)).map(([id])=>id);
  return collapsible('mx-calc-expand',detail(label,mass(total(rows,key))),
   source(section==='Журнал'?'РОП-Учёт → Журнал':'РОП-Учёт → Журнал · '+section,key==='exportKg'?exportIds:originIds,
    key==='exportKg'?[node('small','В расчёте учитывается подтверждённый вывоз.')]:[]));
 };
 const rateHistory=p=>{
  const rates=current.calculationBaseRates?.[p.group];
  if(!rates)return node('span');
  return collapsible('mx-calc-expand mx-calc-rate-history',node('span','Базовые ставки по годам'),
   ...Object.entries(rates).map(([year,rate])=>{
    const previous=rates[Number(year)-1];
    return styled('div','mx-calc-rate-row'+(Number(year)===current.year?' mx-calc-current-year':''),null,
     node('span',year+' год'),node('span',numbers.format(rate)+' руб./т'),
     node('small',previous?numbers.format(Math.round((rate/previous-1)*1000)/10)+'%':'—'));
   }),styled('div','mx-calc-rate-note',null,node('small','Изменение базовой ставки к предыдущему году.'),legalLink(p.rateBasis)));
 };
 const positionFields=p=>{
  const secondary=p.secondary;
  const normative=fields(
   detail('Масса для расчёта',mass(p.normBaseKg)),normDetail(p),
   ...(String(p.grossKg).includes('.')&&p.analyticalRequiredKg!=null?[detail('Аналитическая масса по нормативу до исключений',mass(p.analyticalRequiredKg))]:[]),
   detail('Необходимо утилизировать',mass(p.requiredKg)),detail('Учтено утилизации',mass(p.creditedKg)),
   ...(p.formId.startsWith('APP3_')?[detail('Масса с уплаченным экосбором',mass(p.prepaidKg))]:[]),
   ...(p.priorExportReductionGrams&&p.priorExportReductionGrams!=='0'?[detail('Зачтённый вывоз прошлых лет',mass({numerator:p.priorExportReductionGrams,denominator:'1000'}))]:[]),
   ...(secondary?[detail('Доля вторичного сырья',secondary.share==null?'—':exactRatio({numerator:String(fraction(secondary.share).numerator*100n),denominator:String(fraction(secondary.share).denominator)})+' %'),
    detail('Понижающий коэффициент',exactRatio(secondary.coefficient),{label:'ПП № 1901',url:'https://rpn.gov.ru/upload/iblock/5a6/eib6fdisma6out2u9pyujtm52stqo5ye/Postanovlenie-Pravitelstva-RF-ot-26.12.2024-N-1901-Ob-utve.pdf'}),
    detail('Подтверждение производства',secondary.confirmation,{label:'ПП № 1991',url:'https://www.consultant.ru/document/cons_doc_LAW_495351/89e999b92eebdeae977f3dcc1f1678541d060e91/'}),
    detail('Масса продукции для понижения норматива',mass(secondary.baseKg))]:[]));
  const result=[
   styled('div','mx-calc-identity',null,node('small','Наименование по перечню ПП № 2414'),node('span',p.name),
    node('small',[p.materialName,p.code,origin[p.origin]].filter(Boolean).join(' · '))),
   normative];
  if(eco)result.push(fields(
   detail('Неутилизированная масса',mass(p.remainingKg)),
   detail('Масса для уплаты экосбора',mass(p.feeMassKg)),
   detail('Базовая ставка',numbers.format(p.baseRubPerTonne)+' руб./т',p.rateBasis),
   detail(p.coefficient>1?'Повышающий коэффициент':'Коэффициент',exactRatio(p.coefficient),p.coefficientBasis),
   detail('Ставка экологического сбора',exactRatio({numerator:String(BigInt(p.baseRubPerTonne)*fraction(p.coefficient).numerator),denominator:String(fraction(p.coefficient).denominator)})+' руб./т'),
   detail(feeLabel('Начислено экосбора'),shownFee(p.accrued)),
   ...(p.deduction?[detail(feeLabel('Вычет расходов на гарантию или поручительство'),shownFee(p.deduction)),detail(feeLabel('После вычета'),shownFee(p.feeAfterDeduction))]:[])),
   collapsible('mx-calc-expand',node('span','Основание ставки и коэффициента'),
    node('p','Коэффициент учитывает сложность извлечения отходов, возможность их утилизации, изменение свойств материалов и востребованность вторичного сырья.'),
    ...(p.coefficientRule?[detail('Основание коэффициента для группы № 5',p.coefficientRule.explanation,p.coefficientRule)]:[]),
    detail('Редакция ставок',p.rateRevision.split('-').reverse().join('.'))));
  result.push(detail('Порядок расчёта',route(p.formId)));
  return result;
 };
 const groupCard=rows=>{
  const p=rows[0],norms=[...new Set(rows.map(r=>r.normPercent))],sourceIds=ids(rows),proof=evidence(rows);
  const title=styled('div','mx-calc-position-title',null,node('span','Группа № '+p.group),node('span',p.groupName),
   styled('div','mx-calc-group-priority',null,
    detail('Осталось утилизировать',mass(total(rows,'remainingKg'))),
    ...(eco?[detail(feeLabel('Начислено экосбора'),shownFee(accrued(rows)))]:[])),
   node('small','Норматив утилизации — '+norms.join(' / ')+' %'));
  const result=collapsible('mx-card mx-calc-position',title);
  if(rows.length===1)result.append(...positionFields(p));
  else{
   result.append(fields(detail('Масса для расчёта',mass(total(rows,'normBaseKg'))),detail('Необходимо утилизировать',mass(total(rows,'requiredKg'))),detail('Учтено утилизации',mass(total(rows,'creditedKg')))));
   for(const item of rows)result.append(collapsible('mx-calc-expand',styled('div','mx-calc-position-line',null,
    node('span',item.name+' · '+origin[item.origin]+' · '+item.code),
    detail('Осталось утилизировать',mass(item.remainingKg)),
    ...(eco?[detail(feeLabel('Начислено экосбора'),shownFee(item.accrued))]:[])),...positionFields(item)));
  }
  if(!eco){
   const related=proof.filter(id=>operations.get(id).type==='recycling'&&sourceIds.includes(operations.get(id).sourceOperationId));
   if(related.length)result.append(collapsible('mx-calc-expand',node('strong','Подтверждения утилизации'),
    ...related.map(id=>source('РОП-Учёт → Журнал · Утилизация',[id],[node('strong',operations.get(id).reference)]))));
  }
  const nomenclature=new Map();
  for(const id of sourceIds){
   const op=operations.get(id),key=JSON.stringify([op.name,op.code,op.packagingMark]);
   const item=nomenclature.get(key)??{op,ids:[],operations:[]};
   item.ids.push(id);item.operations.push(op);nomenclature.set(key,item);
  }
  if(nomenclature.size){
   const entries=[...nomenclature.values()],list=styled('div','mx-calc-nomenclature-list');
   const controls=styled('div','mx-pills mx-calc-nomenclature-pages'),query=node('input');
   query.type='search';query.placeholder='Поиск по наименованию или коду';query.setAttribute('aria-label','Поиск номенклатуры группы');
   let page=0;
   const update=()=>{
    const term=registrySearchText(query.value);
    const matches=entries.filter(({op})=>!term||[op.name,op.code,op.packagingMark].some(v=>registrySearchText(v??'').includes(term)));
    const last=Math.max(0,Math.ceil(matches.length/50)-1);page=Math.min(page,last);
    list.replaceChildren(...matches.slice(page*50,page*50+50).map(({op,ids,operations:items})=>
     source('РОП-Учёт → Журнал',ids,[node('strong',op.name),node('small',[op.packagingMark||op.code,'Группа № '+p.group].filter(Boolean).join(' · ')),
      detail('Масса по журналу',mass(sum(items,item=>item.quantity)))])));
    const prev=button('Назад',()=>{page--;update();}),next=button('Далее',()=>{page++;update();});
    prev.disabled=page===0;next.disabled=page===last;
    controls.replaceChildren(node('span','Найдено: '+matches.length+' · '+(page+1)+' / '+(last+1)),prev,next);
    if(!matches.length)list.append(node('p','Нет совпадений.'));
   };
   query.addEventListener('input',()=>{page=0;update();});
   const disclosure=collapsible('mx-calc-expand mx-calc-nomenclature',node('strong','Номенклатура ('+nomenclature.size+')'),
    ...(entries.length>50?[query,controls]:[]),list);
   disclosure.addEventListener('toggle',()=>{if(disclosure.open&&!list.childNodes.length)update();});
   result.append(disclosure);
  }
  if(sourceIds.length)result.append(button('Открыть исходные операции',()=>openJournalSources(sourceIds)));
  if(proof.length)result.append(button('Открыть подтверждения расчёта',()=>openJournalSources(proof)));
  if(eco)result.append(rateHistory(p));

  return result;
 };
 const kinds=[['Товары',positions.filter(p=>p.groupType==='product')],['Упаковка',positions.filter(p=>p.groupType!=='product')]];
 {
  if(eco)content.push(node('small','Начисления по группам до зачётов по формам. Итог к уплате — в сверке платежей.'));
  const cards=kinds.map(([label,rows])=>{
   const required=total(rows,'requiredKg'),credited=total(rows,'creditedKg'),remaining=total(rows,'remainingKg');
   const shown=value=>hasMass?mass(value):'—';
   const section=collapsible('mx-card mx-calc-category',styled('div','mx-calc-summary',null,
    node('strong',label),detail(eco?feeLabel('Начислено экосбора'):'Осталось утилизировать',eco?shownFee(accrued(rows)):shown(remaining)),
    ...(eco?[node('small','Групп РОП: '+groups(rows).length)]:hasMass?[bar('Выполнено',ratio(credited),ratio(required))]:[])));
   if(!eco)section.append(grossField(rows,'grossKg','Общая масса','Журнал'),grossField(rows,'exportKg','Вывезено из России','Экспорт'),
    collapsible('mx-calc-expand',detail('Масса для расчёта РОП',shown(total(rows,'normBaseKg'))),node('small','Масса для норматива из действующего расчёта с учётом подтверждённых исключений.')));
   if(eco)section.append(fields(detail('Необходимо утилизировать',shown(required)),detail('Учтено утилизации',shown(credited)),detail('Неутилизированная масса',shown(remaining))));
   section.append(styled('div','mx-calc-register',null,node('h3','Расчёт по группам'),...groups(rows).map(groupCard)));
   if(!eco)section.append(fields(detail('Всего необходимо утилизировать',shown(required)),detail('Учтено утилизации',shown(credited))),
    button('Посмотреть сумму экосбора',()=>{calcSection='Экосбор';render();}));
   return section;
  });
  content.push(styled('div','mx-calc-totals',null,...cards));
  if(eco){
   const payments=[...operations.values()].filter(op=>op.type==='payment'&&!op.archived);
   const approved=new Set(current.confirmedPaymentIds??[]);
   const pending=payments.filter(op=>!approved.has(op.id));
   const confirmedRows=payments.filter(op=>approved.has(op.id));
   const balanceValue=valid&&balance?.status==='RECONCILED'?fee(balance.remainingKopecks):'—';
   const gross=shownFee(accrued(positions));
   const covered=valid&&balance?.status==='RECONCILED'?BigInt(c.feeKopecks)-BigInt(balance.remainingKopecks):null;
   const overpayment=balance?.status==='RECONCILED'?sum(balance.forms,item=>item.overpayment):null;
   const paymentCard=collapsible('mx-card mx-calc-category mx-calc-payment',styled('div','mx-calc-summary',null,node('strong','Расчёты по экологическому сбору'),
    detail('Всего внесено платежей',fee(payments.reduce((value,op)=>value+paymentKopecks(op.quantity),0n))),
    detail('Остаток по сопоставленным платежам',balanceValue),
    ...(pending.length?[node('small','Сумма по данным учёта показана отдельно. Проверенный остаток учитывает платежи, сопоставленные с источниками.')]:[]),
    ...(covered!=null?[bar('Оплачено по формам',Number(covered),Number(c.feeKopecks))]:[])),
    ...kinds.map(([label,rows])=>styled('div','mx-calc-payment-line mx-line',null,node('span',label),node('strong',shownFee(accrued(rows))))),
    fields(detail(feeLabel('Всего начислено'),gross),detail(feeLabel('Экосбор к уплате до сверки платежей'),valid?fee(c.feeKopecks):preliminary?rawFee(sum(c.settlementForms??[],f=>f.exactPayableKopecks)):'—')),
    collapsible('mx-calc-expand',detail('Подтверждённые платежи',confirmed==null?'—':fee(confirmed)),
     ...confirmedRows.map(op=>source('РОП-Учёт → Журнал · Платежи',[op.id],[node('strong',op.reference),node('small',op.date.split('-').reverse().join('.')+' · Отчётный период: '+current.year),node('strong',fee(paymentKopecks(op.quantity)))]))),
    collapsible('mx-calc-expand',detail('Платежи без сверки с источником',fee(pending.reduce((value,op)=>value+paymentKopecks(op.quantity),0n))),
     ...pending.map(op=>source('РОП-Учёт → Журнал · Платежи',[op.id],[node('span',op.reference),node('small',op.date.split('-').reverse().join('.')),node('span',fee(paymentKopecks(op.quantity)))]))),
    node('small','Сопоставление платёжного источника служит проверке факта перечисления и периода. Это не отдельное ручное подтверждение платежа и не акт совместной сверки Росприроднадзора (ПП № 1990, п. 9, 14–16).'),
    ...(overpayment&&BigInt(overpayment.numerator)!==0n?[detail('Переплата по отдельным формам',exactFee(overpayment))]:[]));
   content.push(paymentCard);
  }
 }
 if(eco&&c.settlementForms?.length){
  const totalsDetails=styled('details','mx-card mx-calc-forms',null,node('summary','Сверка экосбора по формам'));
  for(const f of c.settlementForms){
   const b=balance?.forms?.find(item=>item.formId===f.id);
   totalsDetails.append(styled('section','mx-calc-form',null,node('h4',route(f.id)+' · приложение '+f.id.match(/APP(\d+)/)?.[1]+', таблица '+f.id.at(-1)),
    styled('div','mx-calc-fields',null,detail(feeLabel('Начислено'),preliminary?rawFee(f.exactGrossKopecks):fee(f.grossKopecks)),detail('Зачтено по форме',fee(f.offsetKopecks)),
     detail(feeLabel('К уплате'),preliminary?rawFee(f.exactPayableKopecks):fee(f.payableKopecks)),...(b?[detail('Подтверждённые платежи',fee(b.paidKopecks)),detail('Остаток к уплате',exactFee(b.remaining)),
      ...(b.overpayment.numerator!=='0'?[detail('Переплата',exactFee(b.overpayment))]:[])]:[]))));
  }
  totalsDetails.append(node('p','Платежи, внесённые в журнал: '+paymentRubles.format(Number(totals.payment??0))));
  const payments=[...operations.values()].filter(op=>op.type==='payment'&&!op.archived);
  if(payments.length)totalsDetails.append(button('Открыть внесённые платежи',()=>openJournalSources(payments.map(op=>op.id))));
  if(balance?.status==='BLOCKED')totalsDetails.append(node('p','Сверка платежей недоступна. Проверьте подтверждённые реквизиты платежей.'));
  content.push(totalsDetails);
 }
 content.push(toolbar);
 if(calculationHistory.length)content.push(styled('details','mx-card mx-calc-history',null,node('summary','История расчётов ('+calculationHistory.length+')'),
  table(['Версия','Сохранено','Файл'],calculationHistory.map(entry=>[String(entry.version),String(entry.created_at).slice(0,10),link('Скачать Excel',endpoint('calculation',{version:entry.version,format:'xlsx'}))]))));
 return content;
}
function settlement(model,amount,remaining){
 if(isWorking())return workingSettlement(model,amount);
 const {record,calculation,year,totals}=model;
 const incomplete=isWorking()&&(!Number(record.grossKg)||calculation.feeKopecks==null);
 const children=[styled('div','mx-line',null,node('h2','РОП-Расчёт')),node('p','Сколько нужно утилизировать или заплатить'),
  pills('Подразделы расчёта',['Утилизация','Экосбор','Нормативная база'],calcSection,value=>{calcSection=value;})];
 const card=styled('article','mx-card');
 if(calcSection==='Утилизация'){
  const details=node('details',null,node('summary','Как получился этот результат?'),
   node('p','Из массы товаров исключается учтённый вывоз. К оставшейся массе применяется норматив, затем вычитается зачтённая утилизация.'));
  const fee=button('Посмотреть сумму экосбора',()=>{calcSection='Экосбор';render();});
  fee.className='mx-wide';
  card.append(node('h3',isWorking()?'Расчёт по товарам и упаковке':'Расчёт по товарам'),node('p',isWorking()?'Предварительный расчёт по активным операциям. Вычеты и зачёт требуют подтверждённых документов.':'Учебный пример'),
   readonly(isWorking()?'Общая масса товаров и упаковки, кг':'Общая масса товаров, кг',record.grossKg),readonly('Вывезено из России, кг',record.exportKg),
   styled('div','mx-line',null,node('span','Масса после исключения экспорта'),
    node('strong',kg(Number(record.grossKg)-Number(record.exportKg)))),
   styled('div','mx-line mx-row',null,node('div',null,node('strong','Норматив утилизации'),node('p','Товары · '+year+' год')),
    node('strong',isWorking()?'По группам':calculation.normPercent+'%')),
   styled('div','mx-line',null,node('strong','Нужно утилизировать'),node('strong',incomplete?'Нет полного расчёта':kg(calculation.requiredKg))),
   readonly('Утилизировано, кг',calculation.recycledKg),node('p',isWorking()?'Зачёт учитывает только подтверждённые акты и зарезервированную массу.':'Масса по учебному акту поступает из учёта.'),
   ...(incomplete?[]:[progress(Number(calculation.recycledKg),Number(calculation.requiredKg))]),
   styled('div','mx-row',null,node('p','Осталось утилизировать'),node('strong',incomplete?'Нет полного расчёта':kg(remaining)),
    node('p',incomplete?'Проверьте исходные операции и замечания к расчёту.':remaining?'Остаток учитывается при расчёте экосбора.':'✓ Норматив выполнен полностью.')),
   fee,details);
 }else if(calcSection==='Экосбор'){
  card.append(node('h3','Экологический сбор'),node('strong',amount),node('p',isWorking()?'Расчёт по активным операциям журнала.':'Расчёт по учебным данным.'),
   button('Перейти к отчётности',()=>{reportSection='Формы';navigate('reports');}));
  const balance=calculation.paymentBalance;
  if(isWorking()&&calculation.settlementForms?.length){
   const feeByRoute=new Map();
   for(const form of calculation.settlementForms){
    const route=form.id.startsWith('APP3_')?'ПП № 750 · годовой расчёт':'Общий порядок РОП';
    feeByRoute.set(route,(feeByRoute.get(route)??0)+Number(form.payableKopecks));
   }
   card.append(table(['Порядок расчёта','Начислено'],[...feeByRoute].map(([route,kopecks])=>
    [route,rub.format(kopecks/100)])));
  }
  if(isWorking()&&totals.payment){
   const payments=current.state.operations.filter(op=>op.type==='payment'&&!op.archived);
   card.append(styled('div','mx-line mx-row',null,node('span','Платежи, внесённые в журнал'),
    node('strong',rub.format(Number(totals.payment))),
    button('Открыть внесённые платежи',()=>openJournalSources(payments.map(op=>op.id)))));
   if(balance?.status==='RECONCILED'){
    const confirmed=balance.forms.reduce((sum,item)=>sum+Number(item.paidKopecks),0);
    card.append(node('p','Подтверждённые платежи, учтённые в сверке: '+rub.format(confirmed/100)+'.'));
   }
  }
  if(isWorking()&&balance?.status==='RECONCILED'&&balance.forms.some(form=>form.paidKopecks!=='0'))
   card.append(styled('div','mx-line mx-row',null,node('span','Остаток к уплате после подтверждённых платежей'),
    node('strong',rub.format(Number(balance.remainingKopecks)/100))));
  if(isWorking()&&balance?.status==='RECONCILED'){
   for(const form of balance.forms.filter(item=>item.overpayment.numerator!=='0')){
    const parts=form.formId.match(/^APP(\d+)_T(\d+)$/);
    const label=parts?' · приложение '+parts[1]+', таблица '+parts[2]:'';
    const excess=Number(form.overpayment.numerator)/Number(form.overpayment.denominator)/100;
    card.append(node('p','Переплата '+rub.format(excess)+label));
   }
  }
  if(isWorking()&&balance?.status==='BLOCKED')
   card.append(node('p','Сверка платежей недоступна. Проверьте подтверждённые реквизиты платежей.'));
  if(isWorking()&&calculation.moneyRoundingReviewRequired)
   card.append(node('p','Округление суммы требует проверки перед выпуском формы.'));
 }else{
  card.append(node('h3','Нормативная база MIRLEX'),node('p','Базовые ставки и коэффициенты · ПП № 1041 · редакция '+calculation.sourceRevision),
   isWorking()?table(['Товар','Группа','Норматив'],current.records.map(row=>[row.name,String(row.group),row.normPercent+' %'])):
   node('p','Норматив группы № '+record.group+' на '+year+' год · '+calculation.normPercent+' %.'));
 }
 if(isWorking()){
  card.append(...plannedSupplyNotice());
  const messages={
   VERIFIED_JOURNAL_EVIDENCE_OUTDATED:'Подтверждение относится к прежней версии операции. В расчёте оно не учтено.',
   VERIFIED_JOURNAL_EVIDENCE_AMBIGUOUS:'В учёте несколько активных подтверждений. Уточните применимую версию.',
   CLASSIFICATION_REQUIRED:'Проверьте код и наименование товара или упаковки.',
   PACKAGING_SHIPMENT_LINK_REQUIRED:'Укажите реквизиты поставки, к которой относится упаковка.',
   DUPLICATE_OPERATION_LINE:'В журнале повторяется строка одного первичного документа.',
   TYRE_SCOPE_UNVERIFIED:'Для применения ставки нужны подтверждённые сведения о шинах и сертификате.',
   REPORT_ORGANIZATION_REQUIRED:'Заполните реквизиты организации для выпуска документа.',
   OVER_ALLOCATED:'Предъявленная к зачёту масса превышает подтверждённую.'
  };
  const reasons=new Set([calculation.evidenceWarning,calculation.reportWarning,...(calculation.issues??[]).map(issue=>issue.reason)].filter(Boolean));
  const operationIds=new Set(current.state.operations.map(op=>op.id));
  for(const reason of reasons){
   card.append(node('p',messages[reason]??'Проверьте подтверждённые данные ('+reason+').'));
   const sources=(calculation.issues??[]).filter(issue=>issue.reason===reason&&operationIds.has(issue.operationId))
    .map(issue=>issue.operationId);
   if(sources.length)card.append(button('Открыть операции с замечанием',()=>openJournalSources(sources)));
  }
  if(calcSection==='Экосбор'&&calculation.positions?.length){
   const ratio=x=>Number(x.numerator)/Number(x.denominator);
   card.append(node('details',null,node('summary','Исходные операции и расчёт по позициям'),
    table(['Позиция','Происхождение','Форма и группа','Норматив','Масса обязательств','Масса к зачёту','Остаток массы','Ставка, руб./т × коэффициент','Источники'],
     calculation.positions.map(p=>{
      const sources=p.sourceIds.filter(id=>operationIds.has(id));
      const references=p.sourceIds.map(id=>current.state.operations.find(op=>op.id===id)?.reference??id).join(', ');
      const sourceType={production_rf:'Производство в России',import_eaeu:'Импорт из ЕАЭС',import_non_eaeu:'Импорт вне ЕАЭС'};
      return [p.name,sourceType[p.origin]??'—',p.formId+' · '+p.group,p.normPercent+' %',
       kg(ratio(p.requiredKg)),kg(ratio(p.creditedKg)),kg(ratio(p.remainingKg)),p.baseRubPerTonne+' × '+p.coefficient,
       sources.length?node('div',null,node('p',references),button('Открыть операции',()=>openJournalSources(sources))):references];
     }))));
  }
 }
 return [...children,card];
}
const reportCatalog=[
 ['741','Отчётность о массе товаров и упаковки','ПП № 741','Росприроднадзор',['PP741_APP1','PP741_APP2']],
 ['742','Отчётность об утилизации','ПП № 742','Росприроднадзор',['PP742_APP1']],
 ['fee','Расчёт экологического сбора','ПП № 1990','Росприроднадзор',['PP1990_APP1']],
 ['1486','Подтверждение экспорта','ПП № 1486','Росприроднадзор',['PP1486_APP1','PP1486_APP2','PP1486_APP3']],
 ['750','Документы эксперимента','ПП № 750','Росприроднадзор',['PP750_APP2','PP750_APP3','PP1990_APP2','PP1990_APP3','PP750_INTENT_NOTICE','SURETY_299']],
 ['868','Сведения о товарах и упаковке','ПП № 868','Росприроднадзор',['PP868_APP4','PP868_APP5']],
 ['capacity','Подтверждение возможности производства','ПП № 1991','Минпромторг',[]],
 ['secondary','Подтверждение использования вторсырья для РОП','ПП № 1991, 1901','Минпромторг',['PP1991_ROP_APP1']],
 ['share','Подтверждение доли вторичного сырья','ПП № 1991, 681; распоряжения № 2094-р, 2330-р','Минпромторг',['PP1991_SHARE_APP1']],
 ['refund','Сверка, зачёт и возврат переплаты','ПП № 1990','Росприроднадзор',['PP1990_APP4','PP1990_APP6','PP1990_APP8']]
];
function reportingSourceNotes(key,missingForms){
 const sources=current.reportingSources;
 if(!sources)return [];
 const notes=[];
 const add=(text,target,label,tab)=>notes.push(node('p',text),...(target?[button(label,()=>{
  if(tab)accountSection=tab;
  navigate(target);
 })]:[]));
 if(sources.fields.length){
  const fields=sources.fields.map(field=>organizationFields[field]?.label??(field==='roles'?'Виды деятельности':field));
  add('В карточке организации заполните: '+fields.join(', ')+'.');
  notes.push(button('Открыть реквизиты организации',()=>{
   navigate('organization');
   const fieldName=sources.fields[0]==='roles'?'activities':sources.fields[0];
   workspace.querySelector('form')?.elements.namedItem(fieldName)?.focus?.();
   if(fieldName==='activities')workspace.querySelector('input[name="activities"]')?.focus();
  }));
 }
 if(!sources.supplyCount){
  add('В журнале за '+current.year+' год нужна активная операция производства или ввоза.','accounting','Открыть учёт');
 }
 const messages={
  CLASSIFICATION_REQUIRED:'Проверьте код и наименование',
  PACKAGING_SHIPMENT_LINK_REQUIRED:'Укажите реквизиты исходной поставки упаковки',
  DUPLICATE_OPERATION_LINE:'Проверьте повтор строки первичного документа',
  TYRE_SCOPE_UNVERIFIED:'Требуется подтверждение классификации и сведений о сертификате',
  PARTIAL_CONFIRMATION_SPLIT_REQUIRED:'Подтверждённую часть массы вторсырья нужно выделить в отдельную позицию'
 };
 for(const issue of sources.issues.slice(0,5)){
  const source=issue.reference?' · '+issue.date+' · '+issue.reference:'';
  const text=(messages[issue.reason]??'Проверьте исходные данные ('+issue.reason+')')+source+'.';
  if(issue.operationId)notes.push(node('p',text),button('Открыть исходную операцию',()=>openJournalSources([issue.operationId])));
  else add(text,'calculation','Открыть расчёт');
 }
 if(sources.issues.length>5)add('Остальные замечания доступны в расчёте.','calculation','Открыть расчёт');
 if(sources.evidenceWarning==='VERIFIED_JOURNAL_EVIDENCE_OUTDATED')
  add('Подтверждение относится к прежней редакции операции. Нужен актуальный подтверждённый источник.');
 if(sources.evidenceWarning==='VERIFIED_JOURNAL_EVIDENCE_AMBIGUOUS')
  add('Нужно уточнить применимую редакцию подтверждённых сведений.');
 const reviewedMessages={
  REPORT_PROFILE_EVIDENCE_MISMATCH:'идентификаторы в подтверждённом источнике расходятся с карточкой организации',
  VERIFIED_JOURNAL_EVIDENCE_OUTDATED:'подтверждённый источник относится к прежней редакции операции',
  VERIFIED_RELEASE_FEE_OUTDATED:'подтверждённое обеспечение нужно сверить с текущим довыпускным расчётом'
 };
 for(const form of missingForms){
  const reason=current.reviewedSourceIssues?.[form];
  if(reviewedMessages[reason])add(formNames[form]+' · '+reviewedMessages[reason]+'.');
 }
 if(['secondary','share'].includes(key))add('Заполните материальный баланс для соответствующей процедуры и выберите исходную операцию производства. Черновик не заменяет техническое подтверждение и решение Минпромторга.','accounting','Открыть учёт вторсырья','Вторсырьё');
 if(key==='1486')add('Заполните реквизиты таможенных документов в журнале. Для вывоза третьими лицами загрузите копии документов о передаче и выберите их в операции вывоза.','accounting','Открыть учёт экспорта','Экспорт');
 if(key==='742')add('Для отчёта нужен подтверждённый зачёт по обязательству. Исходные операции доступны в учёте.','accounting','Открыть учёт утилизации','Утилизация');
 if(key==='750'&&!sources.hasRelease)
  add('Для довыпускных документов укажите будущую поставку вне ЕАЭС, подпадающую под эксперимент.','accounting','Открыть учёт поставок','Поставки');
 if(key==='750'&&sources.hasRelease&&missingForms.some(form=>['PP750_INTENT_NOTICE','SURETY_299'].includes(form))){
  const selected=reportReleaseSelection;
  const shipments=current.state.operations.filter(op=>{
   const scope=current.operationScope?.[op.id];
   return !op.archived&&scope?.planned&&scope.beforeRelease&&(selected?.organizationId!==current.profile.id||
    selected.year!==current.year||selected.date===op.date&&selected.reference===op.reference);
  });
  const pending=shipments.some(op=>op.securityOriginal);
  add(pending?'Оригинал обеспечения приложен. Для формирования уведомления или проекта поручительства нужны проверенные сведения по поставке.':
   'Для проверки обеспечения загрузите оригинал в «Учёт → Документы» и выберите его в записи поставки.');
  if(shipments.length)notes.push(button('Открыть поставки для проверки обеспечения',()=>openJournalSources(shipments.map(op=>op.id))));
 }
 if(key==='refund')add('Для сверки, зачёта или возврата нужны подтверждённые сведения о платежах и основания по выбранной процедуре.');
 return notes.length?notes:[node('p','За выбранный год нет данных, применимых к этой форме.')];
}
function reportSourceLink(issue){
 if(issue.nomenclatureId)return button('Открыть позицию номенклатуры',()=>{
  reportNomenclatureTarget=issue.nomenclatureId;accountSection='Номенклатура';navigate('accounting');
 });
 if(issue.operationId)return button('Открыть исходную операцию',()=>openJournalSources([issue.operationId]));
 return null;
}
function reportLivePreview(id,select,scope,ready){
 const preview=styled('div','mx-report-live');preview.setAttribute('aria-live','polite');
 const update=async()=>{
  const token=++sequence,owner=current.profile.id,year=current.year,scenario=kind;
  const still=()=>token===sequence&&preview.isConnected&&current?.profile.id===owner&&current?.year===year&&kind===scenario;
  preview.replaceChildren(node('p','Подготавливаем текущий предпросмотр…'));
  try{
   const model=await request(endpoint('report-preview',{form:id,...(select?.value?{release:select.value}:{})}));
   if(!still())return;
   const draft=model.draft;
   const readyLabel=model.ready?'Черновик доступен':model.canSavePartial?'Предварительный результат':'Не хватает исходных данных';
   ready.textContent=readyLabel;
   const summary=styled('div','mx-report-live-status',null,node('strong',readyLabel),node('small','Официальная подача не выполняется.'));
   const missing=styled('div','mx-report-missing',null,node('strong','Что необходимо дополнить'));
   if(/^PP1991_SHARE_/.test(id))for(const product of draft?.productBalances??[]){
    const candidates=product.scopeCandidates??[];
    missing.append(styled('div','mx-report-missing-row',null,node('strong',product.productName),node('p',candidates.length?'Сверить вид продукции, период и базу доли по кандидатам ниже; совпадение кода не доказывает применимость.':'Сверить применимость перечней 2094-р / 2330-р либо вида закупаемого товара по ПП № 1224.'),...candidates.map(c=>node('p',c.act+' позиция '+c.position+' · '+c.name+' · '+c.minPercent+'%'+(c.basis==='binder_mass'?' от массы вяжущего':' от всего сырья')+(c.dateVerified?'':' · дата применения требует проверки')))));
   }
   if(/^PP1991_SHARE_/.test(id)&&draft?.procurement1224?.types?.length)missing.append(styled('details','mx-report-document-part',null,node('summary','Виды закупаемых товаров по ПП № 1224'),node('p','Проверка вида товара и закупки. Постановление не задаёт универсальную минимальную долю.'),node('ul',null,...draft.procurement1224.types.map(name=>node('li',name))),link('ПП № 1224',draft.procurement1224.source)));
   const fields=model.missing?.fields??[];
   for(const field of fields){
    const open=button('Организация →',()=>{navigate('organization');workspace.querySelector('form')?.elements.namedItem(field==='roles'?'activities':field)?.focus?.();});
    missing.append(styled('div','mx-line mx-report-missing-row',null,node('span',organizationFields[field]?.label??field),open));
   }
   if(!current.profile.signerName||!current.profile.signerAuthority)missing.append(styled('div','mx-line mx-report-missing-row',null,node('span','Подписант и основание полномочий'),button('Организация →',()=>{navigate('organization');workspace.querySelector('input[name=signerName]')?.focus();})));
   if(id==='PP741_APP2'&&draft&&!draft.importDate)missing.append(styled('div','mx-line mx-report-missing-row',null,node('span','Фактическая дата ввоза'),button('Поставки →',()=>{const ids=model.sourceIds??[];if(ids.length)openJournalSources(ids);else{accountSection='Поставки';navigate('accounting');}})));
   const issues=[...(draft?.issues??[]),...(model.partial?model.missing?.issues??[]:[])];
   for(const issue of issues.slice(0,20)){
    const direct=reportSourceLink(issue);
    missing.append(styled('div','mx-line mx-report-missing-row',null,node('span',issue.reason??'Сверьте исходные сведения'),...(direct?[direct]:[])));
   }
   for(const table of draft?.tables??[])for(const row of table.rows??[]){
    if(!row.missing?.length)continue;
    const direct=reportSourceLink({nomenclatureId:row.nomenclatureId,operationId:row.sourceRefs?.[0]});
    missing.append(styled('div','mx-line mx-report-missing-row',null,node('span',row.missing.map(key=>table.columns.find(c=>c.key===key)?.label??({extraPresence:'Наличие дополнительных элементов',closurePresence:'Наличие укупорочного средства'}[key]??key)).join('; ')),...(direct?[direct]:[])));
   }
   if(model.partial||!model.ready)missing.append(node('p','Неполные сведения остаются незаполненными. '+(model.reason?'Причина: '+(stateErrors[model.reason]??model.reason):'')));
   if(missing.children.length===1)missing.append(node('small','Сведения доступны. Подпись и дату подачи указывают при окончательном оформлении.'));
   const actual=styled('div','mx-report-document',null,node('strong','Предпросмотр нормативной формы'));
   if(model.html){
    // DOM built solely from escaped output of the existing authenticated generators.
    const doc=new DOMParser().parseFromString(model.html,'text/html');
    for(const element of [...doc.body.querySelectorAll('script,style,link,meta,iframe,object,embed,form')])element.remove();
    for(const element of doc.body.querySelectorAll('*'))for(const attr of [...element.attributes])if(/^on/i.test(attr.name)||['src','href','srcdoc'].includes(attr.name))element.removeAttribute(attr.name);
    const sections=[...doc.body.children];let block,part=0;
    for(const child of sections){
     const isSection=child.tagName==='SECTION'||child.tagName==='H2'&&child.textContent.includes('Сноски');
     if(isSection){
      const title=child.querySelector('h2,h3')?.textContent??child.textContent.slice(0,110);
      block=styled('details','mx-report-document-part',null,node('summary',title));block.open=part++===0;
      if(child.tagName==='SECTION')block.append(...[...child.children]);else block.append(child);
      actual.append(block);
     }else{
      if(child.tagName==='H1')actual.append(child);
      else if(block&&child.tagName!=='H2')block.append(child);
      else actual.append(child);
     }
    }
    for(const table of actual.querySelectorAll('table')){
     const wrap=styled('div','mx-report-table-scroll');wrap.tabIndex=0;
     const cols=Array.from(table.rows).reduce((max,row)=>Math.max(max,Array.from(row.cells).reduce((n,c)=>n+c.colSpan,0)),0);
     if(cols>3)table.style.minWidth=Math.max(580,cols*120)+'px';
     table.before(wrap);wrap.append(table);
    }
   }else actual.append(node('p','Нормативная форма ещё не может быть сформирована из текущих источников.'));
   if(model.canSavePartial){
    const save=button('Сохранить предварительный черновик',async()=>{
     save.disabled=true;
     try{const saved=await request(endpoint('report-preview',{form:id,...(select?.value?{release:select.value}:{})}),'POST');if(still()){await load();status.textContent='Сохранена предварительная версия '+saved.revision.version+'.';}}
     catch(error){if(still())showError(error);}finally{save.disabled=false;}
    });
    summary.append(save);
   }
   const metrics=styled('div','mx-report-metrics',null,...(model.metrics??[]).map(item=>styled('div','mx-card',null,node('strong',item.value.replace('.',',')+' '+item.unit),node('small',item.label))));
   preview.replaceChildren(summary,...(metrics.childNodes.length?[metrics]:[]),missing,actual);
  }catch(error){if(still())preview.textContent=error.message;}
 };
 let sequence=0;
 select?.addEventListener('change',update);
 return {preview,update};
}
function prepareReport(id,available=true){
 const choices=isWorking()?(id==='PP741_APP2'?current.massReleaseChoices:id==='PP1990_APP2'?current.releaseChoices:current.reviewedChoices?.[id])??[]:[];
 let release;
 if(choices.length>1){
  release=node('select');
  release.setAttribute('aria-label','Поставка для довыпускного расчёта');
  for(const choice of choices){
   const option=node('option',choice.date+' · '+choice.reference);
   option.value=choice.id;release.append(option);
  }
  if(reportReleaseSelection?.organizationId===current.profile.id&&reportReleaseSelection.year===current.year){
   const selected=choices.find(choice=>choice.date===reportReleaseSelection.date&&choice.reference===reportReleaseSelection.reference);
   if(selected)release.value=selected.id;
  }
 }
 const balancePreview=node('div');
 const action=button('Подготовить черновик',async()=>{
  action.disabled=true;
  const selected=kind,year=workingYear,owner=current.profile.id;
  const sameScope=()=>selected===kind&&current?.profile.id===owner&&(!isWorking()||year===workingYear);
  try{
   const saved=await request(endpoint('report',{form:id,...(release?{release:release.value}:{})},selected),'POST');
   if(sameScope()){
    await load();
    if(sameScope()){
     status.textContent='Сохранена версия '+saved.revision.version+'.';
     if(section==='reports'&&reportSection==='Формы'&&!id.startsWith('PP1991_')){
      const row=[...workspace.querySelectorAll('[data-saved-report]')].find(item=>
       item.dataset.savedReport===saved.revision.reportId&&item.dataset.version===String(saved.revision.version));
      row?.querySelector('a')?.focus();
     }
     if(/^PP1991_(ROP|SHARE)_APP1$/.test(id)){
      const draft=saved.prepared?.draft;
      const balances=draft?.productBalances;
      balancePreview.replaceChildren();
      if(Array.isArray(balances)&&balances.length){
       const grams=value=>typeof value==='string'&&/^-?\d+(?:\.\d+)?$/.test(value)?value.replace('.',',')+' г':'—';
       const rows=balances.map(item=>[item.productName||item.productKey||'—',grams(item.openingStockGrams),grams(item.receivedGrams),grams(item.otherInflowGrams),grams(item.usedSecondaryGrams),grams(item.otherOutflowGrams),grams(item.closingStockGrams),String(item.secondaryShare??'—')]);
       balancePreview.append(node('p','Предварительный материальный баланс · данные заявителя, не подтверждение Минпромторга'),table(['Продукция','Начальный остаток','Поступление','Прочий приход','Использовано','Прочий расход','Конечный остаток','Доля'],rows));
       workspace.querySelectorAll('[data-report-form]').forEach(element=>{if(element.dataset.reportForm===id)element.append(balancePreview);});
      }
     }
    }
   }
  }catch(error){if(sameScope())showError(error);}
  finally{action.disabled=false;}
 });
 const sole=choices.length===1?node('small',choices[0].date+' · '+choices[0].reference):null;
 action.disabled=!available;
 const ready=styled('small','mx-report-status',available?'Черновик доступен':'Нужны сведения');
 const live=reportLivePreview(id,release,current,ready);
 const row=styled('div','mx-line mx-row',null,node('span',formNames[id]),...(release?[release]:sole?[sole]:[]),...(available?[action]:[]));
 const basis=id==='SURETY_299'?'Приказ № 299':id==='PP750_INTENT_NOTICE'?'ПП № 750':'ПП № '+(id.match(/^PP(\d+)/)?.[1]??'')+(id.match(/_APP(\d+)$/)?' · приложение № '+id.match(/_APP(\d+)$/)[1]:'');
 const details=styled('details','mx-report-form-card',null,node('summary',null,node('strong',formNames[id]),node('small',basis),ready,node('small',reportDeadline(id,current.year))),row,live.preview);
 const openKey=current.profile.id+':'+current.year+':'+id;
 details.open=openedReportForms.has(openKey);
 details.addEventListener('toggle',()=>{if(!details.isConnected)return;if(details.open&&isWorking()){openedReportForms.add(openKey);live.update();}else openedReportForms.delete(openKey);});
 row.dataset.reportForm=id;
 row.dataset.reportAvailable=String(available);
 if(!isWorking())return row;
 if(/^PP1991_(ROP|SHARE)_APP1$/.test(id))row.append(balancePreview);
 return details;
}

function productionStatementEditor(procedure){
 const selected=kind,year=workingYear,owner=current.profile.id;
 const sameScope=()=>selected===kind&&year===workingYear&&current?.profile.id===owner;
 const formId='PP1991_'+procedure+'_PRODUCTION';
 const technicalFormId='PP1991_'+procedure+'_TECHNICAL';
 const dateField=field('Дата заявления о производстве','productionDate',year+'-12-01','date');
 const dateInput=dateField.querySelector('input');dateInput.min=year+'-01-01';if(procedure!=='ROP')dateInput.max=year+'-12-31';
 const technicalVersions=node('select');
 technicalVersions.setAttribute('aria-label','Сохранённая версия технической заявки');
 const versions=node('select');versions.setAttribute('aria-label','Сохранённые заявления о производстве');
 const attachments=node('div'),attachmentRows=[];
 const status=node('p');status.setAttribute('aria-live','polite');
 const exports=node('div');
 const refresh=()=>{
  const selectedTechnical=technicalVersions.value,selectedProduction=versions.value;
  const entries=(current.history??[]);
  const fill=(element,formId,previous)=>{
   element.replaceChildren(node('option','Выберите сохранённую версию'));
   element.firstChild.value='';
   for(const item of entries.filter(h=>h.report_id===formId)){
    const option=node('option','Версия '+item.version+' · '+String(item.created_at??'').slice(0,10));
    option.value=String(item.version);element.append(option);
   }
   if([...element.options].some(o=>o.value===previous))element.value=previous;
  };
  fill(technicalVersions,technicalFormId,selectedTechnical);
  fill(versions,formId,selectedProduction);
 };
 const showExports=()=>{
  exports.replaceChildren();
  if(!versions.value)return;
  exports.append(node('p','Выгрузка сохранённой версии '+versions.value+' — черновик заявителя, не ведомственное решение.'),
   link('Предпросмотр',endpoint('report',{form:formId,version:versions.value,format:'html',preview:1},selected)),
   ...[['HTML','html'],['XLSX','xlsx'],['XML','xls'],['JSON','json']].map(([label,format])=>
    link(label,endpoint('report',{form:formId,version:versions.value,format},selected))));
 };
 versions.addEventListener('change',showExports);
 function addAttachment(value={}){
  const key=value.documentId?value.documentId+':'+value.version:'';
  const options=current.documents.map(d=>[d.id+':'+d.version,d.name+' · версия '+d.version]);
  if(key&&!options.some(([k])=>k===key))options.push([key,(value.name||value.documentId)+' · версия '+value.version+' (из сохранённого заявления)']);
  const document=selectField('productionOriginal',[['','Выберите сохранённый оригинал'],...options],key);
  const purpose=field('Назначение документа','productionOriginalKind',value.kind||'additional');
  const item={read:()=>{const [documentId,version]=document.value.split(':');return {documentId,version:Number(version),kind:purpose.querySelector('input').value.trim()};}};
  const download=link('Скачать оригинал','#');
  const sync=()=>{
   const ref=item.read();
   download.hidden=!ref.documentId||!Number.isSafeInteger(ref.version)||ref.version<1;
   if(!download.hidden)download.href=endpoint('document',{id:ref.documentId,version:ref.version,year},selected);
  };
  document.addEventListener('change',sync);sync();
  const panel=node('fieldset',null,node('label','Оригинал',document),purpose,download,
   button('Удалить приложение',()=>{attachmentRows.splice(attachmentRows.indexOf(item),1);panel.remove();}));
  attachmentRows.push(item);attachments.append(panel);
 }
 let busy=false;
 const action=button('Сохранить заявление о производстве',async()=>{
  if(!sameScope()||busy)return;
  const technicalVersion=Number(technicalVersions.value);
  const copies=attachmentRows.map(r=>r.read());
  const keys=copies.map(x=>x.documentId+':'+x.version);
  if(!dateInput.validity.valid||!Number.isSafeInteger(technicalVersion)||technicalVersion<1){
   status.textContent='Выберите дату и существующую версию технической заявки.';return;
  }
  if(copies.some(x=>!x.documentId||!Number.isSafeInteger(x.version)||x.version<1||!x.kind)||
     new Set(keys).size!==keys.length){
   status.textContent='Для каждого приложения выберите отдельную версию оригинала и укажите назначение.';return;
  }
  busy=true;const controls=[...form.querySelectorAll('input,select,button')],states=controls.map(c=>[c,c.disabled]);
  controls.forEach(c=>{c.disabled=true;});
  try{
   const saved=await request(endpoint('report',{form:formId},selected),'POST',{
    applicationDate:dateInput.value,technicalVersion,attachments:copies
   },owner);
   if(sameScope()){
    if(!Array.isArray(current.history))current.history=[];
    if(!current.history.some(h=>h.report_id===formId&&String(h.version)===String(saved.revision.version)))
     current.history.unshift({report_id:formId,version:saved.revision.version,created_at:saved.revision.created_at??new Date().toISOString()});
    refresh();versions.value=String(saved.revision.version);showExports();
    refreshReportHistory();
    status.textContent='Сохранена версия '+saved.revision.version+'. Ведомственное подтверждение, коэффициент и зачёт не установлены.';
   }
  }catch(error){if(sameScope())status.textContent=error.message||'Ошибка сохранения заявления.';}
  finally{busy=false;states.forEach(([c,disabled])=>{if(c.isConnected)c.disabled=disabled;});}
 });
 const reopen=button('Открыть сохранённое заявление',async()=>{
  if(!sameScope()||busy||!versions.value)return;
  busy=true;const controls=[...form.querySelectorAll('input,select,button')],states=controls.map(c=>[c,c.disabled]);
  controls.forEach(c=>{c.disabled=true;});
  try{
   const version=versions.value;
   const response=await request(endpoint('report',{form:formId,version,format:'json'},selected));
   const draft=response?.payload?.prepared?.draft;
   if(!sameScope())return;
   if(draft?.status!=='STAGING_DECLARED_PRODUCTION_DRAFT'||draft.formId!==formId||
      draft.organizationId!==owner||draft.year!==year||!Array.isArray(draft.attachments))
    throw Error('Сохранённое заявление не соответствует организации, году или процедуре.');
   dateInput.value=draft.applicationDate;
   technicalVersions.value=String(draft.technicalDossier?.version??'');
   attachments.replaceChildren();attachmentRows.splice(0);draft.attachments.forEach(addAttachment);
   showExports();status.textContent='Открыта версия '+version+'. Следующее сохранение создаст новую редакцию.';
  }catch(error){if(sameScope())status.textContent=error.message||'Ошибка открытия заявления.';}
  finally{busy=false;states.forEach(([c,disabled])=>{if(c.isConnected)c.disabled=disabled;});}
 });
 const form=styled('article','mx-card',null,node('h3',formNames[formId]),
  node('p','Черновик из текущего материального баланса журнала. Выберите сохранённую техническую заявку той же процедуры. Приложения — только ранее сохранённые оригиналы. Ведомственное подтверждение не создаётся.'),
  dateField,node('label','Техническая заявка',technicalVersions),
  node('h4','Приложения'),attachments,button('Добавить приложение',()=>{if(!busy)addAttachment();}),
  action,node('label','История заявлений',versions),reopen,exports,status);
 refresh();showExports();return {form,refresh};
}
function materialReportEditors(procedure){
 const production=productionStatementEditor(procedure);
 return [technicalDossierEditor(procedure,production.refresh),production.form];
}

function technicalDossierEditor(lockedProcedure,onSaved){
 const selected=kind,year=workingYear,owner=current.profile.id;
 const sameScope=()=>selected===kind&&year===workingYear&&current?.profile.id===owner;
 const procedure=selectField('technicalProcedure',[['ROP','Понижающий коэффициент РОП'],['SHARE','Подтверждение доли вторсырья']],lockedProcedure??'ROP');
 if(lockedProcedure)procedure.disabled=true;
 const mode=selectField('technicalMode',[['onsite','Выездная'],['remote','Дистанционная']],'onsite');
 const capability=node('input');capability.type='checkbox';
 const capabilityLabel=node('label','Техническая возможность дистанционной оценки',capability);
 const syncMode=()=>{capabilityLabel.hidden=mode.value!=='remote';capability.disabled=capabilityLabel.hidden;capability.required=!capability.disabled;};
 mode.addEventListener('change',syncMode);syncMode();
 const dateField=field('Дата заявки','technicalDate',year+'-12-01','date');
 const dateInput=dateField.querySelector('input');dateInput.min=year+'-01-01';dateInput.max=year+'-12-31';
 const sites=node('div'),attachments=node('div');
 const inputs=(spec)=>spec.map(([key,label,optional])=>{const wrapper=field(label,key,'',key==='commissioningDate'?'date':'text');const input=wrapper.querySelector('input');input.required=!optional;return {key,wrapper,input};});
 const read=items=>Object.fromEntries(items.map(({key,input})=>[key,input.value.trim()]));
 const fill=(fields,values={})=>{for(const {key,input} of fields)input.value=values[key]??'';};
 let serial=0;
 const reservedTechnicalIds=new Set();
 const technicalId=(existing,prefix)=>{
  if(existing){reservedTechnicalIds.add(existing);return existing;}
  let id;
  do{id=prefix+'-'+(++serial);}while(reservedTechnicalIds.has(id));
  reservedTechnicalIds.add(id);
  return id;
 };
 function collection(title,spec,min=1,initial=null){
  const area=node('div'),rows=[];
  const add=(values={})=>{
   const fields=inputs(spec),id=technicalId(values.id,'item');fill(fields,values);
   const item={id,fields};
   const remove=button('Удалить '+title,()=>{if(rows.length<=min)return;rows.splice(rows.indexOf(item),1);wrapper.remove();});
   const wrapper=node('fieldset',null,node('legend',title),...fields.map(f=>f.wrapper),remove);
   rows.push(item);area.append(wrapper);
  };
  if(Array.isArray(initial)&&initial.length)initial.forEach(add);
  else for(let i=0;i<min;i++)add();
  return {element:node('div',null,area,button('Добавить '+title,add)),read:()=>rows.map(r=>({id:r.id,...read(r.fields)}))};
 }
 const siteRows=[];
 function addSite(values={}){
  const id=technicalId(values.id,'site');
  const fields=inputs([['address','Адрес площадки'],['oktmo','ОКТМО'],['cadastralNumber','Кадастровый номер (при наличии)',true],['recyclerRegistryNumber','Номер записи реестра утилизаторов (при наличии)',true]]);
  fill(fields,values);
  const license=selectField('technicalLicense',[['no','Не требуется'],['yes','Требуется']],values.licenseRequired?'yes':'no');
  const licenses=field('Номера реестровых записей лицензий / разрешений (через точку с запятой)','technicalLicenseNumbers','');
  const licenseInput=licenses.querySelector('input');licenseInput.value=(values.licenseRegistryNumbers??[]).join(';');
  const syncLicense=()=>{licenses.hidden=license.value!=='yes';licenseInput.disabled=licenses.hidden;licenseInput.required=!licenses.hidden;};
  license.addEventListener('change',syncLicense);syncLicense();
  const equipment=collection('оборудование',[['name','Наименование оборудования'],['operation','Технологическая операция'],['capacity','Производственная мощность'],['capacityUnit','Единица мощности'],['commissioningDate','Дата ввода в эксплуатацию']],1,values.equipment);
  const materials=collection('сырьё',[['name','Наименование вторсырья'],['okpd2','ОКПД 2 вторсырья']],1,values.materials);
  const products=collection('продукцию',[['name','Наименование продукции'],['okpd2','ОКПД 2 продукции']],1,values.products);
  const item={read:()=>({id,...read(fields),licenseRequired:license.value==='yes',licenseRegistryNumbers:license.value==='yes'?licenseInput.value.split(';').map(x=>x.trim()).filter(Boolean):[],equipment:equipment.read(),materials:materials.read(),products:products.read()})};
  const panel=node('fieldset',null,node('legend','Производственная площадка'),...fields.map(f=>f.wrapper),node('label','Лицензии / разрешения',license),licenses,equipment.element,materials.element,products.element,button('Удалить площадку',()=>{if(siteRows.length<=1)return;siteRows.splice(siteRows.indexOf(item),1);panel.remove();}));
  siteRows.push(item);sites.append(panel);
 }
 addSite();
 const attachmentKinds=[
 ['equipmentTechnicalDocuments','Техническая документация оборудования'],['equipmentRightsIfAvailable','Права на оборудование'],['processDocumentation','Технологическая документация'],
 ['licensesIfRequiredAndNotInRegistry','Лицензии / разрешения'],['chemicalSafetySheetsIfApplicable','Паспорта безопасности'],['secondaryMaterialCharacteristics','Характеристики вторсырья'],
 ['operatingModesHoursAndStaff','Режим работы, часы, персонал'],['productSpecifications','Документация продукции'],['energyMeterDocumentsIfInstalled','Документы приборов учёта'],
 ['staffList','Список персонала'],['premisesRightsOrEgrnReferences','Права на помещения / сведения ЕГРН'],['additional','Дополнительный документ']];
 const attachmentRows=[];
 function addAttachment(values={}){
  const type=selectField('technicalAttachmentKind',attachmentKinds,values.kind||attachmentKinds[0][0]);
  const savedDocumentKey=values.documentId?values.documentId+':'+values.version:'';
  const availableDocuments=current.documents.map(d=>[d.id+':'+d.version,d.name+' · версия '+d.version]);
  // An immutable application can reference an older original version that is
  // absent from the current document selector. Preserve its identity on reopen;
  // the existing server-side document/version check still applies on save.
  if(savedDocumentKey&&!availableDocuments.some(([key])=>key===savedDocumentKey)){
   availableDocuments.push([savedDocumentKey,(values.name||values.documentId)+' · версия '+values.version+' (из сохранённой заявки)']);
  }
  const document=selectField('technicalAttachmentDocument',[['','Выберите документ'],...availableDocuments],savedDocumentKey);document.required=true;
  const originalDownload=link('Скачать выбранный оригинал','#');
  const syncOriginalDownload=()=>{
   const [documentId,version]=document.value.split(':');
   const valid=/^[0-9a-f-]{36}$/i.test(documentId||'')&&Number.isSafeInteger(Number(version))&&Number(version)>0;
   originalDownload.hidden=!valid;
   if(valid)originalDownload.href=endpoint('document',{id:documentId,version:Number(version),year},selected);
   else originalDownload.removeAttribute('href');
  };
  document.addEventListener('change',syncOriginalDownload);syncOriginalDownload();
  const item={read:()=>{const [documentId,version]=document.value.split(':');return {documentId,version:Number(version),kind:type.value};}};
  const panel=node('div',null,node('label','Назначение документа',type),node('label','Сохранённый оригинал',document),originalDownload,button('Удалить приложение',()=>{attachmentRows.splice(attachmentRows.indexOf(item),1);panel.remove();reviewAttachments();}));
  attachmentRows.push(item);attachments.append(panel);
 }
 const originalFile=node('input');Object.assign(originalFile,{type:'file',multiple:true,accept:'.pdf,.doc,.docx,.xlsx,.png,.jpg,.jpeg'});
 const uploadOriginal=button('Загрузить оригиналы в заявку',async()=>{
  if(!sameScope()||savingTechnical||loadingTechnical||!originalFile.files?.length)return;
  const files=[...originalFile.files];
  // Validate the entire selection before storing any original, avoiding a partial batch
  // when a later file has an unsupported extension or invalid size.
  const invalidType=files.find(file=>!/(?:\.pdf|\.doc|\.docx|\.xlsx|\.png|\.jpe?g)$/i.test(file.name));
  if(invalidType){status.textContent='Неподдерживаемый формат «'+invalidType.name+'». Разрешены PDF, DOC, DOCX, XLSX, PNG и JPEG. Загрузка не начата.';return;}
  const invalid=files.find(file=>file.size<1||file.size>2*1024*1024);
  if(invalid){status.textContent='Файл «'+invalid.name+'» должен быть размером от 1 байта до 2 МБ. Загрузка не начата.';return;}
  savingTechnical=true;unfreezeDossier=freezeDossier();
  let uploaded=0;
  const pendingUploadControls=[];
  try{
   for(const file of files){
    status.textContent='Сохранение оригиналов: '+(uploaded+1)+' из '+files.length+' — '+file.name;
    const result=await request(endpoint('document',{},selected),'POST',{file:await readFileAsBase64(file),fileName:file.name,mimeType:file.type},owner);
    if(!sameScope())return;
    if(result.status!=='STAGING_ORIGINAL_STORED'||!result.original?.documentId||!Number.isSafeInteger(Number(result.original.version))||Number(result.original.version)<1)throw Error('Оригинал не сохранён: '+file.name);
    const {documentId,version,fileName}=result.original,key=documentId+':'+version;
    if(!current.documents.some(d=>d.id===documentId&&String(d.version)===String(version)))
     current.documents.push({id:documentId,version:Number(version),name:fileName||file.name});
    for(const selector of attachments.querySelectorAll('select[name="technicalAttachmentDocument"]')){
     if(![...selector.options].some(option=>option.value===key)){const option=node('option',(fileName||file.name)+' · версия '+version);option.value=key;selector.append(option);}
    }
    addAttachment({documentId,version:Number(version)});
    // Newly inserted attachment controls were not present when freezeDossier()
    // captured the form. Keep them locked until the whole batch completes.
    for(const control of [...attachments.lastElementChild.querySelectorAll('input,select,textarea,button')]){
     control.disabled=true;
     pendingUploadControls.push(control);
    }
    uploaded++;
   }
   originalFile.value='';
   status.textContent='Сохранено и добавлено оригиналов: '+uploaded+'. Укажите назначение каждого приложения.';
  }catch(error){
   if(sameScope()){
    status.textContent='Сохранено оригиналов: '+uploaded+' из '+files.length+'. Остальные не добавлены. '+(error.message||'Ошибка загрузки')+' Повторно выберите только незагруженные файлы.';
    originalFile.value='';
   }
  }finally{
   savingTechnical=false;unfreezeDossier?.();unfreezeDossier=null;
   pendingUploadControls.forEach(control=>{if(control.isConnected)control.disabled=false;});
   reviewAttachments();
  }
 });
 const originalUpload=node('div',null,node('label','Оригиналы документов',originalFile),uploadOriginal,
  node('p','Можно выбрать несколько файлов PDF, DOC, DOCX, XLSX, PNG или JPEG до 2 МБ каждый. При ошибке уже сохранённые оригиналы остаются приложенными. Загрузка не подтверждает подлинность документов.'));
 const versions=node('select');versions.setAttribute('aria-label','Сохранённая версия технической заявки');
 const refreshVersions=()=>{
  const formId='PP1991_'+procedure.value+'_TECHNICAL';
  versions.replaceChildren(node('option','Выберите сохранённую версию'));
  versions.firstChild.value='';
  for(const entry of (current.history??[]).filter(h=>h.report_id===formId)){
   const option=node('option','Версия '+entry.version+' · '+String(entry.created_at??'').slice(0,10));
   option.value=String(entry.version);versions.append(option);
  }
 };
 procedure.addEventListener('change',refreshVersions);refreshVersions();
 let loadingTechnical=false;
 const reopen=button('Открыть для редактирования',async()=>{
  if(!versions.value||!sameScope()||loadingTechnical||savingTechnical)return;
  loadingTechnical=true;unfreezeDossier=freezeDossier();
  try{
   const response=await request(endpoint('report',{form:'PP1991_'+procedure.value+'_TECHNICAL',version:versions.value,format:'json'},selected));
   const draft=response?.payload?.prepared?.draft;
   if(!sameScope())return;
   if(response?.payload?.prepared?.formId!=='PP1991_'+procedure.value+'_TECHNICAL'||draft?.status!=='STAGING_DECLARED_TECHNICAL_DRAFT'||draft.organizationId!==owner||draft.year!==year||!Array.isArray(draft.fields?.sites)||!Array.isArray(draft.attachments))throw Error('Сохранённая версия не соответствует выбранной заявке.');
   dateInput.value=draft.applicationDate;mode.value=draft.fields.assessmentMode;
   capability.checked=draft.fields.remoteAssessmentCapability===true;syncMode();
   sites.replaceChildren();siteRows.splice(0);draft.fields.sites.forEach(addSite);
   attachments.replaceChildren();attachmentRows.splice(0);draft.attachments.forEach(addAttachment);
   reviewAttachments();showTechnicalExports();status.textContent='Открыта версия '+versions.value+'. Изменения будут сохранены новой версией.';
  }catch(error){if(sameScope())showError(error);}finally{
   loadingTechnical=false;unfreezeDossier?.();unfreezeDossier=null;reviewAttachments();
  }
 });
 const technicalExports=node('div');technicalExports.setAttribute('aria-live','polite');
 const showTechnicalExports=()=>{
  technicalExports.replaceChildren();
  if(!versions.value)return;
  const form='PP1991_'+procedure.value+'_TECHNICAL',version=versions.value;
  const file=format=>endpoint('report',{form,version,format},selected);
  technicalExports.append(node('p','Выгрузка сохранённой версии '+version+' (черновик заявителя, не ведомственное решение)'),
   link('Предпросмотр',endpoint('report',{form,version,format:'html',preview:1},selected)),
   ...[['HTML','html'],['XLSX','xlsx'],['XML','xls'],['JSON','json']].map(([label,format])=>link(label,file(format))));
 };
 versions.addEventListener('change',showTechnicalExports);
 procedure.addEventListener('change',()=>{versions.value='';showTechnicalExports();});
 // Freeze the entire dossier while a version is being loaded or saved.
 // Snapshot existing disabled states so locked procedures and conditional fields
 // retain their original semantics after the asynchronous operation.
 const freezeDossier=()=>{
  const controls=[...form.querySelectorAll('input,select,textarea,button')];
  const states=controls.map(control=>[control,control.disabled]);
  controls.forEach(control=>{control.disabled=true;});
  return ()=>states.forEach(([control,disabled])=>{if(control.isConnected)control.disabled=disabled;});
 };
 let unfreezeDossier=null;
 const attachmentReview=node('div');attachmentReview.setAttribute('aria-live','polite');
 let savingTechnical=false;
 const requiredTechnicalKinds=['equipmentTechnicalDocuments','processDocumentation','secondaryMaterialCharacteristics','operatingModesHoursAndStaff','productSpecifications','staffList','premisesRightsOrEgrnReferences'];
 const reviewAttachments=()=>{
  const selectedKinds=new Set(attachmentRows.filter(row=>row.read().documentId).map(row=>row.read().kind));
  const missing=requiredTechnicalKinds.filter(key=>!selectedKinds.has(key));
  const used=new Set(),duplicates=new Set();
  for(const row of attachmentRows){
   const {documentId,version}=row.read();
   if(!documentId||!Number.isInteger(version)||version<1)continue;
   const identity=documentId+':'+version;
   if(used.has(identity))duplicates.add(identity);
   used.add(identity);
  }
  attachmentReview.replaceChildren(node('p',missing.length?'Не приложены основные документы ('+missing.length+'):':'Все основные категории документов выбраны. Проверка содержания и подлинности не выполнена.'));
  if(missing.length){const names=new Map(attachmentKinds);attachmentReview.append(node('p',missing.map(key=>names.get(key)||key).join('; ')));}
  if(duplicates.size)attachmentReview.append(node('p','Одна версия оригинала выбрана несколько раз ('+duplicates.size+'). Для каждого приложения выберите отдельный оригинал или версию. Сервер отклонит повтор.'));
  const licenseSites=siteRows.map(row=>row.read()).filter(site=>site.licenseRequired);
  const noNumbers=licenseSites.filter(site=>!Array.isArray(site.licenseRegistryNumbers)||!site.licenseRegistryNumbers.length);
  if(noNumbers.length)attachmentReview.append(node('p','Не указаны реестровые номера лицензий для площадок: '+noNumbers.map(site=>site.address||site.id).join('; ')+'. Черновик можно сохранить, но это не проверка лицензий.'));
  if(licenseSites.length&&!selectedKinds.has('licensesIfRequiredAndNotInRegistry'))attachmentReview.append(node('p','Не приложен документ категории «Лицензии (при необходимости)». Наличие номера в форме не подтверждает лицензию.'));
  save.disabled=savingTechnical||loadingTechnical||duplicates.size>0;
 };
 attachments.addEventListener('change',reviewAttachments);
 const save=node('button','Сохранить техническую заявку');save.type='submit';
 const form=node('form',null,node('label','Процедура технической заявки',procedure),node('label','Сохранённые версии',versions),reopen,dateField,node('label','Способ оценки ТПП',mode),capabilityLabel,sites,button('Добавить площадку',addSite),node('h4','Приложения'),originalUpload,node('p','Выберите сохранённые оригиналы или загрузите новый. Недостающие основные приложения будут перечислены в черновике.'),attachments,button('Добавить приложение',()=>{addAttachment();reviewAttachments();}),attachmentReview,save,technicalExports);
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(!sameScope()||savingTechnical||loadingTechnical)return;
  // Changes to attachments can fire while POST is in flight. Do not allow
  // the change listener to re-enable a second concurrent submission.
  savingTechnical=true;
  const submittedProcedure=procedure.value;
  const payload={applicationDate:dateInput.value,assessmentMode:mode.value,remoteAssessmentCapability:capability.checked,sites:siteRows.map(r=>r.read()),attachments:attachmentRows.map(r=>r.read())};
  unfreezeDossier=freezeDossier();
  try{
   const saved=await request(endpoint('report',{form:'PP1991_'+submittedProcedure+'_TECHNICAL'},selected),'POST',payload,owner);
   if(sameScope()){
    // Keep the editable dossier mounted: load() would destroy the form and
    // discard the user's working context immediately after a successful save.
    const formId='PP1991_'+submittedProcedure+'_TECHNICAL';
    if(!Array.isArray(current.history))current.history=[];
    if(!current.history.some(h=>h.report_id===formId&&String(h.version)===String(saved.revision.version))){
     current.history.unshift({report_id:formId,version:saved.revision.version,created_at:saved.revision.created_at??new Date().toISOString()});
    }
    refreshVersions();versions.value=String(saved.revision.version);showTechnicalExports();
    onSaved();
    refreshReportHistory();
    const gaps=saved.prepared.draft.fields;
    status.textContent='Сохранена версия '+saved.revision.version+'. Можно продолжить редактирование; следующее сохранение создаст новую версию. Недостающих приложений: '+gaps.missingAttachments.length+'; площадок без реестровых номеров лицензий: '+(gaps.missingLicenseRegistrySiteIds??[]).length+'. Это черновик, не ведомственное подтверждение.';
   }
  }catch(error){if(sameScope())showError(error);}finally{
   // Reapply attachment validation after the request: a failed save must not
   // re-enable submission while duplicate original versions remain selected.
   savingTechnical=false;unfreezeDossier?.();unfreezeDossier=null;reviewAttachments();
  }
 });
 reviewAttachments();return form;
}

function calendar(year){
 const title='Апрель '+(year+1);
 const first=new Date(Date.UTC(year+1,3,1)).getUTCDay();
 const days=Array.from({length:42},(_,index)=>{
  const day=index-(first+6)%7+1;
  if(day<1||day>30)return '';
  if(day!==15)return String(day);
  const event=node('time','15');
  event.dateTime=(year+1)+'-04-15';
  event.setAttribute('aria-label','15 апреля — срок годовой отчётности');
  return event;
 });
 const weeks=Array.from({length:Math.ceil(((first+6)%7+30)/7)},(_,index)=>days.slice(index*7,index*7+7));
 const grid=table(['Пн','Вт','Ср','Чт','Пт','Сб','Вс'],weeks);
 grid.classList.add('mx-calendar');
 grid.querySelector('table').setAttribute('aria-label',title);
 return styled('article','mx-card',null,node('h3',title),grid,
  node('p','15 апреля · годовая отчётность за '+year+' год по общему порядку.'));
}
function reporting({forms,history,year}){
 const children=[styled('div','mx-line mx-report-heading',null,node('h2','РОП-Отчётность'),
  ...(isWorking()&&reportSection==='Формы'?[button('Вернуться к расчёту',()=>navigate('calculation'))]:[])),
  node('p','Подготовка отчётов и подтверждающих документов'),
  pills('Подразделы отчётности',['Формы','Документы','Требования','Календарь'],reportSection,value=>{reportSection=value;})];
 if(reportSection==='Требования'){
  return [...children,node('p','Получение требований и уведомлений ведомств пока не подключено.')];
 }
 if(reportSection==='Календарь'){
  if(kind!=='experiment')children.push(calendar(year));
  if(isWorking()&&current.profile.activities.includes('nonEaeu')){
   const shipments=new Map((current.massReleaseChoices??[]).map(item=>[item.id,item]));
   for(const item of current.releaseChoices??[])shipments.set(item.id,item);
   if(shipments.size)children.push(styled('article','mx-card',null,node('h3','Довыпускные документы по поставкам'),
    table(['Планируемый выпуск','Поставка'],[...shipments.values()].sort((a,b)=>a.date.localeCompare(b.date))
     .map(item=>[item.date,item.reference])),
    button('Открыть формы для поставок',()=>{openedReports.add('741');openedReports.add('750');reportSection='Формы';render();})));
  }
  if(kind==='experiment')children.push(node('p','Довыпускные документы доступны во вкладке «Формы».'));
  return children;
 }
 if(reportSection==='Документы'){
  children.push(isWorking()?node('details',null,node('summary','Проверка актов утилизации'),...workingAct()):styled('article','mx-card',null,actDocuments()));
 }else{
  const agencies=pills('Ведомства',['Все','Росприроднадзор','Минпромторг'],agency,value=>{agency=value;});
  agencies.classList.add('mx-agencies');
  children.push(agencies,...(isWorking()?plannedSupplyNotice():[]));
  for(const [key,title,law,office,ids] of reportCatalog){
   if(agency!=='Все'&&agency!==office)continue;
   const available=ids.filter(id=>forms.includes(id));
   const visibleIds=isWorking()?ids.filter(id=>{
    if(available.includes(id))return true;
    const profile=current.profile,activities=profile.activities??[],flags=profile.flags??[];
    if(id==='PP868_APP4')return profile.roles.includes('importer');
    if(['PP741_APP2','PP750_APP2','PP750_APP3','PP1990_APP2','PP1990_APP3','PP750_INTENT_NOTICE','SURETY_299'].includes(id))return activities.includes('nonEaeu');
    if(id.startsWith('PP1486_'))return flags.includes('export');
    if(id.startsWith('PP1991_'))return profile.roles.includes('producer')&&flags.includes('secondary');
    return true;
   }):available;
   const summary=node('summary',null,styled('span','mx-icon','≡'),
    node('span',null,node('strong',title),node('small',law+' · '+office),...(isWorking()?[node('small',(available.length?'Черновик доступен':'Нужны сведения')+' · '+[...new Set(ids.map(id=>reportDeadline(id,year)))].join(' / '))]:[])));
   const details=styled('details','mx-card mx-report',null,summary,
    ...(isWorking()?visibleIds.map(id=>prepareReport(id,available.includes(id))):available.map(id=>prepareReport(id))),
    ...(['secondary','share'].includes(key)&&isWorking()&&current.profile.roles.includes('producer')?materialReportEditors(key==='share'?'SHARE':'ROP'):[]),
    ...(isWorking()&&available.length<ids.length?reportingSourceNotes(key,ids.filter(id=>!forms.includes(id))):
     available.length||['secondary','share'].includes(key)&&isWorking()&&current.profile.roles.includes('producer')?[]:[node('p',ids.length?'Форма недоступна для выбранного учебного сценария.':'Формирование в этом кабинете пока не подключено.')]));
   details.open=openedReports.has(key);
   if(details.open&&isWorking()&&available.length===1){const child=[...details.querySelectorAll('.mx-report-form-card')].find(card=>card.querySelector('[data-report-form]')?.dataset.reportForm===available[0]);if(child)child.open=true;}
   details.addEventListener('toggle',()=>{if(!details.isConnected)return;if(details.open){
    openedReports.add(key);
    if(isWorking()&&available.length===1){const child=details.querySelector('.mx-report-form-card:has([data-report-form="'+available[0]+'"])');if(child)child.open=true;}
   }else openedReports.delete(key);});
   children.push(details);
  }
 }
 return [...children,...reportHistory(history)];
}
function reportHistory(history){
 const items=history.filter(item=>item.report_id.startsWith('act762-')===(reportSection==='Документы'));
 const historical=items.map(item=>{
  const isAct=item.report_id.startsWith('act762-');
  const [form,release]=isAct?[item.report_id]:item.report_id.split(':');
  const file=(format,preview=false)=>endpoint(isAct?'act':'report',{[isAct?'act':'form']:form,...(release?{release}:{}),version:item.version,format,...(preview?{preview:1}:{})});
  const htmlOnly=isWorking()&&['PP1990_APP4','PP1990_APP6','PP1990_APP8','PP750_APP3','PP750_INTENT_NOTICE','SURETY_299'].includes(form);
  const print=link('HTML',file('html'));
  const previewable=isWorking()&&!isAct&&(item.report_id.startsWith('PP1990_')||item.report_id.startsWith('PP750_')||htmlOnly);
  const preview=link('Предпросмотр',previewable?file('preview'):file('html',true));
  if(preview){preview.target='_blank';preview.rel='noopener';}
  return [isAct?'Акт утилизации № 762':formNames[form]+(release?' · '+(item.shipment_reference??([...(current.massReleaseChoices??[]),...(current.releaseChoices??[]),...(current.reviewedChoices?.[form]??[])]).find(c=>c.id===release)?.reference??release):''),String(item.version),
   preview,print,htmlOnly?'':styled('div','mx-pills',null,link('XLSX',file('xlsx')),
    link('XML',file('xls')),link('JSON',file('json')))];
 });
 if(historical.length){
  const revisions=table(['Форма','Версия','Просмотр','Печать','Таблица'],historical);
  revisions.querySelectorAll('tbody tr').forEach((row,index)=>{
   row.dataset.savedReport=items[index].report_id;
   row.dataset.version=items[index].version;
  });
  const heading=node('h3','История черновиков');
  heading.dataset.reportHistory='';
  revisions.dataset.reportHistory='';
  return [heading,revisions];
 }
 return [];
}
function refreshReportHistory(){
 if(section!=='reports'||reportSection!=='Формы')return;
 for(const item of workspace.querySelectorAll(':scope > [data-report-history]'))item.remove();
 workspace.append(...reportHistory(current.history??[]));
}
function updateOrganizationLabel(){
 const option=selector.querySelector('option[value=work]');
 option.textContent=kind==='work'&&current?.state.visited&&current.profile.name?current.profile.name:'Моя организация';
}
function render(){
 updateOrganizationLabel();
 syncYearControl();
 for(const control of sections){
  if(control.dataset.section===section)control.setAttribute('aria-current','page');
  else control.removeAttribute('aria-current');
 }
 const {calculation}=current;
 const amount=calculation.feeKopecks==null?'Расчёт недоступен':rub.format(Number(calculation.feeKopecks)/100);
 const remaining=calculation.remainingKg==null?Math.max(0,Number(calculation.requiredKg)-Number(calculation.recycledKg)):Number(calculation.remainingKg);
 const screens={organization,overview,accounting,calculation:settlement,reports:reporting};
 workspace.classList.toggle('mx-accounting-visual',['accounting','calculation','reports'].includes(section)&&isWorking());
 workspace.classList.toggle('mx-reporting-visual',section==='reports'&&isWorking());
 workspace.replaceChildren(...screens[section](current,amount,remaining));
}
root.querySelector('#feedback').addEventListener('click',()=>{
 const feedback=root.querySelector('#feedback-status');
 feedback.hidden=!feedback.hidden;
});
for(const control of sections)control.addEventListener('click',()=>navigate(control.dataset.section));
selector.addEventListener('change',()=>{
 kind=selector.value;
 period.disabled=true;
 const url=new URL(location.href);
 if(kind==='training')url.searchParams.set('scenario','training');
 else url.searchParams.delete('scenario');
 history.replaceState(null,'',url);
 current=null;
 workspace.replaceChildren();
 status.textContent='Загрузка данных…';
 openedReports.clear();
 load(true).catch(showError);
});

const help=root.querySelector('#help'),helpToggle=root.querySelector('#help-toggle');
const assistantButton=button('Assistant',()=>{
 const dialog=node('dialog',null,node('h2','MIRLEX | Assistant'),node('p','Интеллектуальный помощник пока не подключён.'));
 dialog.className='mx-card';
 dialog.append(button('Закрыть',()=>dialog.close()));
 dialog.addEventListener('close',()=>{dialog.remove();assistantButton.focus();});
 root.append(dialog);dialog.showModal();
});
assistantButton.className='mx-assistant';
const sparkle=document.createElementNS('http://www.w3.org/2000/svg','svg');
sparkle.setAttribute('viewBox','0 0 16 16');sparkle.setAttribute('aria-hidden','true');
const sparklePath=document.createElementNS('http://www.w3.org/2000/svg','path');
sparklePath.setAttribute('d','M7 2l1.5 4.5L13 8l-4.5 1.5L7 14l-1.5-4.5L1 8l4.5-1.5L7 2zm6-1v4m-2-2h4');sparklePath.setAttribute('fill','none');sparklePath.setAttribute('stroke','currentColor');sparkle.append(sparklePath);assistantButton.prepend(sparkle);
const headerActions=styled('div','mx-header-actions',null);
helpToggle.before(headerActions);headerActions.append(logout,assistantButton,helpToggle);
const search=node('input');
search.type='search';
search.placeholder='Например: масса упаковки, вторсырьё, ДТ';
const results=node('div');
const filters=node('div');
filters.className='mx-context';
let audience='all';
for(const [id,title] of [['all','Все'],['producer','Производитель'],['importer','Импортёр']]){
 const filter=button(title,()=>{
  audience=id;
  for(const item of filters.children)item.setAttribute('aria-pressed',String(item===filter));
  renderHelp();
 });
 filter.setAttribute('aria-pressed',String(id==='all'));
 filters.append(filter);
}
function renderHelp(){
 const query=search.value.toLowerCase().trim();
 results.replaceChildren();
 for(const [index,title] of topics.entries()){
  const entries=materials.filter(item=>item.topic===index&&
   (audience==='all'||item.role==='all'||item.role===audience)&&
   (item.question+' '+(item.answer??'')).toLowerCase().includes(query));
  if(!entries.length&&(query||audience!=='all'))continue;
  const topic=node('details',null,node('summary',title+' · '+entries.length));
  topic.open=Boolean(query);
  for(const item of entries){
   const article=node('details',null,node('summary',item.question),
    node('p',item.answer??'Утверждённый текст ответа пока недоступен.'));
   if(item.editorial)article.append(node('p','Редакционный материал MIRLEX. Требуется приёмка владельцем.'));
   if(item.steps)article.append(node('h4','Что необходимо сделать'),node('ol',null,...item.steps.map(step=>node('li',step))));
   if(item.documents)article.append(node('h4','Какие документы использовать'),node('p',item.documents));
   if(item.mistake)article.append(node('h4','Типичная ошибка'),node('p',item.mistake));
   if(item.source)article.append(link('Нормативный источник',item.source));
   topic.append(article);
  }
  if(!entries.length)topic.append(node('p','Материалы направления пока недоступны.'));
  results.append(topic);
 }
 if(!results.children.length)results.append(node('p','Материалы не найдены.'));
}
const helpTitle=node('h2','Путеводитель по РОП');
helpTitle.id='help-title';
const closeHelp=button('Закрыть',()=>help.close());
help.replaceChildren(styled('div','mx-line',null,helpTitle,closeHelp),node('p','Найдите решение для вашей ситуации'),
 node('label','Поиск по материалам',search),filters,
 node('p',materials.length+' вопроса · '+materials.filter(item=>item.answer).length+' ответов'),results);
helpToggle.addEventListener('click',()=>{
 renderHelp();
 help.showModal();
 helpToggle.setAttribute('aria-expanded','true');
 search.focus();
});
help.addEventListener('close',()=>{
 helpToggle.setAttribute('aria-expanded','false');
 helpToggle.focus();
});
search.addEventListener('input',renderHelp);
selector.addEventListener('change',renderHelp);
load(true).catch(showError);
