import {readFileSync} from 'node:fs';
import {accountLinks,createMirlexAuth} from './mirlex-auth.mjs';

try{
 const [origin,rawOrganizations,register,recovery,ending,...extra]=readFileSync(0,'utf8').split('\n');
 if(extra.length||ending!==''||[origin,rawOrganizations,register,recovery].some(value=>
  typeof value!=='string'||value.length>4096||/[\u0000-\u001f\u007f]/.test(value)))
  throw Error('MIRLEX_AUTH_INPUT_INVALID');
 const organizations=rawOrganizations.split(',').map(id=>id.trim());
 createMirlexAuth(origin,organizations);
 const [registerUrl,recoveryUrl]=accountLinks(origin,register,recovery,key=>{throw Error(key+'_INVALID');});
 const values={
  MIRLEX_CABINET2_MODE:'authenticated',
  MIRLEX_STAGING_PUBLIC_URL:'https://core.mirlex.pro/rop-cabinet2/',
  MIRLEX_TILDA_ORIGIN:'https://mirlex.pro',
  MIRLEX_CABINET2_AUTH_ORIGIN:new URL(origin).origin,
  MIRLEX_CABINET2_AUTH_ORGANIZATIONS:organizations.join(','),
  MIRLEX_CABINET2_REGISTER_URL:registerUrl??'',
  MIRLEX_CABINET2_RECOVERY_URL:recoveryUrl??''
 };
 for(const [key,value] of Object.entries(values))
  process.stdout.write(key+'='+JSON.stringify(value)+'\n');
}catch(error){
 console.error(/^[A-Z_]+$/.test(error.message)?error.message:'MIRLEX_AUTH_INPUT_INVALID');
 process.exitCode=1;
}
