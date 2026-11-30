// User-facing exception handling. No automatic credit, invented formula or filing.
const pp1990='https://www.consultant.ru/document/cons_doc_LAW_495349/d7c0c62b6a1dcdd22446e80ef0a7c3e2c85fb2ec/';
const app3='https://sudact.ru/law/postanovlenie-pravitelstva-rf-ot-30122024-n-1990/pravila-vzimaniia-ekologicheskogo-sbora_2/prilozhenie-n-3_2/';
const pp1486='https://base.garant.ru/410696328/';
const rules={
 OVERLAPPING_SCOPE_REVIEW:{title:'Пересекающиеся банковские гарантии',action:'Сверить охват товарных позиций и размер вознаграждения по каждой гарантии. Получить подтвержденный порядок распределения вычета до включения его в расчет.',legalBasis:'ПП РФ № 1990, приложение № 3, примечания 29 и 48',source:app3,documents:['Банковские гарантии и договоры поручительства','Документы об уплате вознаграждений','Расшифровка товарных позиций и массы утилизации']},
 ADJUSTMENT_EXCEEDS_FORM:{title:'Вычет превышает начисленный экологический сбор',action:'Проверить расчет и документы об уплате. При выявлении завышенного исчисления или уплаты подготовить заявление о совместной сверке. Зачет или возврат возможен по установленной процедуре, а не автоматически.',legalBasis:'ПП РФ № 1990, пункты 14–18',source:pp1990,documents:['Первоначальный расчет экологического сбора','Платежные документы','Подтверждающие документы по корректировке'],nextForm:'PP1990_APP4'},
 OFFSET_EXCEEDS_TARGET_REVIEW:{title:'Сумма зачета превышает начисление по выбранной форме',action:'Сверить сумму и реквизиты решения о зачете, проверить распределение по применимым формам. Не переносить остаток автоматически.',legalBasis:'ПП РФ № 1990, пункты 14–16 и примечания 32–34 приложения № 3',source:pp1990,documents:['Решение о зачете','Акт совместной сверки','Расчеты экологического сбора']},
 PRIOR_EXPORT_MASS_EXCEEDS_OBLIGATION:{title:'Масса вывоза превышает обязательство по утилизации',action:'Сверить первоначальную отчетность, подтвержденную утилизацию и документы вывоза. Получить подтверждение порядка учета превышения; автоматический перенос не применяется.',legalBasis:'ПП РФ № 1486, пункт 6',source:pp1486,documents:['Отчетность о самостоятельной утилизации','Акты утилизации','Документы о вывозе']},
 UNRESOLVED_CALCULATION_ADJUSTMENT:{title:'Расчет требует подтверждения',action:'Проверить неподтвержденные корректировки и денежную точность до фиксации расчета.',legalBasis:'ПП РФ № 1990; ПП РФ № 1486',source:pp1990,documents:['Расчет и исходные подтверждающие документы']}
};
export function attachCalculationReview(result){
 if(result?.status!=='BLOCKED'||!Object.hasOwn(rules,result.reason))return result;
 return {...result,review:{...rules[result.reason],status:'REQUIRES_REVIEW',automaticAdjustmentAllowed:false,officialReportAllowed:false}};
}
