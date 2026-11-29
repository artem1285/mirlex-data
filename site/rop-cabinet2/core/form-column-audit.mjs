// Structural audit only. Legal correctness requires independent source-by-source review.
export function auditFormColumns(matrix) {
  const issues = [];
  if (!matrix || typeof matrix !== 'object' || Array.isArray(matrix)) return {ready:false,issues:['INVALID_MATRIX']};
  if (matrix.status !== 'VERIFIED' || matrix.legallyVerified !== true) issues.push('NOT_VERIFIED');
  if (!Number.isSafeInteger(matrix.expectedColumnCount) || matrix.expectedColumnCount < 1) issues.push('MISSING_EXPECTED_COUNT');
  if (!Array.isArray(matrix.columns) || matrix.columns.length === 0) issues.push('MISSING_COLUMNS');
  else {
    if (Number.isSafeInteger(matrix.expectedColumnCount) && matrix.columns.length !== matrix.expectedColumnCount) issues.push('COLUMN_COUNT_MISMATCH');
    const ids = new Set();
    matrix.columns.forEach((column, i) => {
      if (!column || !Number.isSafeInteger(column.number) || column.number !== i + 1) issues.push('COLUMN_ORDER');
      if (!column || typeof column.id !== 'string' || !/^[a-z][a-z0-9_]*$/.test(column.id) || ids.has(column.id)) issues.push('COLUMN_ID');
      else ids.add(column.id);
      if (!column || typeof column.officialHeading !== 'string' || !column.officialHeading.trim()) issues.push('MISSING_HEADING');
      if (!column || !Array.isArray(column.footnoteIds) || column.footnoteIds.some(x => typeof x !== 'string' || !x.trim())) issues.push('MISSING_FOOTNOTE_MAPPING');
    });
  }
  if (!Array.isArray(matrix.officialFootnotes)) issues.push('MISSING_FOOTNOTE_INVENTORY');
  else if (Array.isArray(matrix.columns)) {
    const footnoteIds = matrix.officialFootnotes.map(f => f && f.id);
    const known = new Set(footnoteIds);
    if (known.size !== footnoteIds.length) issues.push('DUPLICATE_FOOTNOTE_ID');
    const referenced = new Set(matrix.columns.flatMap(c => Array.isArray(c?.footnoteIds) ? c.footnoteIds : []));
    for (const id of referenced) if (!known.has(id)) issues.push('UNKNOWN_FOOTNOTE');
    for (const c of matrix.columns) {
      if (Array.isArray(c?.footnoteIds) && new Set(c.footnoteIds).size !== c.footnoteIds.length) issues.push('DUPLICATE_COLUMN_FOOTNOTE');
    }
    for (const f of matrix.officialFootnotes) {
      if (!f || typeof f.id !== 'string' || !f.id.trim() || typeof f.officialText !== 'string' || !f.officialText.trim()) issues.push('INVALID_FOOTNOTE');
      if (f && !referenced.has(f.id) && f.appliesToWholeForm !== true) issues.push('UNMAPPED_FOOTNOTE');
    }
  }
  if (matrix.sourceEditionVerified !== true || matrix.allAppendicesVerified !== true) issues.push('INCOMPLETE_SOURCE_REVIEW');
  const unique = [...new Set(issues)];
  return {ready:unique.length===0,issues:unique};
}
