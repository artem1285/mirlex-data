// Isolated comparison of independently transcribed source rows against a staging matrix.
// This does not authenticate the source or certify legal completeness.
export function reconcileFormSource(source, matrix) {
  const errors = [];
  if (!source || typeof source !== 'object' || !Array.isArray(source.columns) || !Array.isArray(source.footnotes)) errors.push('INVALID_SOURCE');
  if (!matrix || typeof matrix !== 'object' || !Array.isArray(matrix.columns) || !Array.isArray(matrix.footnotes)) errors.push('INVALID_MATRIX');
  if (errors.length) return { matched: false, errors };
  if (!source.columns.length || !matrix.columns.length) errors.push('EMPTY_COLUMNS');
  if (source.columns.length !== matrix.columns.length) errors.push('COLUMN_COUNT_MISMATCH');
  // Validate candidate independently; source comparison alone is insufficient for malformed rows.
  const matrixNumbers = new Set();
  for (const [i, col] of matrix.columns.entries()) {
    if (!col || !Number.isSafeInteger(col.number) || col.number !== i + 1 ||
        typeof col.heading !== 'string' || !col.heading.trim()) {
      errors.push('INVALID_MATRIX_COLUMN');
      continue;
    }
    if (matrixNumbers.has(col.number)) errors.push('DUPLICATE_MATRIX_COLUMN');
    matrixNumbers.add(col.number);
  }
  const seen = new Set();
  for (const [i, col] of source.columns.entries()) {
    if (!col || !Number.isSafeInteger(col.number) || col.number !== i + 1 || typeof col.heading !== 'string' || !col.heading.trim()) { errors.push('INVALID_SOURCE_COLUMN'); continue; }
    if (seen.has(col.number)) errors.push('DUPLICATE_SOURCE_COLUMN');
    seen.add(col.number);
    const target = matrix.columns[i];
    if (!target || target.number !== col.number || target.heading !== col.heading) errors.push('COLUMN_MISMATCH');
  }
  const notes = new Map();
  for (const f of source.footnotes) {
    if (!f || typeof f.id !== 'string' || !f.id.trim() || typeof f.text !== 'string' || !f.text.trim()) { errors.push('INVALID_SOURCE_FOOTNOTE'); continue; }
    if (notes.has(f.id)) errors.push('DUPLICATE_SOURCE_FOOTNOTE');
    notes.set(f.id, f.text);
  }
  if (notes.size !== matrix.footnotes.length) errors.push('FOOTNOTE_COUNT_MISMATCH');
  const matrixNoteIds = new Set();
  for (const f of matrix.footnotes) {
    if (!f || typeof f.id !== 'string' || !f.id.trim() || typeof f.text !== 'string' || !f.text.trim()) {
      errors.push('INVALID_MATRIX_FOOTNOTE');
      continue;
    }
    if (matrixNoteIds.has(f.id)) errors.push('DUPLICATE_MATRIX_FOOTNOTE');
    matrixNoteIds.add(f.id);
  }
  for (const [i, f] of matrix.footnotes.entries()) {
    if (!f || !notes.has(f.id) || notes.get(f.id) !== f.text) errors.push('FOOTNOTE_MISMATCH');
    // Matching note sets are not enough: order is part of the transcribed form.
    if (f && source.footnotes[i]?.id !== f.id) errors.push('FOOTNOTE_ORDER_MISMATCH');
  }
  return { matched: errors.length === 0, errors: [...new Set(errors)], legallyVerified: false, releaseAllowed: false };
}
