import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {request} from 'node:http';
import {createServer} from 'node:https';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateT123} from './t123.mjs';

const port=Number(process.env.MIRLEX_TILDA_FIXTURE_PORT||3040);
const upstream=Number(process.env.MIRLEX_STAGING_PORT||3039);
const cabinetHost='127.0.0.1',tildaHost='127.0.0.2';
const cabinetUrl='https://'+cabinetHost+':'+port+'/cabinet2/';
const tildaOrigin='https://'+tildaHost+':'+port;
const temp=mkdtempSync(join(tmpdir(),'mirlex-cabinet2-tls-'));
const key=join(temp,'key.pem'),cert=join(temp,'cert.pem');
let tls;
try{
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
  '-subj','/CN=Cabinet 2 browser test','-addext','subjectAltName=IP:'+cabinetHost+',IP:'+tildaHost,
  '-keyout',key,'-out',cert],{stdio:'ignore'});
 tls={key:readFileSync(key),cert:readFileSync(cert)};
}finally{rmSync(temp,{force:true,recursive:true});}

const response='<!doctype html><html lang="ru"><meta charset="utf-8">'+
 '<meta name="viewport" content="width=device-width, initial-scale=1">'+
 '<title>T123 · Кабинет № 2</title>'+generateT123(cabinetUrl)+'</html>';
createServer(tls,(_req,res)=>{
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
 res.end(response);
}).listen(port,tildaHost,()=>console.log(tildaOrigin));

createServer(tls,(req,res)=>{
 if(!req.url.startsWith('/cabinet2/')){res.writeHead(404).end();return;}
 const forwarded=request({
  host:cabinetHost,port:upstream,path:req.url.slice('/cabinet2'.length),method:req.method,
  headers:{...req.headers,'x-forwarded-proto':'https'}
 },reply=>{
  res.writeHead(reply.statusCode,reply.headers);
  reply.pipe(res);
 });
 forwarded.on('error',()=>res.writeHead(502).end());
 req.pipe(forwarded);
}).listen(port,cabinetHost,()=>console.log(cabinetUrl));
