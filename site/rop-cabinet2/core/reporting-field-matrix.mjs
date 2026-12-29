import {PP741_TABLES} from './pp741-report.mjs';
import {PP742_TABLES} from './pp742-report.mjs';
import {PP750_TABLES} from './pp750-report.mjs';
import {PP1990_APP1_TABLES,PP1990_APP2_TABLES,PP1990_APP3_TABLES} from './pp1990-report.mjs';
import {PP1486_TABLES} from './pp1486-report.mjs';
import {ACT762_COLUMNS} from './act762-report.mjs';
import rop1991 from '../data/pp1991-rop-form.staging.json' with {type:'json'};
import share1991 from '../data/pp1991-share-form.v2026-09-01.json' with {type:'json'};
import technical1991 from '../data/pp1991-technical.staging.json' with {type:'json'};
import headings from '../data/pp1990-750-table-headings.json' with {type:'json'};
import notes from '../data/pp1990-750-footnotes.json' with {type:'json'};

const sources=[
 ['Порядок строк; нумерация после группировки','number'],
 ['Учёт: наименование позиции и классификация ПП № 2414/ТН ВЭД; сверка кода и группы','name description okpd tnName tnved tnvedName materialCode materialLetter'],
 ['Учёт: масса операции/поставки; сверка периода, первичного источника и повторов','grossKg'],
 ['Учёт выпуска и подтверждённая ведомость брака; баланс массы','defectiveKg'],
 ['Подтверждённый вывоз/ПП № 1486; сверка вывезенной массы, периода и документов','exportKg priorExportKg exporters exportDocs'],
 ['Подтверждённая спецификация производства, передача сырья и комплектующих; сверка разложения и получателей','componentsKg selfComponentsKg transferredComponentsKg componentRecipients componentDocs endProductNames endProductCodes inputName inputOkpd inputTnName inputTnved inputKg ownInputKg receivedInputKg inputSuppliers inputDocs'],
 ['Ведомость вторсырья и подтверждение ПП № 1991; сверка источников, доли и массы','secondaryName secondaryCode secondaryOkpd2 secondaryKg secondaryDocs secondaryProductKg secondaryShare secondaryShareRatio'],
 ['Нормативный справочник по группе и году; сверка редакции','normPercent'],
 ['Расчёт массы и норматива; сверка с исходной массой, разрешёнными исключениями и коэффициентом','obligationKg requiredKg originalRequiredKg adjustedNormPercent remainingObligationKg feeMassKg secondaryBaseKg ropBaseMassKg reductionCoefficient'],
 ['Ставка/коэффициент ПП № 1041 или понижающий коэффициент ПП № 1901 по контексту графы; проверка применимости','coefficient baseRubPerTonne rateRubPerTonne'],
 ['Поставки и дата выпуска по перечню ПП № 750; сверка непересекающихся диапазонов и суммы','experimentKg outsideExperimentKg'],
 ['Подтверждённая уплата до выпуска и банковские документы; проверка суммы, периода и повторного зачёта','prepaidKg paymentDocs'],
 ['Акт № 762, реестр, договор и подтверждённый резерв; сверка массы и принадлежности','currentKg registryNumber selfRecycledKg contractRecycledKg outputName outputOkpd outputKg actRefs contractRefs'],
 ['Резерв массы и история отчётности; независимая сверка остатка и переноса','priorKg creditedKg futureKg'],
 ['Расчёт сборов; сверка базы, ставки, денежной точности и результата после вычета','feeRub netFeeRub deductionRub'],
 ['Подтверждённая банковская гарантия/поручительство; ставка на дату документа и границы вычета','guaranteeDocs guaranteeFeeRub keyRatePercent'],
 ['Таможенный или статистический документ; сверка реквизитов и строк, без подмены зачтённой массой','declarationNumber cn23RegistrationNumber postalTrackingNumber statFormRegistrationNumber netKg additionalQuantity'],
 ['Первичное подтверждение и классификация отхода/продукции по акту № 762; сверка строки и единицы','acceptedKg hazardClass inputCode ropGroup productKg productName productOkpd2 secondaryUsedKg standardDocument'],
 ['Пометка о применимости или особенностях строки из подтверждённых сведений','note']
];
const sourceByKey=new Map(sources.flatMap(([source,keys])=>keys.split(' ').map(key=>[key,source])));
const tables=[
 ...[...PP741_TABLES,...PP742_TABLES,...PP750_TABLES].map(table=>['PP'+table.id.split(':')[0]+'_APP'+table.appendix,table]),
 ...[[1,PP1990_APP1_TABLES],[2,PP1990_APP2_TABLES],[3,PP1990_APP3_TABLES]].flatMap(([a,ts])=>ts.map(t=>['PP1990_APP'+a,t])),
 ...PP1486_TABLES.map(table=>['PP1486_APP'+table.appendix,{...table,table:1}]),
 ['ACT762',{table:1,columns:ACT762_COLUMNS}],
 ...[['PP1991_ROP_APP1',rop1991],['PP1991_SHARE_APP1',share1991]].map(([form,schema])=>
  [form,{table:'II',columns:schema.sectionII.map(c=>({number:c.column,key:c.field}))}])
];
function source(form,column){
 const key=column.key;
 if(form.startsWith('PP1486_'))return 'Первичный ДТ, CN 23 или статистическая форма; сверка поля документа, отдельно от зачтённой массы';
 if(form==='ACT762')return 'Строка акта и журнал утилизатора; сверка ФККО/ОКПД 2, массы и резерва';
 if(key==='coefficient'&&form.startsWith('PP742'))return 'Подтверждённое вторсырьё; расчёт ПП № 1901';
 if(form.startsWith('PP1991_'))return sourceByKey.get(key)??'Производственная ведомость и документы движения материалов; техническая сверка источника в отдельной разработке';
 if(!sourceByKey.has(key))throw Error(form+': no mapped source for '+key);
 return sourceByKey.get(key);
}
function notesFor(form,table,column){
 const bands=headings[form]?.[table.table-1];
 const band=bands?.find(b=>b.columns.includes(column.number));
 const labeled=column.statutoryHeading??band?.header.flat().map(cell=>cell.text).join(' ');
 // The normalized bands contain row/column spans. Record band evidence when an exact heading is unavailable.
 const refs=[...new Set([...(labeled??'').matchAll(/<(\d+)>/g)].map(match=>match[1]))].join(',');
 return refs?(column.statutoryHeading?'графа ':'группа заголовков ')+refs:
  notes[form]?'сноски сверяются по источнику формы':'';
}
const result=tables.flatMap(([form,table])=>table.columns.map(column=>[
 form.split('_')[0],form,table.table,column.number,column.key,source(form,column),
 notesFor(form,table,column),
 /Kg$/.test(column.key)?'кг':/Percent$/.test(column.key)?'%':column.key==='baseRubPerTonne'||column.key==='rateRubPerTonne'?'руб./т':
 /Rub$/.test(column.key)?'руб.':'по реквизиту или сноске',
 'Техническое соответствие схемы, юридическая сверка открыта'
]));
const sections={
 PP741_APP1:['organization','year','signer','attachments'],
 PP741_APP2:['organization','releaseDate','signer','attachments'],
 PP742_APP1:['organization','year','signer','attachments'],
 PP742_APP2:['organization','year','signer','attachments'],
 PP750_APP2:['organization','year','signer','attachments'],
 PP750_APP3:['organization','year','signer','attachments'],
 PP1990_APP1:['organization','year','signer','attachments'],
 PP1990_APP2:['organization','releaseDate','signer','attachments'],
 PP1990_APP3:['organization','year','signer','attachments'],
 PP1990_APP4:['recipient','applicant','signerName','applicationDate','attachments'],
 PP1990_APP6:['recipient','applicant','signerName','applicationDate','payer','reconciliation','amount','attachments'],
 PP1990_APP8:['recipient','applicant','signerName','applicationDate','payer','reconciliation','amount','payments','reason','calculationReference','bank','attachments'],
 PP750_INTENT_NOTICE:['noticeDate','organization','declarationReference','releaseDate','calculationReference','feeKopecks',
  'securityKind','securityNumber','issuedOn','expiresOn','securedKopecks','securityDocumentId'],
 SURETY_299:['place','contractDate','declarationReference','calculationReference','securedKopecks','expiresOn','registryNumber',
  ...['creditor','debtor','surety'].flatMap(role=>['name','address','inn','kpp','ogrn','representative','authority','signer',
   'account','bank','correspondentAccount','bik'].map(key=>role+'.'+key))],
 PP1991_ROP_APP1:['organization','applicationDate','technicalConfirmation','attachments'],
 PP1991_SHARE_APP1:['organization','applicationDate','technicalConfirmation',...share1991.sectionI.map(field=>field.field??field),'attachments'],
 PP1991_ROP_TECHNICAL:technical1991.fields,
 PP1991_SHARE_TECHNICAL:technical1991.fields,
 ACT762:['organization','place','periodStart','periodEnd','executorIdentity','customerIdentity','contractNumber','contractDate','original']
};
const sectionSources={
 organization:'Карточка организации, в том числе ИНН, КПП, ОГРН, адрес и контакты',
 applicant:'Карточка организации',payer:'Карточка организации',recipient:'Получатель по правилам ПП № 1990',
 year:'Защищённый год запроса',releaseDate:'Дата выпуска связанной поставки',applicationDate:'Дата заявления',
 signer:'Полномочия и реквизиты подписанта',signerName:'Полномочия и реквизиты подписанта',
 attachments:'Подтверждённые документы и принадлежность организации',payments:'Подтверждение платежа и банковские документы',
 reconciliation:'Акт совместной сверки',amount:'Разрешённая сумма по акту сверки и расчёту',
 bank:'Банковские реквизиты заявителя',calculationReference:'Версия исходного расчёта',
 reason:'Основание возврата и документы',technicalConfirmation:'Реестровое подтверждение технической возможности',
 original:'Защищённый оригинал и его версия',declarationReference:'Проверенные реквизиты таможенной поставки',
 noticeDate:'Дата уведомления; до выпуска',contractDate:'Дата договора; до выпуска',
 feeKopecks:'Довыпускной расчёт по подтверждённой поставке',
 securityKind:'Подтверждённый инструмент обеспечения',securityNumber:'Оригинал документа обеспечения',
 issuedOn:'Дата выдачи оригинала документа обеспечения',expiresOn:'Срок обеспечительного документа и контроль законного минимума',
 securedKopecks:'Оригинал обеспечения и сверка суммы довыпускного расчёта',
 securityDocumentId:'Защищённый оригинал обеспечения',registryNumber:'Подтверждённая запись утилизатора'
};
for(const [form,fields] of Object.entries(sections))for(const field of fields)result.push([
 form.split('_')[0],form,'общие сведения','—',field,sectionSources[field]??
  (form==='ACT762'?'Реквизиты проверенного акта и договора':form==='SURETY_299'?'Подтверждённые реквизиты стороны договора':'Карточка предприятия и документы производственной площадки'),
 '',field==='amount'?'руб.':field.endsWith('Kopecks')?'коп. на входе; руб. при печати':'по реквизиту','Технический контракт; полнота официальной формы открыта'
]);
const testPointers={
 PP741_APP1:'pp741-742-report.test.mjs: учёт, агрегация, выгрузка; reporting-coverage.test.mjs: сумма массы',
 PP741_APP2:'reporting-core.test.mjs: привязка поставки, масса, версии XLSX',
 PP742_APP1:'final-core.test.mjs: зачтённая масса и остаток; pp741-742-report.test.mjs: раздельные строки актов',
 PP742_APP2:'pp742-import-sources.test.mjs: точная масса и документы; reporting-coverage.test.mjs: приостановка',
 PP750_APP2:'reporting-coverage.test.mjs: масса; pp1990-750-documents.test.mjs: структура',
 PP750_APP3:'pp1990-working-journal.test.mjs: подтверждённая утилизация; pp1990-750-documents.test.mjs: структура',
 PP1990_APP1:'reporting-coverage.test.mjs: контрольная сумма; pp741-742-report.test.mjs: связь с массой и зачётом',
 PP1990_APP2:'reporting-coverage.test.mjs: отказ при дробных копейках; pp741-742-report.test.mjs: база, ставка',
 PP1990_APP3:'reporting-coverage.test.mjs: контрольная сумма; pp1990-750-documents.test.mjs: сноска 4 и редакция',
 PP1990_APP4:'pp741-742-report.test.mjs: состав заявления и разделение полномочий',
 PP1990_APP6:'pp741-742-report.test.mjs: состав заявления и разделение полномочий',
 PP1990_APP8:'pp741-742-report.test.mjs: состав заявления и разделение полномочий',
 PP750_INTENT_NOTICE:'pp1990-750-documents.test.mjs: комплект подтверждений до выпуска',
 SURETY_299:'pp1990-750-documents.test.mjs: стороны, срок и подтверждение',
 ACT762:'pp750-1486-1991-762-report.test.mjs: акт, точность и источник; act762-intake.test.mjs: поля'
};
const operationsFor=new Map([
 ['grossKg','Проверка уникальности источника и суммирование; формат вывода по форме'],
 ['requiredKg','Масса обязательства × применимый норматив; подтверждённый коэффициент по маршруту'],
 ['exportKg','Сумма подтверждённого вывоза по источникам'],
 ['feeMassKg','Обязательство минус применимый зачёт; округление зависит от формы'],
 ['feeRub','Масса для сбора в тоннах × ставка с коэффициентом; точная сумма'],
 ['baseRubPerTonne','Выбор ставки по группе и году'],
 ['netFeeRub','Начисление минус документально подтверждённый вычет'],
 ['secondaryShare','Подтверждённая масса вторсырья / масса всех использованных материалов'],
 ['reductionCoefficient','Единица минус применимая подтверждённая доля вторсырья'],
 ['remainingObligationKg','Обязательство минус подтверждённое исполнение'],
 ['obligationKg','Сверка баланса исходной массы и применимых исключений'],
 ['creditedKg','Распределение подтверждённой массы в пределах обязательства'],
 ['number','Нумерация после группировки']
]);
const direct={
 PP741_APP1:new Set(['grossKg']),PP741_APP2:new Set(['grossKg']),PP742_APP1:new Set(['creditedKg']),
 PP750_APP2:new Set(['grossKg']),PP1990_APP1:new Set(['feeMassKg','feeRub']),PP1990_APP2:new Set(['feeRub']),
 PP1990_APP3:new Set(['grossKg'])
};
// Сверка 29.12.2026 с полными PDF РПН, редакции 30.05.2026.
// Условия для каждой графы; это сопоставление нормы с техническим ключом,
// а не правовая сертификация источника или разрешение выпуска.
const massAudit={
 'PP741_APP1:1':[
  ['','Номер строки после группировки'],['2','Группа и официальное наименование ПП № 2414; вторсырьё с подтверждением отдельно'],
  ['3','Только производство РФ, включая произведённую упаковку'],['4','Только импорт, наименование ТН ВЭД ЕАЭС'],['4','Только импорт, код ТН ВЭД ЕАЭС'],
  ['5','Масса событий возникновения обязанности в отчётном году; сумма кг, округление п. 7 после агрегации'],
  ['6','Масса испорченного или бракованного товара/упаковки из общего объёма'],['7','Только производство РФ из вторсырья РФ с подтверждением ПП № 1991'],
  ['7','Доля подтверждённого вторсырья, относительная единица 0–1'],['8','Реквизиты подтверждения производства ПП № 1991 при наличии льготы'],
  ['9','Подтверждённый текущий вывоз, иначе 0'],['10','Подтверждённый вывоз ранее оплаченной массы прошлых лет, иначе 0; не вычитать из гр. 31'],
  ['11','При вывозе: самостоятельно либо лицо, ИНН и ОГРН/ОГРНИП'],['12','При вывозе: номер и дата подтверждающих документов'],
  ['13','Сумма гр. 16 и 17; только допустимые сырьё и комплектующие по ст. 24.2'],
  ['14','Самостоятельное использование в допустимом производстве'],['15','Передано другим лицам для допустимого использования'],
  ['16','При передаче: получатель и идентификаторы'],['17','При передаче: реквизиты первичных документов'],
  ['18','При использовании/передаче: наименование конечной продукции по ОКПД 2'],['18','При использовании/передаче: код конечной продукции ОКПД 2'],
  ['19','Входной товар: наименование по ОКПД 2, если произведён в РФ'],['19','Входной товар: код ОКПД 2, если произведён в РФ'],
  ['19','Входной товар: наименование позиции ТН ВЭД, если ввезён'],['19','Входной товар: код ТН ВЭД, если ввезён'],
  ['19','Масса входного товара = гр. 27 + 28'],['20','Входной товар собственного производства/ввоза'],['21','Входной товар от других лиц'],
  ['22','При получении: лицо и идентификаторы'],['23','При получении: документы приёма'],
  ['24','Гр. 6 − гр. 11 − гр. 15; гр. 12 не вычитать'],['25','Норматив группы и года; упаковка по переходному правилу'],
  ['26','Гр. 31 × гр. 32 / 100'],['27','Необязательное пояснение заявителя']
 ],
 'PP741_APP1:2':[
  ['','Порядок строк после группировки'],['28','Группа и материал упаковки ввезённого товара; даже если сам товар не в перечне'],
  ['29','По фактической маркировке: буквенное обозначение'],['29','По фактической маркировке: цифровой код'],
  ['29','ОКПД 2 при наличии применимой идентификации'],['29','ТН ВЭД при наличии применимой идентификации'],
  ['30','Масса ввезённой упаковки по событиям отчётного года'],['31','Подтверждённый текущий вывоз упаковки, иначе 0'],
  ['32','Вывоз ранее оплаченной упаковки прошлых лет, иначе 0; не вычитать из гр. 12'],
  ['33','При вывозе: самостоятельно или лицо и идентификаторы'],['34','При вывозе: реквизиты документов'],
  ['35','Гр. 7 − гр. 8; гр. 9 не вычитать'],['25','Норматив упаковки по году, 75% за 2026 и 100% с 2027'],
  ['36','Гр. 12 × гр. 13 / 100'],['27','Необязательное пояснение']
 ],
 'PP741_APP2:1':[
  ['','Порядок строк после группировки'],['2','Номер и название группы и товарной позиции ПП № 2414'],
  ['3','Наименование позиции ТН ВЭД'],['3','Код ТН ВЭД'],['4','Масса ввезённого товара/упаковки по событию ст. 24.2-1; кг по п. 7'],
  ['5','Норматив соответствующей группы и года'],['6','Гр. 5 × гр. 6 / 100'],['7','Необязательное пояснение']
 ],
 'PP741_APP2:2':[
  ['','Порядок строк после группировки'],['8','Упаковка ввезённого товара по группе/основному материалу; независимость от включения товара'],
  ['9','Буквенное обозначение по идентификации'],['9','Цифровой код по идентификации'],['9','Код ОКПД 2 при применимости'],['9','Код ТН ВЭД при применимости'],
  ['10','Масса ввезённой упаковки товара, кг по п. 7'],['5','Процент массы упаковки в отчётном году'],
  ['11','Гр. 7 × гр. 8 / 100'],['7','Необязательное пояснение']
 ],
 'PP750_APP2:1':[
  ['','Нумерация после группировки'],['2','Номер и название группы/товарной позиции ПП № 2414'],['3','Наименование ТН ВЭД'],['3','Код ТН ВЭД'],
  ['4','Гр. 6 + гр. 7'],['5','Масса ввоза вне периода предварительного исполнения; 01.01–31.08.2026 / 01.09–31.12.2027'],
  ['6','Масса ввоза периода предварительного исполнения; сумма гр. 5 формы 741 приложение 2'],
  ['7','Подтверждённый вывоз текущего ввоза, иначе 0'],['8','Вывоз ранее оплаченных товаров прошлых лет, иначе 0'],
  ['9','При вывозе: самостоятельно или лицо и идентификаторы'],['10','При вывозе: реквизиты подтверждающих документов'],
  ['11','Гр. 13 + гр. 14: допустимые сырьё и комплектующие'],['12','Самостоятельное использование'],
  ['13','Передача для допустимого производства'],['14','При передаче: лицо и идентификаторы'],['15','При передаче: документы'],
  ['16','При использовании/передаче: наименование конечного товара'],['16','При использовании/передаче: код ОКПД 2'],
  ['17','Гр. 5 − гр. 8 − гр. 12; гр. 9 не вычитать'],['18','Норматив группы/года'],['19','Гр. 19 × гр. 20 / 100'],
  ['20','Масса, по которой сбор уплачен до выпуска в период эксперимента'],['21','При уплате: номер, дата платёжного документа'],
  ['22','Гр. 21 − гр. 22'],['23','Необязательное пояснение']
 ],
 'PP750_APP2:2':[
  ['','Нумерация после группировки'],['24','Группа упаковки и материал; раздельно виды материалов'],
  ['25','Буквенное обозначение по маркировке'],['25','Цифровой код по маркировке'],['25','ОКПД 2 при применимости'],['25','ТН ВЭД при применимости'],
  ['26','Гр. 8 + гр. 9; вся масса упаковки данного наименования'],['27','Масса вне периода предварительного исполнения'],
  ['28','Масса периода предварительного исполнения; сумма гр. 7 формы 741 приложение 2'],
  ['29','Подтверждённый вывоз упаковки текущего ввоза, иначе 0'],['30','Вывоз предыдущих оплаченных периодов, иначе 0'],
  ['31','При вывозе: самостоятельно или лицо и идентификаторы'],['32','При вывозе: реквизиты документов'],
  ['33','Гр. 7 − гр. 10; гр. 11 не вычитать'],['18','Процент массы упаковки соответствующего года'],
  ['34','Гр. 14 × гр. 15 / 100'],['35','Масса с экосбором, уплаченным до выпуска'],['36','При уплате: реквизиты документа'],
  ['37','Гр. 16 − гр. 17'],['23','Необязательное пояснение']
 ]
};
// PP742 and PP750 appendix 3, 29.12.2026: all numbered columns
// mapped to the applicable statutory footnote by their existing keys.
const recycleRules={
 number:'Порядок строк; продолжения по нескольким утилизаторам не дублируют общий итог',
 name:'Номер и наименование группы и позиции по соответствующему разделу ПП № 2414',
 okpd:'ОКПД 2: производство РФ; для импортной упаковки один из применимых идентификаторов',
 tnName:'Только импорт: наименование позиции ТН ВЭД ЕАЭС',
 tnved:'Только импорт: код ТН ВЭД ЕАЭС; упаковка — при применимости',
 materialLetter:'Упаковка: буквенное обозначение в зависимости от маркировки',
 materialCode:'Упаковка: цифровой код в зависимости от маркировки',
 grossKg:'Годовой агрегат подтверждённых строк ПП № 741 приложение 2; переходное приложение 742/2 только с 2028',
 exportKg:'Подтверждённый текущий вывоз, иначе 0',
 priorExportKg:'Подтверждённый вывоз ранее оплаченной массы прошлых лет, иначе 0; не вычитать из текущей базы',
 exporters:'При вывозе: самостоятельно либо лицо и ИНН/ОГРН',
 exportDocs:'При вывозе: реквизиты подтверждающих документов',
 componentsKg:'Сумма самостоятельно использованной и переданной массы допустимых комплектующих',
 selfComponentsKg:'Допустимое самостоятельное использование',
 transferredComponentsKg:'Передача другим лицам для допустимого производства',
 componentRecipients:'При передаче: лицо и идентификаторы',
 componentDocs:'При передаче: реквизиты документов',
 endProductNames:'При использовании/передаче: наименование конечной продукции',
 endProductCodes:'При использовании/передаче: ОКПД 2 конечной продукции',
 obligationKg:'Масса без норматива из формы массы или расчёта соответствующего периода',
 secondaryName:'Только подтверждённое использование вторсырья РФ: наименование',
 secondaryCode:'Только подтверждённое использование вторсырья РФ: ОКПД 2',
 secondaryKg:'Фактическая масса использованного вторсырья российского происхождения; не масса готовой продукции',
 secondaryDocs:'Реквизиты подтверждения по ПП № 1991, соответствующего процедуре РОП',
 secondaryShare:'Подтверждённая доля вторсырья в составе, относительная единица',
 normPercent:'Норматив группы и года; упаковка по соответствующему переходному проценту',
 originalRequiredKg:'Масса обязательства × норматив / 100 до понижающего коэффициента',
 coefficient:'Коэффициент 1 − подтверждённая доля вторсырья по ПП № 1901',
 adjustedNormPercent:'Норматив × понижающий коэффициент',
 requiredKg:'Нормативная масса из соответствующей формы массы или подтверждённого расчёта',
 currentKg:'Общая масса отходов/вторсырья, засчитанная по факту утилизации в отчётном году; сумма собственной и договорной',
 registryNumber:'При утилизации: идентификатор каждой реестровой записи утилизатора',
 selfRecycledKg:'Фактическая самостоятельная утилизация собственными мощностями при подтверждении',
 contractRecycledKg:'Фактическая договорная утилизация зарегистрированными утилизаторами, отдельно по каждому',
 outputName:'При утилизации: наименование произведённой продукции из применимого конвертера № 2394',
 outputOkpd:'При утилизации: код произведённой продукции ОКПД 2 по конвертеру',
 outputKg:'Масса реально произведённой продукции по акту, не подменять массой принятых отходов',
 actRefs:'При утилизации: номер, дата актов; по каждому утилизатору',
 contractRefs:'При договорной утилизации: номер, дата договоров с утилизаторами',
 priorKg:'Подтверждённый незарезервированный остаток превышения прошлого отчётного периода',
 creditedKg:'min(текущая + допустимый остаток прошлого периода, обязательство)',
 futureKg:'max(текущая утилизация − соответствующее обязательство, 0); для вторсырья исходный норматив до понижения',
 feeMassKg:'max(обязательство − зачтённая масса, 0)',
 note:'Необязательное пояснение'
};
const recycleFormula={
 'PP742_APP1:1':{requiredKg:'Гр. 6 = нормативная масса формы 741 приложение 1',currentKg:'Гр. 7 = 9 + 10',creditedKg:'Гр. 17 = min(7 + 16, 6)',futureKg:'Гр. 18 = max(7 − 6, 0)',feeMassKg:'Гр. 19 = max(6 − 17, 0)'},
 'PP742_APP1:2':{requiredKg:'Гр. 14 = 4 × 13 / 100',originalRequiredKg:'Гр. 11 = 4 × 10 / 100',coefficient:'Гр. 12 = 1 − 9',adjustedNormPercent:'Гр. 13 = 10 × 12',currentKg:'Гр. 15 = 17 + 18',creditedKg:'Гр. 25 = min(15 + 24, 14)',futureKg:'Гр. 26 = max(15 − 11, 0)',feeMassKg:'Гр. 27 = max(14 − 25, 0)'},
 'PP742_APP1:3':{requiredKg:'Гр. 7 = нормативная масса упаковки из формы 741 приложение 1',currentKg:'Гр. 8 = 10 + 11',creditedKg:'Гр. 18 = min(8 + 17, 7)',futureKg:'Гр. 19 = max(8 − 7, 0)',feeMassKg:'Гр. 20 = max(7 − 18, 0)'},
 'PP742_APP2:1':{obligationKg:'Гр. 17 = 5 − 6 − 10',requiredKg:'Гр. 19 = 17 × 18 / 100',currentKg:'Гр. 20 = 22 + 23',creditedKg:'Гр. 30 = min(20 + 29, 19)',futureKg:'Гр. 31 = max(20 − 19, 0)',feeMassKg:'Гр. 32 = max(19 − 30, 0)'},
 'PP742_APP2:2':{obligationKg:'Гр. 12 = 7 − 8',requiredKg:'Гр. 14 = 12 × 13 / 100',currentKg:'Гр. 15 = 17 + 18',creditedKg:'Гр. 25 = min(15 + 24, 14)',futureKg:'Гр. 26 = max(15 − 14, 0)',feeMassKg:'Гр. 27 = max(14 − 25, 0)'},
 'PP750_APP3:1':{requiredKg:'Гр. 5 = остаток, гр. 24 таблицы 1 приложения 2 № 750',currentKg:'Гр. 6 = 8 + 9',creditedKg:'Гр. 16 = min(6 + 15, 5)',futureKg:'Гр. 17 = max(6 − 5, 0)',feeMassKg:'Гр. 18 = max(5 − 16, 0)'},
 'PP750_APP3:2':{requiredKg:'Гр. 7 = остаток, гр. 19 таблицы 2 приложения 2 № 750',currentKg:'Гр. 8 = 10 + 11',creditedKg:'Гр. 18 = min(8 + 17, 7)',futureKg:'Гр. 19 = max(8 − 7, 0)',feeMassKg:'Гр. 20 = max(7 − 18, 0)'}
};
const rec750notes={1:['','2','3','3','4','5','6','7','8','9','9','10','11','11','12','13','14','15','16'],
 2:['','17','18','18','18','18','19','20','6','21','22','9','9','23','11','11','24','25','26','27','16']};
console.log(['НПА','Форма','Таблица','Графа','Ключ','Источник и контроль','Сноски','Единица','Статус проверки',
 'Основание','Преобразование','Обязательность','Тест и предел покрытия'].join('\t'));
for(const row of result){
 const [,form,table,number,key]=row;
 const section=number==='—';
 const basis=section?form+' — реквизиты или приложение':form+' — табл. '+table+', графа '+number;
 const transform=operationsFor.get(key)??(section?'Перенос проверенного реквизита по контракту':'Перенос или форматирование по построителю; отдельная сверка открыта');
 let reviewed=!section?massAudit[form+':'+table]?.[number-1]:null;
 if(!section&&(form.startsWith('PP742_')||form==='PP750_APP3')){
  const note=form==='PP750_APP3'?rec750notes[table][number-1]:(row[6].match(/\d+/)?.[0]??(key==='name'?'2':''));
  if(!recycleRules[key])throw Error('Missing normative recycling mapping '+form+':'+key);
  reviewed=[note,recycleFormula[form+':'+table]?.[key]??recycleRules[key]];
  if(form==='PP742_APP2')reviewed[1]+='; общий маршрут приостановлен до 01.01.2028';
 }
 if(reviewed){row[6]=reviewed[0]?'Сноска '+reviewed[0]:'Нумерация официальной таблицы';row[8]='Назначение и номер сопоставлены с PDF РПН; подтверждение исходных данных/выпуска отдельно';}
 const rule=reviewed?reviewed[1]:form==='PP1990_APP3'&&['grossKg','exportKg','componentsKg'].includes(key)?
  'Не заполняется при применимой сноске 4':'Зависит от вида строки или документального основания; обязательность графы отдельно не подтверждена';
 const tests=testPointers[form]??(form.startsWith('PP1486')||form.startsWith('PP1991')?
  'pp750-1486-1991-762-report.test.mjs: контракт построителя':'Отдельный тест графы отсутствует');
 const verdict=direct[form]?.has(key)?'Проверен указанный показатель в сценарии':'Отдельная проверка значения этой графы не заявлена';
 console.log([...row,basis,transform,rule,tests+'. '+verdict].join('\t'));
}
