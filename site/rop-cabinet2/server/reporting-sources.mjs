import {reportOrganization} from '../core/report-organization.mjs';

// Probe the same report validator used for generation to identify the fields
// that prevent reusing the saved profile. The probe never becomes report data.
export function missingReportFields(profile){
 if(reportOrganization(profile,profile.id))return [];
 const ip=profile.type==='ip';
 const complete={id:profile.id,type:ip?'ip':'legal',name:'Организация',address:'Адрес',
  registrationDocument:'ЕГРЮЛ',okved:'13.92',okato:'12345678',oktmo:'12345678',
  phone:'1234567',preparerName:'Ответственный',preparerPosition:'Должность',roles:['producer'],
  inn:ip?'123456789012':'1234567890',ogrn:ip?'123456789012345':'1234567890123',
  ...(ip?{}:{kpp:'123456789',legalForm:'ООО'})};
 return Object.keys(complete).filter(key=>!['id','type'].includes(key)&&
  !reportOrganization({...complete,[key]:profile[key]},profile.id));
}

export function reportingSources({profile,calculation,operations,releaseChoices}){
 const active=operations.filter(operation=>!operation.archived);
 const positions=active.filter(operation=>['production','packaging','eaeu','nonEaeu'].includes(operation.type));
 const byId=new Map(active.map(operation=>[operation.id,operation]));
 return {
  fields:missingReportFields(profile),
  supplyCount:positions.length,
  hasRelease:Boolean(releaseChoices?.length),
  issues:[...new Map((calculation.issues??[]).map(issue=>{
   const operation=byId.get(issue.operationId);
   return [JSON.stringify([issue.reason,issue.operationId]),{reason:issue.reason,
    ...(operation?{operationId:operation.id,reference:operation.reference,date:operation.date,type:operation.type}:{})}];
  })).values()],
  evidenceWarning:calculation.evidenceWarning
 };
}

// Primary originals are traceability data. Their presence does not verify
// export, recycling, payment or any other statutory evidence.
export async function reportJournalSources({pool,organizationId,year,operations,sourceIds}){
 const included=new Set(sourceIds);
 const rows=operations.filter(operation=>included.has(operation.id)&&!operation.archived);
 const ids=[...new Set(rows.map(operation=>operation.documentId).filter(Boolean))];
 const {rows:documents}=ids.length?await pool.query(
  `select document_id as id,version,file_name as name,sha256
     from mirlex2_act_original where organization_id=$1 and report_year=$2 and document_id=any($3::uuid[])`,[organizationId,year,ids]):{rows:[]};
 const originals=new Map(documents.map(document=>[document.id+':'+document.version,document]));
 const transferRefs=[...new Set(rows.flatMap(op=>op.exportDetails?.transferDocumentRefs??[]))];
 const copyIds=[...new Set([...transferRefs.map(ref=>ref.split(':')[0]),...rows.flatMap(op=>op.securityOriginal?[op.securityOriginal.id]:[])])];
 const {rows:copies}=copyIds.length?await pool.query(
  `select document_id as id,version,file_name as name,sha256 from mirlex2_act_original
   where organization_id=$1 and report_year=$2 and document_id=any($3::uuid[])`,
  [organizationId,year,copyIds]):{rows:[]};
 const copiesByRef=new Map(copies.map(d=>[d.id+':'+d.version,d]));
 return rows.map(({id,type,date,name,code,quantity,reference,documentId,documentVersion,contract,sourceOperationId,exportDetails,sourceLine,securityOriginal,recyclingAct,packagingGroup,packagingMaterial,actualMarking,packagingParentId})=>({
  id,type,date,name,code,quantity,reference,...(sourceLine?{sourceLine}:{}),
  ...(documentId?{original:originals.get(documentId+':'+(documentVersion??1))??{id:documentId,version:documentVersion??1,unavailable:true}}:{}),
  ...(securityOriginal?{submittedSecurityOriginal:copiesByRef.get(securityOriginal.id+':'+securityOriginal.version)??securityOriginal}:{}),
  ...(packagingGroup?{packagingGroup}:{}),...(packagingMaterial?{packagingMaterial}:{}),...(actualMarking?{actualMarking}:{}),
  ...(packagingParentId?{packagingParentId}:{}),
  ...(recyclingAct?{submittedRecyclingAct:{...recyclingAct,status:'TECHNICAL_INTAKE'}}:{}),
  ...(contract?{contract}:{}),...(sourceOperationId?{sourceOperationId}:{}),
  ...(exportDetails?{exportDetails,transferDocuments:(exportDetails.transferDocumentRefs??[]).map(ref=>copiesByRef.get(ref)??{ref,unavailable:true})}:{})
 }));
}
