import {pathToFileURL} from 'node:url';
export function httpsStagingUrl(raw,{originOnly=false}={}){
 const url=new URL(raw);
 if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||
    !/^[a-z0-9.-]+$/.test(url.hostname)||!url.hostname.includes('.')||
    /(?:\.local|\.invalid|\.example|\.test)$/.test(url.hostname)||
    (originOnly&&url.pathname!=='/'))throw Error('APPROVED_HTTPS_URL_REQUIRED');
 if(!url.pathname.endsWith('/'))url.pathname+='/';
 return url;
}
export function generateT123(raw){
 const url=httpsStagingUrl(raw).href.replaceAll('&','&amp;').replaceAll('"','&quot;');
 return '<iframe title="MIRLEX | Кабинет производителя и импортёра" src="'+url+
  '" width="100%" height="900" loading="lazy" referrerpolicy="no-referrer" style="border:0"></iframe>\n'+
  '<a href="'+url+'" target="_blank" rel="noopener noreferrer">Открыть кабинет в отдельной вкладке</a>\n';
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const url=process.argv[2]??process.env.MIRLEX_STAGING_PUBLIC_URL;
 if(!url)throw Error('MIRLEX_STAGING_PUBLIC_URL is required');
 process.stdout.write(generateT123(url));
}
