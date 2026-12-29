import {ACT762_COLUMNS} from '../core/act762-report.mjs';

const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,char=>({
 '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[char]));
const partyFields={
 Identity:'Наименование',Inn:'ИНН',Ogrn:'ОГРН',Okved:'ОКВЭД',Okato:'ОКАТО',
 RegisteredAddress:'Адрес',Representative:'Представитель',Authority:'Основание полномочий',Contact:'Контакты'
};
const rows=entries=>entries.filter(([,value])=>value!=null&&value!=='').map(([label,value])=>
 '<tr><th scope="row">'+escapeHtml(label)+'</th><td>'+escapeHtml(value)+'</td></tr>').join('');

export function exportAct762Intake({version,snapshot},format){
 const {act,original,contract}=snapshot;
 const metadata={status:'STAGING_EXPORT_PACKAGE',encoding:'utf8',officialReportAllowed:false,canFileWithAuthority:false,
  fileName:'ACT762-'+act.reportingYear+'-v'+version+'-technical.'+format};
 if(format==='json')return {...metadata,mime:'application/json',
  content:JSON.stringify({schema:'mirlex.act762-technical-draft.v1',version,snapshot},null,2)};
 const party=(prefix,title)=>'<h2>'+title+'</h2><table>'+rows(Object.entries(partyFields).map(([field,label])=>
  [label,act[prefix+field]]))+'</table>';
 const sites=act.sites.map(site=>'<h2>Площадка утилизации</h2><table>'+rows([
  ['Адрес',site.siteAddress],['Кадастровый номер',site.siteCadastralNumber],['ОКТМО',site.siteOktmo],
  ['Идентификатор площадки',site.registrySiteId]
 ])+'</table><table><thead><tr>'+ACT762_COLUMNS.map(column=>'<th scope="col">'+escapeHtml(column.label)+'</th>').join('')+
  '</tr></thead><tbody>'+site.rows.map(row=>'<tr>'+ACT762_COLUMNS.map(column=>'<td>'+escapeHtml(row[column.key])+'</td>').join('')+
  '</tr>').join('')+'</tbody></table>').join('');
 const content='<!doctype html><html lang="ru"><meta charset="utf-8"><title>Черновик акта № 762</title>'+
  '<style>body{font:14px sans-serif;margin:1.5rem}table{border-collapse:collapse;margin-bottom:1rem}th,td{border:1px solid #aaa;padding:.4rem;text-align:left;overflow-wrap:anywhere}main{overflow-x:auto}@page{size:A4 landscape}@media print{tr{break-inside:avoid}}</style>'+
  '<main><h1>Технический черновик акта утилизации по приказу № 762</h1>'+
  '<p>НЕ ДЛЯ ПОДАЧИ. Масса к зачёту не принята.</p><table>'+rows([
   ['Версия',version],['Отчётный год',act.reportingYear],['Номер акта',act.actNumber],['Дата акта',act.actDate],
   ['Место составления',act.place],['Начало периода',act.periodStart],['Окончание периода',act.periodEnd],
   ['Утилизация на собственной инфраструктуре',act.ownInfrastructure?'Да':'Нет'],
   ['Номер в реестре',act.registryNumber],['Лицензия или основание отсутствия',act.licenseDetailsOrNotRequired],
   ['Оригинал',original?.fileName??original?.documentId],['Версия оригинала',original?.version]
  ])+'</table>'+party('executor','Исполнитель')+(act.ownInfrastructure?'':party('customer','Заказчик')+'<table>'+rows([
   ['Роль заказчика',{producer:'Производитель',importer:'Импортёр',both:'Производитель и импортёр'}[act.customerRole]],
   ['Номер договора',act.contractNumber],['Дата договора',act.contractDate],['Версия сохранённого договора',contract?.version]
  ])+'</table>')+sites+'</main></html>';
 return {...metadata,mime:'text/html;charset=utf-8',content};
}
