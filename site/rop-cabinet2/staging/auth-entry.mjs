const form=document.querySelector('#mirlex-login');
const status=document.querySelector('#status');
const submit=form.querySelector('button');
const cabinet='https://mirlex.pro/rop-cabinet2';
const session='./api/session?scenario=work';
const confirmSession=async()=>{
 const result=await fetch(session,{cache:'no-store'});
 if(!result.ok)throw Error('MIRLEX_AUTH_UNAVAILABLE');
 return (await result.json()).authenticated===true;
};
function enter(){
 if(window.parent===window)location.assign(cabinet);
 else window.parent.postMessage('mirlex:cabinet2:authenticated',new URL(cabinet).origin);
}
form.addEventListener('submit',async event=>{
 event.preventDefault();
 submit.disabled=true;
 status.textContent='';
 try{
  const result=await fetch(session,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify(Object.fromEntries(new FormData(form)))});
  if(result.status===403){status.textContent='Проверьте реквизиты входа и право на кабинет № 2.';return;}
  if(!result.ok)throw Error('MIRLEX_AUTH_UNAVAILABLE');
  form.reset();
  if(await confirmSession())enter();
  else status.textContent='Браузер не сохранил сессию. Откройте кабинет в отдельной вкладке и войдите там.';
 }catch{status.textContent='Сервис входа MIRLEX временно недоступен.';}
 finally{submit.disabled=false;}
});
confirmSession().then(active=>{if(active)enter();}).catch(()=>{
 status.textContent='Сервис входа MIRLEX временно недоступен.';
});
