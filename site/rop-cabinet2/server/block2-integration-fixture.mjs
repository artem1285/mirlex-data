// Synthetic fixture only; no real organizations, documents or credentials.
export function block2Fixture(org='org'){
 const year=2026,principal={subjectId:'test-user'},request={organizationId:org,year,rowIds:['r1'],requestId:'request-1'};
 const row={id:'r1',organizationId:org,year,productKey:'product',sourceReportId:'sr1',
 evidence:[{id:'ev1',kind:'invoice',documentId:'doc1',documentVersion:'v1'}],
 route:'PP742_APP1',formId:'APP1_T1',formRouteVerified:true,group:1,groupScopeVerified:true,
 priorYear:2025,currentKg:'4000',priorKg:'2000',identityVerified:true,priorReportVerified:true,currentMassVerified:true,evidenceVerified:true,allocationVerified:true,
 priorCarryoverEvidence:{verified:true,organizationId:org,productKey:'product',year:2025,reference:'prior-report'},
 massInput:{organizationId:org,year,productKey:'product',table:'T1',scopeVerified:true,massEvidenceVerified:true,normVerified:true,grossKg:'100000',exportKg:'0',componentsKg:'0',normPercent:50,secondaryMode:'none'},
 originEvidence:{verified:true,organizationId:org,productKey:'product',year,origin:'production_rf',eventDate:'2026-10-01'}};
 const evidence={id:'act-1',maximumKg:'4000',officialVerified:true,registryVerified:true,classificationVerified:true,legalPeriodVerified:true,documentVerified:true};
 const allocation={id:'alloc-1',evidenceId:evidence.id,kg:'4000',reportingYear:year,obligationId:row.id,periodEligibilityVerified:true,groupEligibilityVerified:true,carryoverEligibilityVerified:true,externalPriorUseChecked:true};
 const lot={id:'lot1',organizationId:org,productKey:'product',year:2025,verified:true,originalMassGrams:'100000000',previouslyExportedGrams:'0',homogeneousSettlementVerified:true,settlement:'fee_paid',originalPaidKopecks:'50000000',paymentReference:'pay',paymentVerified:true};
 const priorExports=[{id:'p1',organizationId:org,year,calculationYear:year,lot,
 allocations:[{id:'e1',sourceKey:'dt:1',lotId:lot.id,organizationId:org,productKey:'product',exportYear:year,evidenceVerified:true,previouslyClaimed:false,grams:'20000000'}],
 application:{formId:'APP1_T1',legalMappingVerified:true,persistentReservationVerified:false}}];
 const decisions=[{id:'d',organizationId:org,status:'approved',verified:true,reference:'rpn1',applicableYear:year,availableKopecks:10000,targetForm:'APP1_T1'}];
 const trusted={authenticated:true,subjectId:principal.subjectId,organizationId:org,year,
 rows:[row],decisions,priorExports,allocationControl:{evidence:[evidence],allocations:[allocation],serverReservationVerified:false},
 rateData:{years:[year],groups:{'1':{base:{'2026':10000},table_coefficient:{'2026':1}}}}};
 const sources=[
 ['recycling:act-1','mass_grams','4000000'],
 ['carryover:prior-report','mass_grams','2000000'],
 ['export_lot:lot1','mass_grams','20000000'],
 ['export_document:dt:1','mass_grams','20000000'],
 ['offset:rpn1','fee_kopecks','10000']];
 const authorize=async s=>s.subjectId===principal.subjectId&&s.organizationId===org&&['rop:preview','rop:commit'].includes(s.permission);
 const loadRows=async()=>structuredClone(trusted);
 const resolveDocument=async q=>({authoritative:true,registryChecked:true,organizationId:q.organizationId,year:q.year,rowId:q.rowId,documentId:q.documentId,documentVersion:q.documentVersion,kind:q.kind});
 const resolveSource=async q=>({verified:true,organizationId:org,unit:q.unit,kind:q.kind,sourceId:q.kind+':'+q.reference});
 return {request,principal,trusted,sources,authorize,loadRows,resolveDocument,resolveSource};
}
