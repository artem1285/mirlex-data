import {buildDraftRevision,snapshotDigest} from '../core/draft-revisions.mjs';
import {draftXlsx} from '../core/draft-xlsx.mjs';

// A calculation snapshot is an internal analytical register, not a statutory report.
// Keep the existing immutable revision mechanism and its organization/year scope.
export const calculationRegisterId='MIRLEX_CALCULATION';
export function calculationSnapshot(context,operations,year){
 const {profile,record,calculation,totals}=context;
 const sources=operations.map(({id,date,type,name,code,packagingMark,reference,quantity,archived,version,documentId,documentVersion,primaryDocumentDate})=>
  ({id,date,type,name,code,packagingMark,reference,quantity,archived,version,documentId,documentVersion,primaryDocumentDate}));
 const model={year,organization:profile.name,record,calculation,totals,sources};
 // The existing revision digest accepts integers only, so serialize the server model
 // as JSON text to preserve the original numeric and exact rational representations.
 const body={formId:calculationRegisterId,snapshot:JSON.stringify(model)};
 return {model,body,sourceIds:sources.map(op=>op.id),digest:snapshotDigest(body)};
}
export function completeCalculation({calculation}){
 return calculation.feeKopecks!=null&&calculation.positions?.length>0&&
  !calculation.issues?.length&&!calculation.evidenceWarning&&!calculation.moneyRoundingReviewRequired;
}
export async function saveCalculationRevision(database,scope,snapshot,expectedVersion,digest){
 if(!completeCalculation(snapshot.model))return {status:422,reason:'CALCULATION_INCOMPLETE'};
 if(snapshot.digest!==digest)return {status:409,reason:'STATE_CONFLICT'};
 return database.transaction(async tx=>{
  if(!await tx.authorize(scope)||!await tx.verifySourceOwnership({scope,sourceIds:snapshot.sourceIds}))
   return {status:403,reason:'FORBIDDEN'};
  const previous=await tx.readHead(scope);
  if((previous?.version??0)!==expectedVersion)return {status:409,reason:'STATE_CONFLICT'};
  const revision=buildDraftRevision({...scope,previous,body:snapshot.body,sourceIds:snapshot.sourceIds});
  const result=await tx.compareAndAppend({scope,body:snapshot.body,sourceIds:snapshot.sourceIds,
   revision,expectedVersion,expectedDigest:previous?.digest??null});
  return result.accepted?{status:201,revision}:{status:409,reason:'STATE_CONFLICT'};
 });
}
const fraction=value=>value==null?'':typeof value==='object'?value.denominator==='1'?value.numerator:value.numerator+'/'+value.denominator:String(value);
export function calculationWorkbook({year,organization,record,calculation:c,totals,sources}){
 const balance=c.paymentBalance;
 const sourceById=new Map(sources.map(op=>[op.id,op]));
 // Use the exact values from the engine; do not make a second fee calculation.
 return draftXlsx([
  {name:'Расчёт',rows:[['Организация',organization],['Отчётный год',year],['На дату',c.asOf],
   ['Редакция ставок',c.sourceRevision],['Масса товаров и упаковки, кг',record.grossKg],['Вывоз, кг',record.exportKg],
   ['Масса обязательств, кг',fraction(c.requiredMass)],['Зачтено, кг',c.recycledKg],['Остаток, кг',c.remainingKg],
   ['Экосбор к уплате до сверки платежей, коп.',c.feeKopecks],['Внесено платежей в журнал, руб.',totals.payment??'0'],
   ['Остаток к уплате, коп.',balance?.status==='RECONCILED'?balance.remainingKopecks:'Сверка недоступна'],
   ['Назначение','Внутренний расчёт, не форма отчётности']]},
  {name:'Позиции',rows:[['Группа','Наименование группы','Наименование','Код','Материал','Происхождение','Форма','Масса, кг','Вывоз, кг',
   'Масса для норматива, кг','Норматив, %','Основание норматива','Масса обязательств, кг','Зачтено, кг','Предоплаченная масса, кг','Остаток, кг','Масса для уплаты экосбора, кг','Зачтённый вывоз прошлых лет, г',
   'Базовая ставка, руб./т','Коэффициент','Основание ставки','Основание коэффициента','Специальное правило для группы № 5','Доля вторсырья','Понижающий коэффициент',
   'Документ подтверждения','Начислено, коп. (точное значение)','Вычет по гарантии, коп.','После вычета, коп.','ID позиции','Число исходных операций'],
   ...(c.positions??[]).map(p=>[p.group,p.groupName,p.name,p.code,p.materialName,p.origin,p.formId,p.grossKg,p.exportKg,p.normBaseKg,p.normPercent,
    p.normBasis?.label+' · '+p.normBasis?.url,fraction(p.requiredKg),fraction(p.creditedKg),fraction(p.prepaidKg),fraction(p.remainingKg),fraction(p.feeMassKg),p.priorExportReductionGrams,
    p.baseRubPerTonne,p.coefficient,p.rateBasis?.url,p.coefficientBasis?.url,p.coefficientRule?p.coefficientRule.explanation+' · '+p.coefficientRule.url:'',p.secondary?.share??'',fraction(p.secondary?.coefficient),
    p.secondary?.confirmation??'',fraction(p.accrued),fraction(p.deduction),fraction(p.feeAfterDeduction),
    p.id,p.sourceIds.length])]},
  {name:'Сверка по формам',rows:[['Форма','Начислено, коп.','Зачёт, коп.','К уплате, коп.','Подтверждённые платежи, коп.','Остаток, коп.','Переплата, коп.'],
   ...(c.settlementForms??[]).map(f=>{const b=balance?.forms?.find(item=>item.formId===f.id);return [f.id,f.grossKopecks,f.offsetKopecks,
    f.payableKopecks,b?.paidKopecks??'',fraction(b?.remaining),fraction(b?.overpayment)];})]},
  {name:'Связи позиций',rows:[['ID позиции','ID операции','Реквизиты'],
   ...(c.positions??[]).flatMap(p=>p.sourceIds.map(id=>[p.id,id,sourceById.get(id)?.reference??id]))]},
  {name:'Исходные операции',rows:[['ID','Дата','Тип','Наименование','Код','Маркировка','Реквизиты','Количество','Состояние','Версия операции','ID оригинала','Версия оригинала','Дата документа'],
   ...sources.map(op=>[op.id,op.date,op.type,op.name,op.code,op.packagingMark,op.reference,op.quantity,op.archived?'Архив':op.date>c.asOf?'Запланировано':'Действует',op.version,op.documentId,op.documentVersion,op.primaryDocumentDate])]}
 ]);
}
