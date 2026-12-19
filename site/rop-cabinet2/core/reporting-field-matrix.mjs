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
console.log(['НПА','Форма','Таблица','Графа','Ключ','Источник и контроль','Сноски','Единица','Статус проверки',
 'Основание','Преобразование','Обязательность','Тест и предел покрытия'].join('\t'));
for(const row of result){
 const [,form,table,number,key]=row;
 const section=number==='—';
 const basis=section?form+' — реквизиты или приложение':form+' — табл. '+table+', графа '+number;
 const transform=operationsFor.get(key)??(section?'Перенос проверенного реквизита по контракту':'Перенос или форматирование по построителю; отдельная сверка открыта');
 const rule=form==='PP1990_APP3'&&['grossKg','exportKg','componentsKg'].includes(key)?
  'Не заполняется при применимой сноске 4':'Зависит от вида строки или документального основания; обязательность графы отдельно не подтверждена';
 const tests=testPointers[form]??(form.startsWith('PP1486')||form.startsWith('PP1991')?
  'pp750-1486-1991-762-report.test.mjs: контракт построителя':'Отдельный тест графы отсутствует');
 const verdict=direct[form]?.has(key)?'Проверен указанный показатель в сценарии':'Отдельная проверка значения этой графы не заявлена';
 console.log([...row,basis,transform,rule,tests+'. '+verdict].join('\t'));
}
