import {createHash} from 'node:crypto';

const organizationId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const adminVpsAuthOrigin='http://127.0.0.1:10001';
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

export function createMirlexAuthProvider(origin,transport=fetch){
 const issuer=new URL(origin);
 const native=issuer.origin===adminVpsAuthOrigin;
 if((issuer.protocol!=='https:'&&!native)||issuer.href!==issuer.origin+'/'||issuer.username||issuer.password)
  throw Error('MIRLEX_AUTH_CONFIGURATION_INVALID');
 const send=(path,options={})=>transport(new URL((native?'/':'/api/test/')+path,issuer),{
  ...options,redirect:'error',signal:AbortSignal.timeout(6000)
 });
 const tokenHeaders=token=>native?{cookie:'__Host-mirlex_session='+token}:{authorization:'Bearer '+token};
 const originHeader=native?{origin:'https://mirlex.pro'}:{};
 return {
  async organizations(token){
   if(typeof token!=='string'||!sessionToken.test(token))return null;
   const response=await send(native?'auth/session':'organizations',{headers:tokenHeaders(token)});
   if(response.status===401||response.status===403)return null;
   if(!response.ok)throw Error('MIRLEX_AUTH_UNAVAILABLE');
   const payload=await response.json();
   if((native&&payload?.authenticated!==true)||!Array.isArray(payload?.organizations)||payload.organizations.some(item=>
    typeof item?.id!=='string'||!organizationId.test(item.id)))return null;
   return payload.organizations;
  },
  async authenticate({email,password}={}){
   if(typeof email!=='string'||typeof password!=='string'||!email.trim()||email.length>254||!password||password.length>256)return null;
   const response=await send('auth/login',{method:'POST',headers:{'content-type':'application/json',...originHeader},
    body:JSON.stringify({email:email.trim(),password})});
   if([400,401,403].includes(response.status))return null;
   if(!response.ok)throw Error('MIRLEX_AUTH_UNAVAILABLE');
   const payload=await response.json();
   if(native&&payload?.ok!==true)return null;
   const token=native?response.headers.getSetCookie().find(value=>value.startsWith('__Host-mirlex_session='))
    ?.split(';')[0].slice('__Host-mirlex_session='.length):payload?.session_token;
   return typeof token==='string'&&sessionToken.test(token)?token:null;
  },
  async logout(token){
   if(typeof token!=='string'||!sessionToken.test(token))return true;
   const response=await send('auth/logout',{method:'POST',headers:{...tokenHeaders(token),...originHeader}});
   return response.ok||response.status===401;
  }
 };
}

export function createMirlexAuth(origin,organizations,transport=fetch){
 const provider=createMirlexAuthProvider(origin,transport);
 const allowed=new Set(organizations);
 if(!allowed.size||[...allowed].some(id=>!organizationId.test(id)))
  throw Error('MIRLEX_AUTH_CONFIGURATION_INVALID');
 async function resolve(token){
  const items=await provider.organizations(token);
  if(items?.length!==1||!allowed.has(items[0].id))return null;
  return {organizationId:'mirlex:'+items[0].id,subjectId:'session:'+createHash('sha256').update(token).digest('hex')};
 }
 return {
  resolve,
  async login(credentials){
   const token=await provider.authenticate(credentials);
   if(!token)return null;
   let identity;
   try{identity=await resolve(token);}
   finally{if(!identity)await provider.logout(token).catch(()=>{});}
   return identity?token:null;
  },
  logout:provider.logout
 };
}
