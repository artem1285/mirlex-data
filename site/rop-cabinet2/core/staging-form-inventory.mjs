// Diagnostic only: a staging inventory is never a legally verified export form.
export function inspectStagingFormInventory(documents) {
  if (!Array.isArray(documents) || documents.length === 0) return {ready:false,forms:[],issues:['MISSING_INVENTORY']};
  const forms=[], issues=[], seen=new Set();
  // Tracked staging contract only; this is not an exhaustive statutory form inventory.
  const expectedParts={PP1486:['appendix_1','appendix_2','appendix_3'],PP1991_ROP:['sectionII'],PP1991_SHARE:['sectionI','sectionII','extractAppendix2']};
  for (const item of documents) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {issues.push('INVALID_DOCUMENT');continue;}
    const {id,data}=item;
    if (typeof id !== 'string' || !id.trim() || seen.has(id)) {issues.push('DUPLICATE_OR_INVALID_DOCUMENT_ID');continue;}
    seen.add(id);
    if (!data || typeof data !== 'object' || Array.isArray(data)) {issues.push('INVALID_DOCUMENT');continue;}
    const groups = Array.isArray(data.forms)
      ? data.forms.map(f=>({part:f && typeof f==='object' && !Array.isArray(f) ? 'appendix_'+f.appendix : 'appendix_invalid',rows:f && typeof f==='object' && !Array.isArray(f) ? f.fields : null,kind:'fields'}))
      : ['sectionI','sectionII','extractAppendix2'].filter(k=>Array.isArray(data[k])).map(k=>({part:k,rows:data[k],kind:k==='sectionII'?'columns':'fields'}));
    if (groups.length===0) issues.push(id+':MISSING_PARTS');
    const presentParts=new Set(groups.map(g=>g.part));
    for (const required of expectedParts[id]||[]) {
      if (!presentParts.has(required)) issues.push(id+':MISSING_EXPECTED_PART:'+required);
    }
    const partsSeen=new Set();
    for (const g of groups) {
      if (!g.part || partsSeen.has(g.part)) issues.push(id+':DUPLICATE_OR_INVALID_PART');
      partsSeen.add(g.part);
    }
    if (Array.isArray(data.forms) && groups.some(g=>!/^appendix_[1-9][0-9]*$/.test(g.part))) issues.push(id+':INVALID_APPENDIX_ID');
    for (const g of groups) {
      const rows=Array.isArray(g.rows)?g.rows:[];
      const fields=rows.map(x=>typeof x==='string'?x:x?.field);
      const numbers=g.kind==='columns'?rows.map(x=>x?.column):null;
      const structuralIssues=[];
      if (!Array.isArray(g.rows)) structuralIssues.push('INVALID_PART_ROWS');
      if (!fields.length || fields.some(x=>typeof x!=='string'||!x.trim())) structuralIssues.push('INVALID_FIELDS');
      if (new Set(fields).size!==fields.length) structuralIssues.push('DUPLICATE_FIELDS');
      if (numbers && numbers.some((n,i)=>!Number.isSafeInteger(n)||n!==i+1)) structuralIssues.push('COLUMN_ORDER');
      if (structuralIssues.length) issues.push(id+':'+g.part+':'+structuralIssues.join(','));
      forms.push({id,part:g.part,fieldCount:fields.length,structuralIssues,missingOfficialHeadings:true,missingVerifiedFootnotes:true});
    }
    if (data.status==='VERIFIED') issues.push(id+':UNSUPPORTED_VERIFIED_STATUS');
  }
  return {ready:false,forms,issues:[...new Set(issues)],releaseBlockers:['OFFICIAL_HEADINGS_NOT_RECONCILED','OFFICIAL_FOOTNOTES_NOT_RECONCILED','SOURCE_EDITION_NOT_INDEPENDENTLY_VERIFIED']};
}
