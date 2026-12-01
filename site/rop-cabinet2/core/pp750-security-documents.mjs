import {readFileSync} from 'node:fs';
import {experiment750} from './experiment-core.mjs';
import {reportOrganization} from './report-organization.mjs';

const template=readFileSync(new URL('../data/surety299-template.html',import.meta.url),'utf8');
const text=value=>typeof value==='string'&&value.trim().length>0;
const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
 Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const amount=value=>typeof value==='string'&&/^[1-9]\d{0,19}$/.test(value);
const blocked=reason=>({status:'BLOCKED',reason});
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({
 '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[char]);
const formatAmount=kopecks=> (BigInt(kopecks)/100n)+' руб. '+(BigInt(kopecks)%100n).toString().padStart(2,'0')+' коп.';
const html=(title,body)=>'<!doctype html><html lang="ru"><meta charset="utf-8"><title>'+escape(title)+
 '</title><style>body{font:14px serif;max-width:900px;margin:2em auto}table{width:100%;border-collapse:collapse;table-layout:fixed}td{padding:3px;overflow-wrap:anywhere;vertical-align:top}.ordw-center{text-align:center}.ordw-right{text-align:right}p{margin:.4em 0}tr{break-inside:avoid}@media print{body{margin:0}}</style>'+body+'</html>';

function shipmentContext({organizationId,organization,shipment,fee,serverEvidenceVerified}){
 const profile=reportOrganization(organization,organizationId);
 if(serverEvidenceVerified!==true||!profile?.roles.includes('importer')||!shipment||
    shipment.organizationId!==organizationId||!text(shipment.id)||shipment.verified!==true||
    !text(shipment.declarationReference))return blocked('VERIFIED_SHIPMENT_REQUIRED');
 const route=experiment750(shipment);
 if(route.status!=='APPLICABLE'||!route.beforeRelease)return blocked('PRE_RELEASE_EXPERIMENT_REQUIRED');
 if(!fee||fee.organizationId!==organizationId||fee.shipmentId!==shipment.id||fee.verified!==true||
    !text(fee.calculationReference)||!amount(fee.kopecks))return blocked('VERIFIED_FEE_REQUIRED');
 return {profile,shipment,fee};
}

export function build750IntentNotice(input={}){
 const context=shipmentContext(input);
 if(!context.profile)return context;
 const {profile,shipment,fee}=context;
 const {noticeDate,security}=input;
 if(!date(noticeDate)||noticeDate>=shipment.releaseDate)return blocked('NOTICE_BEFORE_RELEASE_REQUIRED');
 if(!security||security.organizationId!==profile.id||security.shipmentId!==shipment.id||
    security.originalVerified!==true||!text(security.documentId)||!text(security.number)||
    !['bank_guarantee','surety'].includes(security.kind)||!date(security.issuedOn)||security.issuedOn>noticeDate||
    !date(security.expiresOn)||security.expiresOn<`${Number(security.issuedOn.slice(0,4))+1}-10-15`||
    !amount(security.kopecks)||BigInt(security.kopecks)!==BigInt(fee.kopecks)||
    (security.kind==='surety'?security.recyclerRegistryVerified!==true:security.bankEligibilityVerified!==true))
  return blocked('QUALIFYING_SECURITY_REQUIRED');
 const title='Уведомление о намерении самостоятельной утилизации отходов от использования товаров';
 const fields=[
  ['Дата',noticeDate],['Импортёр',profile.name],['ИНН',profile.inn],['ОГРН / ОГРНИП',profile.ogrn],
  ['Адрес',profile.address],['Таможенная декларация',shipment.declarationReference],
  ['Планируемая дата выпуска',shipment.releaseDate],['Расчёт экологического сбора',fee.calculationReference],
  ['Размер экологического сбора',formatAmount(fee.kopecks)],
  ['Обеспечение',security.kind==='surety'?'Договор поручительства':'Банковская гарантия'],
  ['Номер и дата',security.number+' от '+security.issuedOn],['Действует до',security.expiresOn],
  ['Сумма обеспечения',formatAmount(security.kopecks)],['Приложение',security.documentId]
 ];
 const body='<h1>'+title+'</h1><p>Импортёр уведомляет о намерении обеспечить самостоятельную утилизацию отходов от использования товаров, в том числе товаров в упаковке, по указанной поставке.</p>'+
  fields.map(([label,value])=>'<p><strong>'+label+'</strong> '+escape(value)+'</p>').join('');
 return {status:'DOCUMENT_READY',documentId:'PP750_INTENT_NOTICE',fileName:'pp750-intent-notice.html',
  content:html(title,body),attachmentIds:[security.documentId],requiresSignature:true};
}

function partyValid(party){
 return party?.verified===true&&['name','address','inn','ogrn','representative','authority','signer',
  'account','bank','correspondentAccount','bik'].every(key=>text(party[key]))&&
  /^\d{10}(?:\d{2})?$/.test(party.inn)&&/^\d{13}(?:\d{2})?$/.test(party.ogrn)&&
  (party.kpp==null||/^\d{9}$/.test(party.kpp))&&/^\d{20}$/.test(party.account)&&
  /^\d{20}$/.test(party.correspondentAccount)&&/^\d{9}$/.test(party.bik);
}

export function build750SuretyAgreement(input={}){
 const context=shipmentContext(input);
 if(!context.profile)return context;
 const {profile,shipment,fee}=context;
 const {place,contractDate,expiresOn,creditor,debtor,surety}=input;
 if(!text(place)||!date(contractDate)||contractDate>=shipment.releaseDate||!date(expiresOn)||
    expiresOn<`${Number(contractDate.slice(0,4))+1}-10-15`)return blocked('SURETY_TERM_REQUIRED');
 if(![creditor,debtor,surety].every(partyValid)||creditor.authorityType!=='rpn'||
    debtor.organizationId!==profile.id||debtor.name!==profile.name||debtor.address!==profile.address||
    debtor.inn!==profile.inn||debtor.ogrn!==profile.ogrn||(debtor.kpp??null)!==(profile.kpp??null)||
    surety.inn===debtor.inn||surety.registryVerified!==true||!text(surety.registryNumber))
  return blocked('VERIFIED_SURETY_PARTIES_REQUIRED');
 const values={place,date:contractDate.split('-').reverse().join('.')};
 for(const [role,party] of Object.entries({creditor,debtor,surety})){
  for(const [key,value] of Object.entries(party))values[role+key[0].toUpperCase()+key.slice(1)]=value;
 }
 const body=template.replace(/\{\{([A-Za-z]+)\}\}/g,(_,key)=>escape(values[key]??''));
 const scope=[['Таможенная декларация',shipment.declarationReference],
  ['Расчет экологического сбора',fee.calculationReference],['Сумма обеспечения',formatAmount(fee.kopecks)],
  ['Дата окончания обеспечения',expiresOn],['Номер записи в реестре утилизаторов',surety.registryNumber]];
 const annex='<section><h2>Сведения об обеспечиваемом обязательстве</h2>'+
  scope.map(([label,value])=>'<p><strong>'+label+'</strong> '+escape(value)+'</p>').join('')+'</section>';

 return {status:'DOCUMENT_READY',documentId:'SURETY_299',fileName:'surety-299.html',
  content:html('Проект договора поручительства',body+annex),requiresSignature:true,
  scope:{shipmentId:shipment.id,calculationReference:fee.calculationReference,
   securedKopecks:fee.kopecks,expiresOn,registryNumber:surety.registryNumber}};
}
