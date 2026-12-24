import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {actWordPreview} from './specialized-accounting.mjs';
import {readWordText,readOrganizationCard} from './work-file-import.mjs';

let running=0;
export const parseOrganizationCard=file=>parseWord(file,'organization');
export const parseActWord=file=>parseWord(file,'act');
async function parseWord(file,mode){
 if(running>=2)throw Error('WORD_IMPORT_BUSY');
 running++;
 let worker;
 try{
  worker=new Worker(new URL(import.meta.url),{workerData:{...file,mode},resourceLimits:{maxOldGenerationSizeMb:64,maxYoungGenerationSizeMb:16}});
  return await new Promise((resolve,reject)=>{
   function settle(callback,value){clearTimeout(timer);callback(value);}
   const timer=setTimeout(()=>settle(reject,Error('WORD_IMPORT_TIMEOUT')),6000);
   worker.once('message',message=>message.ok?settle(resolve,message.result):settle(reject,Error('INVALID_WORD_CARD')));
   worker.once('error',()=>settle(reject,Error('INVALID_WORD_CARD')));
   worker.once('exit',()=>settle(reject,Error('INVALID_WORD_CARD')));
  });
 }finally{
  try{if(worker)await worker.terminate();}
  finally{running--;}
 }
}

if(!isMainThread){
 try{
  const file={...workerData,buffer:Buffer.from(workerData.buffer)};
  const result=workerData.mode==='act'?actWordPreview(await readWordText(file)):await readOrganizationCard(file);
  parentPort.postMessage({ok:true,result});
 }catch{parentPort.postMessage({ok:false});}
}
