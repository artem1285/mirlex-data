import {topics,materials} from './guide.mjs';
const root=document.querySelector('#mirlex-cabinet2');
const workspace=root.querySelector('#workspace');
const status=root.querySelector('#status');
const selector=root.querySelector('#scenario');
const sections=[...root.querySelectorAll('[data-section]')];
const formNames={PP741_APP1:'Отчётность о массе товаров и упаковки',PP742_APP1:'Отчётность об утилизации',PP1990_APP1:'Расчёт экологического сбора',PP750_APP2:'ПП № 750 · Годовая масса',PP750_APP3:'ПП № 750 · Отчётность об утилизации'};
const stateErrors={STATE_CONFLICT:'Данные изменились. Обновите страницу перед сохранением.',
 EXPERIMENT_MASS_PRECISION:'Для учебной поставки укажите массу, кратную 10 кг.',
 INVALID_INPUT:'Укажите название и положительную массу в целых килограммах.',
 STAGING_SERVER_ERROR:'Тестовый сервер временно недоступен.'};
let section='organization',kind='producer',current,loading=0,reportSection='Формы';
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
 return './api/'+path+'?'+new URLSearchParams({scenario,...params});
}
async function request(path,method='GET',data){
 const response=await fetch(path,{method,...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
 const value=await response.json();
 if(!response.ok)throw Error(stateErrors[value.reason]??'Операция не выполнена ('+value.reason+').');
 return value;
}
const showError=error=>{status.textContent=error.message;};
async function load(reset=false){
 const id=++loading;
 const result=await request(endpoint('state'));
 if(id!==loading)return;
 current=result;
 if(reset)section=result.state.visited?'overview':'organization';
 status.textContent='Тестовый контур · '+current.profile.name;
 render();
}
function navigate(target){
 section=target;
 if(current)render();
}
function field(label,name,value,type='text'){
 const input=node('input');
 Object.assign(input,{name,value,type,required:true});
 if(type==='number')Object.assign(input,{min:kind==='experiment'?10:1,max:99999999,step:kind==='experiment'?10:1});
 else input.maxLength=150;
 return node('label',label,input);
}
function edit(label,name,value,next,type){
 const form=node('form',null,field(label,name,value,type));
 const submit=node('button',next==='accounting'?'Сохранить и перейти к учёту':'Сохранить и перейти к расчёту');
 submit.className='mx-primary';
 submit.type='submit';
 form.append(submit);
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  submit.disabled=true;
  const selected=kind, id=++loading;
  try{
   const saved=await request(endpoint('state',{},selected),'PUT',{
    name:current.state.name,grossKg:current.state.grossKg,version:current.state.version,
    [name]:new FormData(form).get(name)
   });
   if(id!==loading)return;
   current=saved;
   status.textContent='Данные сохранены · '+current.profile.name;
   navigate(next);
  }catch(error){if(id===loading)showError(error);}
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

function render(){
 for(const control of sections){
  if(control.dataset.section===section)control.setAttribute('aria-current','page');
  else control.removeAttribute('aria-current');
 }
 const {profile,record,calculation,history}=current;
 const amount=new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(Number(calculation.feeKopecks)/100);
 if(section==='organization'){
  workspace.replaceChildren(node('h2','Организация'),node('p','Реквизиты и виды деятельности'),
   node('p',kind==='producer'?'Производство товаров':kind==='importer'?'Импорт из ЕАЭС':'Импорт не из ЕАЭС'),node('p','Демонстрационные реквизиты · ИНН '+profile.inn),
   edit('Наименование','name',profile.name,'accounting'));
 }else if(section==='overview'){
  workspace.replaceChildren(node('h2','Обзор'),table(['Показатель','Значение'],[
   ['Позиций в учёте','1'],['Масса товаров',record.grossKg+' кг'],['Расчёт экосбора',amount],['Сохранённые версии',String(history.length)]
  ]),button('Открыть учёт',()=>navigate('accounting')));
 }else if(section==='accounting'){
  workspace.replaceChildren(node('h2','Учёт'),table(['Товар','Код','Источник','Масса'],[
   [record.name,record.okpd??record.tnved,kind==='producer'?'Учебный производственный документ':kind==='importer'?'Учебная поставка из ЕАЭС':'Учебная поставка эксперимента № 750',record.grossKg+' кг']
  ]),edit('Масса, кг','grossKg',record.grossKg,'calculation','number'));
 }else if(section==='calculation'){
  workspace.replaceChildren(node('h2','Расчёт'),table(['Показатель','Значение'],[
   ['Исходная масса',record.grossKg+' кг'],['Норматив',calculation.normPercent+' %'],
   ['Масса по нормативу',calculation.requiredKg+' кг'],['Утилизация по учебному акту',calculation.recycledKg+' кг'],['Экологический сбор',amount],
   ['Источник ставок','ПП № 1041 · редакция '+calculation.sourceRevision]
  ]),button('Перейти к отчётности',()=>navigate('reports')));
 }else{
  const forms=current.forms.map(id=>{
   const title=formNames[id];
   const action=button('Подготовить черновик',async()=>{
    action.disabled=true;
    const selected=kind;
    try{
     const saved=await request(endpoint('report',{form:id},selected),'POST');
     if(selected===kind){await load();status.textContent='Сохранена версия '+saved.revision.version+'.';}
    }catch(error){if(selected===kind)showError(error);}
    finally{action.disabled=false;}
   });
   return [title,action];
  });
  const historical=history.filter(item=>reportSection==='Документы'?item.report_id.startsWith('act762-'):!item.report_id.startsWith('act762-')).map(item=>{
   const isAct=item.report_id.startsWith('act762-');
   const file=format=>endpoint(isAct?'act':'report',{[isAct?'act':'form']:item.report_id,version:item.version,format});
   return [isAct?'Акт утилизации № 762':formNames[item.report_id],String(item.version),
    link('HTML',file('html')),link('XLSX',file('xlsx'))];
  });
  const tabs=node('nav');
  tabs.setAttribute('aria-label','Разделы отчётности');
  for(const name of ['Формы','Документы','Требования','Календарь']){
   const tab=button(name,()=>{reportSection=name;render();});
   if(reportSection===name)tab.setAttribute('aria-current','page');
   tabs.append(tab);
  }
  workspace.replaceChildren(node('h2','РОП-Отчётность'),node('p','Подготовка отчётов и подтверждающих документов'),tabs);
  if(reportSection==='Требования'){
   workspace.append(node('p','Требования Росприроднадзора отсутствуют в учебном примере.'));
  }else if(reportSection==='Календарь'){
   workspace.append(table(['Событие','Срок'],[['Годовая отчётность за 2026 год','15.04.2027']]));
  }else{
   workspace.append(reportSection==='Документы'?actDocuments():table(['Форма','Действие'],forms),
    node('h3','История черновиков'),
    historical.length?table(['Форма','Версия','Печать','Таблица'],historical):node('p','Черновики ещё не сохранены.'));
  }
 }
}
for(const control of sections)control.addEventListener('click',()=>navigate(control.dataset.section));
selector.addEventListener('change',()=>{
 kind=selector.value;
 current=null;
 workspace.replaceChildren();
 load(true).catch(showError);
});

const help=root.querySelector('#help'),helpToggle=root.querySelector('#help-toggle');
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
help.replaceChildren(node('h2','Путеводитель по РОП'),node('p','Найдите решение для вашей ситуации'),
 node('label','Поиск по материалам',search),filters,
 node('p','Восстановлено 8 вопросов и 3 текста ответов.'),results);
helpToggle.addEventListener('click',()=>{
 help.hidden=!help.hidden;
 helpToggle.setAttribute('aria-expanded',String(!help.hidden));
 if(!help.hidden){renderHelp();search.focus();}
});
search.addEventListener('input',renderHelp);
selector.addEventListener('change',renderHelp);
load(true).catch(showError);
