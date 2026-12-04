import {createHash} from 'node:crypto';

const organizationId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const sessionToken=/^[A-Za-z0-9_-]{32,180}$/;

// These are published user-facing pages of the existing provider.
export function accountLinks(issuer,registration,recovery,invalid=()=>{}){
 const allowed=new Set(['https://mirlex.pro',new URL(issuer).origin]);
 return [registration,recovery].map((raw,index)=>{
  if(!raw)return null;
  try{
   const url=new URL(raw);
   if(url.protocol==='https:'&&allowed.has(url.origin)&&!url.username&&!url.password&&!url.search&&!url.hash)
    return url.href;
  }catch{}
  invalid(['MIRLEX_CABINET2_REGISTER_URL','MIRLEX_CABINET2_RECOVERY_URL'][index]);
  return null;
 });
}

export function createMirlexAuth(origin,organizations,transport=fetch){
 const issuer=new URL(origin);
 const allowed=new Set(organizations);
 if(issuer.protocol!=='https:'||issuer.href!==issuer.origin+'/'||
    issuer.username||issuer.password||!allowed.size||[...allowed].some(id=>!organizationId.test(id)))
  throw Error('MIRLEX_AUTH_CONFIGURATION_INVALID');
 const send=(path,options={})=>transport(new URL('/api/test/'+path,issuer),{
  ...options,redirect:'error',signal:AbortSignal.timeout(6000)
 });
 async function resolve(token){
  if(typeof token!=='string'||!sessionToken.test(token))return null;
  const response=await send('organizations',{headers:{authorization:'Bearer '+token}});
  if(response.status===401||response.status===403)return null;
  if(!response.ok)throw Error('MIRLEX_AUTH_UNAVAILABLE');
  const payload=await response.json();
  const items=payload?.organizations;
  if(!Array.isArray(items)||items.length!==1||!allowed.has(items[0]?.id))return null;
  return {organizationId:'mirlex:'+items[0].id,subjectId:'session:'+createHash('sha256').update(token).digest('hex')};
 }
 return {
  resolve,
  async login({email,password}={}){
   if(typeof email!=='string'||typeof password!=='string'||!email.trim()||email.length>254||!password||password.length>256)return null;
   const response=await send('auth/login',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({email:email.trim(),password})});
   if([400,401,403].includes(response.status))return null;
   if(!response.ok)throw Error('MIRLEX_AUTH_UNAVAILABLE');
   const payload=await response.json();
   const token=payload?.session_token;
   if(!await resolve(token))return null;
   return token;
  },
  async logout(token){
   if(typeof token!=='string'||!sessionToken.test(token))return true;
   const response=await send('auth/logout',{method:'POST',headers:{authorization:'Bearer '+token}});
   return response.ok||response.status===401;
  }
 };
}
