const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
// A syntactically valid official publication locator is necessary, never sufficient,
// for independent verification. Reject lookalike domains and arbitrary HTTPS URLs.
export function isOfficialPublicationLocator(value) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      url.hostname === 'publication.pravo.gov.ru' &&
      url.username === '' && url.password === '' &&
      url.port === '' && url.search === '' && url.hash === '' &&
      /^\\/document\\/000120[0-9]{10}$/.test(url.pathname);
  } catch { return false; }
}
export function assessFormReleaseGate({ matrices, requiredForms, evidence } = {}) {
  if (!Array.isArray(requiredForms) || !Array.isArray(matrices) || !Array.isArray(evidence)) throw new TypeError('INVALID_INPUT');
  const blockers = [];
  const ids = new Set();
  for (const id of requiredForms) {
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/i.test(id) || ids.has(id)) throw new TypeError('INVALID_REQUIRED_FORM');
    ids.add(id);
    const matches = matrices.filter(m => m && own(m,'id') && m.id === id);
    if (matches.length !== 1) { blockers.push({ id, reason: matches.length ? 'DUPLICATE_MATRIX' : 'MISSING_MATRIX' }); continue; }
    const m = matches[0];
    if (m.status !== 'VERIFIED' || m.legallyVerified !== true) { blockers.push({id,reason:'NOT_LEGALLY_VERIFIED'}); continue; }
    if (!Array.isArray(m.fields) || m.fields.length === 0 || !m.fields.every(f => typeof f === 'string' && f.length > 0) || new Set(m.fields).size !== m.fields.length) { blockers.push({id,reason:'INVALID_FIELDS'}); continue; }
    const proof = evidence.filter(e => e && e.formId === id);
    if (proof.length !== 1 || proof[0].independentlyReviewed !== true || proof[0].allFootnotesChecked !== true || proof[0].effectiveEditionChecked !== true || !isOfficialPublicationLocator(proof[0].officialSourceUrl)) {
      blockers.push({id,reason:'INCOMPLETE_OFFICIAL_EVIDENCE'});
    }
  }
  return Object.freeze({ formMatricesReady: blockers.length === 0 && requiredForms.length > 0, blockers });
}
