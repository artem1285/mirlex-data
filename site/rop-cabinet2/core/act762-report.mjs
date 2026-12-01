// Manufacturer/importer act intake: reviewed data + original document reference.
// No automated signature verification or legal mass credit is implied.
import form762 from '../data/act762-form.staging.json' with {type:'json'};
import {checkAct762Accounting} from './act762-accounting.mjs';
import {validateActShape} from './act762-shape.mjs';
import {check742Act} from './pp742-rules.mjs';
import {checkRegistryEvidence} from './recycler-evidence.mjs';
const source={issuer:'Минприроды России',number:762,date:'2023-11-15',effectiveFrom:'2024-03-01',effectiveUntilExclusive:'2030-03-01',url:form762.source,rpn:'https://rpn.gov.ru/activity/rop/form-utilization/'};
const keys=['inputName','inputCode','hazardClass','ropGroup','acceptedKg','productName','productOkpd2','standardDocument','productKg','secondaryName','secondaryOkpd2','secondaryUsedKg'];
const labels=['Наименование отхода или вторичного сырья','Код ФККО или ОКПД 2','Класс опасности','Группа товаров, упаковки','Масса принятого сырья, кг','Наименование продукции','Код ОКПД 2 продукции','Документ, устанавливающий требования к продукции','Масса продукции, кг','Наименование использованного вторичного сырья','Код ОКПД 2 вторичного сырья','Масса использованного вторичного сырья, кг'];
export const ACT762_COLUMNS=keys.map((key,i)=>({key,number:i+1,label:labels[i],statutoryHeading:form762.columns[i].statutoryHeading}));
const str=x=>typeof x==='string'&&x.trim().length>0;
const bad=(reason,issues=[])=>({status:'BLOCKED',reason,issues,creditedMass:null,officialReportAllowed:false,canFileWithAuthority:false});
export function buildAct762Review({organizationId,year,act,original,period,registry,asOf,accounting,sourceIds,manualEntry,intakeVerified,serverEvidenceVerified}={}){
 if(!str(organizationId)||!Number.isInteger(year)||serverEvidenceVerified!==true)return bad('ACT_SCOPE_REQUIRED');
 const manual=manualEntry===true&&intakeVerified===true&&original==null;
 if(!manual&&(!original||original.organizationId!==organizationId||!str(original.documentId)||!str(original.version)||!str(original.fileName)||!['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/msword','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','image/png','image/jpeg'].includes(original.mimeType)||!/^[a-f0-9]{64}$/.test(original.sha256||'')||original.storageVerified!==true||original.extractionReviewed!==true))return bad('ORIGINAL_DOCUMENT_REQUIRED');
 if(!act||act.organizationId!==organizationId||act.reportingYear!==year||!str(act.executorContact)||act.ownInfrastructure===false&&!str(act.customerContact))return bad('ACT_SCOPE_REQUIRED');
 const shape=validateActShape(act);if(shape.status!=='STAGING_SHAPE_PASS')return bad('ACT_SHAPE_REVIEW',shape.issues);
 if(!period||period.actDate!==act.actDate||period.periodStart!==year+'-01-01'||period.periodEnd!==year+'-12-31'||period.external!==!act.ownInfrastructure||act.periodStart<period.periodStart||act.periodEnd>period.periodEnd||period.recyclingDate<act.periodStart||period.recyclingDate>act.periodEnd)return bad('ACT_PERIOD_SCOPE_CONFLICT');
 const p=check742Act(period);if(p.status!=='PRELIMINARY_PASS')return bad(p.reason);
 const reg=checkRegistryEvidence({act,record:registry,asOf});if(reg.status!=='STAGING_EVIDENCE_MATCH')return bad(reg.reason);
 let accountingRows;
 if(intakeVerified===true){
  try{accountingRows=checkAct762Accounting({act,accounting,sourceIds});}
  catch(error){return bad(error.message,[{path:'accounting',reason:error.message,message:'Сверьте договор, строки учёта, соответствие конвертеру и доступную массу.'}]);}
 }
 const sites=act.sites.map(s=>({siteAddress:s.siteAddress,siteCadastralNumber:s.siteCadastralNumber,siteOktmo:s.siteOktmo,columns:ACT762_COLUMNS,rows:s.rows.map(r=>({id:r.id,...(accountingRows?{sourceRefs:accountingRows.filter(x=>x.rowId===r.id).map(x=>x.documentId)}:{}),cells:ACT762_COLUMNS.map(c=>({...c,value:r[c.key]??null}))}))}));
 const fields=Object.fromEntries(['place','periodStart','periodEnd','executorIdentity','executorInn','executorOgrn','executorOkved','executorOkato','executorRegisteredAddress','executorRepresentative','executorAuthority','executorContact','licenseDetailsOrNotRequired','ownInfrastructure','registryNumber','customerIdentity','customerInn','customerOgrn','customerOkved','customerOkato','customerRegisteredAddress','customerRepresentative','customerAuthority','customerContact','customerRole','contractNumber','contractDate'].filter(k=>act[k]!=null).map(k=>[k,act[k]]));
 return {status:'STAGING_ACT_REVIEW_PASS',fields,formId:'ACT762',organizationId,year,original:manual?null:{documentId:original.documentId,version:original.version,fileName:original.fileName,sha256:original.sha256},
  ...(intakeVerified?{accountingRows,requiresOriginal:manual,registryEvidenceId:reg.evidenceId}:{}),actNumber:act.actNumber,actDate:act.actDate,sites,source,
 title:'Акт утилизации отходов от использования товаров и (или) упаковки',
 footnotes:structuredClone(form762.footnotes),creditedMass:null,requiresAllocationAndSignatureReview:true,officialReportAllowed:false,canFileWithAuthority:false};
}
