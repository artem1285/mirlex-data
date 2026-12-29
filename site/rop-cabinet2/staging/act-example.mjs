const row={id:'r',inputKind:'waste',inputCode:'43412004514',hazardClass:4,ropGroup:1,
 inputName:'Учебный отход',acceptedKg:'100',productName:'Учебная продукция',
 productOkpd2:'20.16.51.110',standardDocument:'Учебное ТУ',productKg:'90'};
const site={registrySiteId:'s',siteAddress:'Тестовая площадка',siteCadastralNumber:'1:2:3:4',siteOktmo:'12345678',rows:[row]};
export function demoAct(profile,actNumber){
 return {actNumber,place:'Тестовое место составления',actDate:'2026-11-01',periodStart:'2026-10-01',periodEnd:'2026-10-31',
  executorIdentity:'Учебный утилизатор',executorInn:'1234567890',executorOgrn:'1234567890123',executorOkved:'38.32',executorOkato:'12345678',
  executorRegisteredAddress:'Тестовый адрес',executorRepresentative:'Учебный представитель',executorAuthority:'Устав',
  executorContact:'0000000000',licenseDetailsOrNotRequired:'Учебная лицензия',ownInfrastructure:false,registryNumber:'demo-registry',
  customerIdentity:profile.name,customerInn:profile.inn,customerOgrn:profile.ogrn,customerOkved:profile.okved,customerOkato:profile.okato,
  customerRegisteredAddress:profile.address,customerRepresentative:profile.preparerName,customerAuthority:'Учебная доверенность',
  customerContact:profile.phone,customerRole:profile.roles[0],contractNumber:'Демо-1',contractDate:'2026-09-10',sites:[site]};
}
export function loadDemoActEvidence(scope,profile){
 const source=demoAct(profile,'fixture');
 const shared={organizationId:scope.organizationId,year:scope.year,verified:true};
 const period={periodStart:'2026-01-01',periodEnd:'2026-12-31',submissionDate:'2027-04-15',
  actDate:source.actDate,recyclingDate:'2026-10-20',external:true,actPresent:true,contractPresent:true};
 const registry={source:'official_extract',serverEvidenceVerified:true,evidenceId:'demo-registry-record',retrievedDate:'2026-11-30',
  registryNumber:source.registryNumber,inn:source.executorInn,includedDate:'2026-01-01',status:'active',
  historicalCoverageVerified:true,coverageFrom:'2026-01-01',coverageThrough:'2026-11-30',
  sites:[{id:'s',identityVerified:true,operations:[{inputKind:row.inputKind,inputCode:row.inputCode,
   productCode:row.productOkpd2,scopeVerified:true,licenseCoverageVerified:true}]}]};
 const accounting={contract:{...shared,documentId:'contract-1',number:source.contractNumber,date:source.contractDate,
  executorInn:source.executorInn,customerInn:profile.inn,periodCovered:true},
  rows:[{...shared,rowId:'r',registrySiteId:'s',group:1,inputKind:row.inputKind,inputCode:row.inputCode,
   productCode:row.productOkpd2,documentId:'act-1',operationId:'demo-recycling-1',reservationSourceId:'demo-reserve-1',
   converterVerified:true,converterEdition:'2026',acceptedKg:row.acceptedKg,productKg:row.productKg,sourceAvailableKg:row.acceptedKg}]};
 return {...scope,authenticated:true,serverEvidenceVerified:true,input:{period,registry,asOf:'2026-11-30',accounting}};
}
