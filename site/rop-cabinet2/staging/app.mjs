const root=document.querySelector('#mirlex-cabinet2');
const workspace=root.querySelector('#workspace');
const status=root.querySelector('#status');
const selector=root.querySelector('#scenario');
const sections=[...root.querySelectorAll('[data-section]')];
const formNames={PP741_APP1:'Отчётность о массе товаров и упаковки',PP742_APP1:'Отчётность об утилизации',PP1990_APP1:'Расчёт экологического сбора'};
const stateErrors={STATE_CONFLICT:'Данные изменились. Обновите страницу перед сохранением.',
 INVALID_INPUT:'Укажите название и положительную массу в целых килограммах.',
 STAGING_SERVER_ERROR:'Тестовый сервер временно недоступен.'};
let section='organization',kind='producer',current,loading=0;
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
 if(type==='number')Object.assign(input,{min:1,max:99999999,step:1});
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
function render(){
 for(const control of sections){
  if(control.dataset.section===section)control.setAttribute('aria-current','page');
  else control.removeAttribute('aria-current');
 }
 const {profile,record,calculation,history}=current;
 const amount=new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(Number(calculation.feeKopecks)/100);
 if(section==='organization'){
  workspace.replaceChildren(node('h2','Организация'),node('p','Реквизиты и виды деятельности'),
   node('p',kind==='producer'?'Производство товаров':'Импорт из ЕАЭС'),node('p','Демонстрационные реквизиты · ИНН '+profile.inn),
   edit('Наименование','name',profile.name,'accounting'));
 }else if(section==='overview'){
  workspace.replaceChildren(node('h2','Обзор'),table(['Показатель','Значение'],[
   ['Позиций в учёте','1'],['Масса товаров',record.grossKg+' кг'],['Расчёт экосбора',amount],['Сохранённые версии',String(history.length)]
  ]),button('Открыть учёт',()=>navigate('accounting')));
 }else if(section==='accounting'){
  workspace.replaceChildren(node('h2','Учёт'),table(['Товар','Код','Источник','Масса'],[
   [record.name,record.okpd??record.tnved,kind==='producer'?'Учебный производственный документ':'Учебная поставка из ЕАЭС',record.grossKg+' кг']
  ]),edit('Масса, кг','grossKg',record.grossKg,'calculation','number'));
 }else if(section==='calculation'){
  workspace.replaceChildren(node('h2','Расчёт'),table(['Показатель','Значение'],[
   ['Исходная масса',record.grossKg+' кг'],['Норматив',calculation.normPercent+' %'],
   ['Масса по нормативу',calculation.requiredKg+' кг'],['Утилизация по учебному акту',calculation.recycledKg+' кг'],['Экологический сбор',amount],
   ['Источник ставок','ПП № 1041 · редакция '+calculation.sourceRevision]
  ]),button('Перейти к отчётности',()=>navigate('reports')));
 }else{
  const forms=Object.entries(formNames).map(([id,title])=>{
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
  const historical=history.map(item=>[
   formNames[item.report_id],String(item.version),
   link('HTML',endpoint('report',{form:item.report_id,version:item.version,format:'html'})),
   link('XLSX',endpoint('report',{form:item.report_id,version:item.version,format:'xlsx'}))
  ]);
  workspace.replaceChildren(node('h2','Отчётность'),node('p','Подготовка черновиков из учёта и расчёта'),
   table(['Форма','Действие'],forms),node('h3','История черновиков'),
   historical.length?table(['Форма','Версия','Печать','Таблица'],historical):node('p','Черновики ещё не сохранены.'),
   node('p','ПП № 750 и загрузка актов № 762 пока доступны на уровне серверных модулей. ПП № 1486 и № 1991 подключаются отдельно.'));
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
const articles=[
 ['Как определить массу импортной упаковки?','importer','Масса определяется отдельно по каждому виду упаковки с использованием документально обоснованных исходных данных. Проверьте упаковочный лист, спецификацию, декларацию при наличии и результаты взвешивания.','https://www.consultant.ru/document/cons_doc_LAW_477761/'],
 ['Как проверить товар по РОП?','all','Сопоставьте наименование и код товара с перечнем ПП № 2414. Для импорта проверьте код ТН ВЭД ЕАЭС и описание позиции.','https://www.consultant.ru/document/cons_doc_LAW_466690/'],
 ['Как проверить акт утилизации?','all','Сверьте реквизиты, площадку, период и строки отходов, сырья и продукции с формой приказа № 762. В учебной сборке автоматический зачёт закрыт.','https://rpn.gov.ru/activity/rop/form-utilization/']
];
const search=node('input');
search.type='search';
search.placeholder='Масса упаковки, классификация, акт утилизации';
const results=node('div');
function renderHelp(){
 const query=search.value.toLowerCase().trim();
 const entries=articles.filter(([title,role,answer])=>(role==='all'||role===kind)&&
  (title+' '+answer).toLowerCase().includes(query));
 results.replaceChildren(...entries.map(([title,,answer,source])=>node('details',null,node('summary',title),
  node('p',answer),link('Источник',source))));
 if(!entries.length)results.append(node('p','Материалы не найдены.'));
}
help.replaceChildren(node('h2','Путеводитель по РОП'),node('label','Поиск по материалам',search),results);
helpToggle.addEventListener('click',()=>{
 help.hidden=!help.hidden;
 helpToggle.setAttribute('aria-expanded',String(!help.hidden));
 if(!help.hidden){renderHelp();search.focus();}
});
search.addEventListener('input',renderHelp);
selector.addEventListener('change',renderHelp);
load(true).catch(showError);
