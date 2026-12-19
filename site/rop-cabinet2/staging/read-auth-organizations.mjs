import {readFileSync} from 'node:fs';
import {createMirlexAuthProvider} from './mirlex-auth.mjs';

let token,provider;
try{
 const [email,password,ending,...extra]=readFileSync(0,'utf8').split('\n');
 if(extra.length||ending!=='')throw Error('MIRLEX_AUTH_INPUT_INVALID');
 provider=createMirlexAuthProvider(process.argv[2]);
 token=await provider.authenticate({email,password});
 if(!token)throw Error('MIRLEX_ACCESS_DENIED');
 const items=await provider.organizations(token);
 if(!items?.length)throw Error('MIRLEX_ORGANIZATION_REQUIRED');
 // Membership lookup does not write or expand the approved organization list.
 process.stdout.write(items.map(({id})=>id).join('\n')+'\n');
}catch(error){
 console.error(/^(?:MIRLEX_[A-Z_]+)$/.test(error.message)?error.message:'MIRLEX_AUTH_UNAVAILABLE');
 process.exitCode=1;
}finally{
 if(token){
  const revoked=await provider.logout(token).catch(()=>false);
  if(!revoked){console.error('MIRLEX_LOGOUT_UNCONFIRMED');process.exitCode=1;}
 }
}
