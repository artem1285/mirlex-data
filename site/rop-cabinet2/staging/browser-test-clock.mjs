// Browser CI uses a reproducible date for the 2026 pre-release fixtures.
// No clock changes in the running cabinet or in production databases.
import {basename} from 'node:path';
if(basename(process.argv[1]??'')==='server.mjs'){
 const database=new URL(process.env.MIRLEX_STAGING_DATABASE_URL??'postgres://localhost/unknown');
 if(database.pathname!=='/mirlex_cabinet2_test')throw Error('Browser test clock requires isolated test database');
 const ActualDate=globalThis.Date;
 const origin=ActualDate.now();
 const reference=ActualDate.parse('2026-12-17T12:00:00Z');
 const clock=()=>reference+ActualDate.now()-origin;
 globalThis.Date=new Proxy(ActualDate,{
  construct(target,args,newTarget){return Reflect.construct(target,args.length?args:[clock()],newTarget);},
  apply(){return new ActualDate(clock()).toString();},
  get(target,key,receiver){return key==='now'?clock:Reflect.get(target,key,receiver);}
 });
}
