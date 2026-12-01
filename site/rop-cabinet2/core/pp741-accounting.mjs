import {massGrams} from './mass-rounding.mjs';

import {validate741MassMapping} from './pp741-report.mjs';

export function pp741AccountingInput(scope, input) {
  const {accounting, ...context} = input;
  const {rows, massEntries, documents} = accounting ?? {};
  if (![rows,massEntries,documents].every(Array.isArray) || rows.length===0) {
    throw Error('PP741_ACCOUNTING_REQUIRED');
  }
  const isRelease=scope.formId==='PP741_APP2';
  if (isRelease && (typeof accounting.releaseId!=='string' || !accounting.releaseId.trim() ||
      rows.some(row=>row?.releaseId!==accounting.releaseId) ||
      massEntries.some(entry=>entry?.releaseId!==accounting.releaseId))) throw Error('PP741_RELEASE_SCOPE');
  const sources = new Set(scope.sourceIds);
  const byRow = new Map(rows.map(row=>[row?.id,row]));
  if (byRow.size!==rows.length || rows.some(row=>!row ||
    row.organizationId!==scope.organizationId || row.year!==scope.year ||
    !row.massEntryMapping || !Array.isArray(row.sourceRefs) || !row.sourceRefs.length ||
    row.sourceRefs.some(ref=>!sources.has(ref)))) throw Error('PP741_ACCOUNTING_SCOPE');

  const sourceRows = new Map();
  for (const row of rows) {
    const mappingError=validate741MassMapping(row,isRelease?2:1);
    if(mappingError)throw Error('PP741_'+mappingError);
    const {reportTable,reportRowKey}=row.massEntryMapping;
    const key=JSON.stringify([reportTable,reportRowKey]);
    if (sourceRows.has(key)) throw Error('PP741_ACCOUNTING_SCOPE');
    sourceRows.set(key,row);
  }
  const measured = new Map();
  for (const entry of massEntries) {
    const row=sourceRows.get(JSON.stringify([entry?.reportTable,entry?.reportRowKey]));
    if (!row || !row.sourceRefs.includes(entry.documentId)) throw Error('PP741_ACCOUNTING_SCOPE');
    if (massGrams(entry.mass,entry.unit)>0n) {
      const fields=measured.get(row.id)??new Set();
      fields.add(entry.massField);
      measured.set(row.id,fields);
    }
  }

  const links=new Map(), attachments=new Map();
  for (const link of documents) {
    const row=byRow.get(link?.rowId);
    if (!row || link.verified!==true || link.organizationId!==scope.organizationId ||
        link.year!==scope.year || !row.sourceRefs.includes(link.documentId) ||
        typeof link.name!=='string' || !link.name.trim() || typeof link.kind!=='string') {
      throw Error('PP741_DOCUMENT_SCOPE');
    }
    const items=links.get(row.id)??[];
    items.push(link);
    links.set(row.id,items);
  }

  const resultingRows=rows.map(row=>{
    const candidates=links.get(row.id)??[];
    const hasMass=field=>measured.get(row.id)?.has(row.massEntryMapping.fields[field]);
    const changes={};
    const use=(kinds, field)=>{
      const selected=candidates.filter(doc=>kinds.includes(doc.kind) && (doc.kind!=='additional'||doc.includeInReport===true));
      if (!selected.length) throw Error('PP741_SUPPORTING_DOCUMENT_REQUIRED');
      for (const doc of selected) {
        const prior=attachments.get(doc.documentId);
        if (prior && prior.name!==doc.name) throw Error('PP741_DOCUMENT_SCOPE');
        attachments.set(doc.documentId,{documentId:doc.documentId,name:doc.name,verified:true});
      }
      if (field) changes[field]=[...new Set(selected.map(doc=>doc.name))].join('; ');
    };
    if (scope.formId==='PP741_APP1') {
      if ((hasMass('exportKg')||hasMass('priorExportKg')) && row.exporters?.trim().toLowerCase()!=='самостоятельно') use(['third_party_export'],'exportDocs');
      if (hasMass('transferredComponentsKg')) use(['component_transfer'],'componentDocs');
      if (hasMass('receivedInputKg')) use(['component_receipt'],'inputDocs');
      if (hasMass('selfComponentsKg')||hasMass('ownInputKg')) use(['component_use']);
      if (hasMass('secondaryProductKg')) use(['secondary_production'],'secondaryDocs');
    } else {
      if (['fee','mixed'].includes(row.settlementMethod)) use(['fee_payment']);
      if (['self_recycling','mixed'].includes(row.settlementMethod)) {
        use(['recycling_notice']);
        use(['bank_guarantee','surety']);
      } else if (row.settlementMethod!=='fee') throw Error('PP741_SETTLEMENT_METHOD_REQUIRED');
    }
    if (candidates.some(doc=>doc.kind==='additional' && doc.includeInReport===true)) {
      use(['additional']);
    }
    return {...row,...changes};
  });
  return {...context,rows:resultingRows,massEntries,attachments:[...attachments.values()]};
}
