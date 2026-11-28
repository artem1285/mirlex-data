import test from 'node:test';
import assert from 'node:assert/strict';
import { assessFormReleaseGate } from './form-release-gate.mjs';
const good = {id:'pp1486-app1',status:'VERIFIED',legallyVerified:true,fields:['one','two']};
const proof = {formId:'pp1486-app1',independentlyReviewed:true,allFootnotesChecked:true,effectiveEditionChecked:true,officialSourceUrl:'https://publication.pravo.gov.ru/document/0001202611180029'};
const check = (matrices=[good], evidence=[proof], requiredForms=['pp1486-app1']) => assessFormReleaseGate({matrices,evidence,requiredForms});
test('requires nonempty scope',()=>assert.equal(check([],[],[]).formMatricesReady,false));
test('fully verified synthetic matrix passes isolated form gate only',()=>assert.equal(check().formMatricesReady,true));
test('missing form fails closed',()=>assert.deepEqual(check([],[],['pp1486-app1']).blockers[0].reason,'MISSING_MATRIX'));
test('duplicate form fails closed',()=>assert.equal(check([good,good]).blockers[0].reason,'DUPLICATE_MATRIX'));
test('staging cannot pass',()=>assert.equal(check([{...good,status:'STAGING'}]).blockers[0].reason,'NOT_LEGALLY_VERIFIED'));
test('unverified legal status cannot pass',()=>assert.equal(check([{...good,legallyVerified:false}]).formMatricesReady,false));
test('duplicate fields cannot pass',()=>assert.equal(check([{...good,fields:['x','x']}]).blockers[0].reason,'INVALID_FIELDS'));
test('missing footnotes check fails',()=>assert.equal(check([good],[{...proof,allFootnotesChecked:false}]).blockers[0].reason,'INCOMPLETE_OFFICIAL_EVIDENCE'));
test('missing edition check fails',()=>assert.equal(check([good],[{...proof,effectiveEditionChecked:false}]).formMatricesReady,false));
test('missing source fails',()=>assert.equal(check([good],[{...proof,officialSourceUrl:''}]).formMatricesReady,false));
test('duplicate evidence fails',()=>assert.equal(check([good],[proof,proof]).formMatricesReady,false));
test('invalid required IDs fail',()=>assert.throws(()=>check([],[],['../bad']),/INVALID_REQUIRED_FORM/));
test('duplicate required IDs fail',()=>assert.throws(()=>check([],[],['a','a']),/INVALID_REQUIRED_FORM/));

test('unofficial HTTPS and official-looking lookalikes fail closed', () => {
  for (const officialSourceUrl of [
    'https://example.com/document/0001202611180029',
    'https://publication.pravo.gov.ru.evil.test/document/0001202611180029',
    'https://publication.pravo.gov.ru@example.com/document/0001202611180029',
    'http://publication.pravo.gov.ru/document/0001202611180029',
    'https://publication.pravo.gov.ru/example',
    'https://publication.pravo.gov.ru/document/0001202611180029#fake',
  ]) {
    assert.equal(check([good],[{...proof,officialSourceUrl}]).formMatricesReady,false,officialSourceUrl);
  }
});

test('official locator refuses altered publication paths and URL metadata', () => {
  for (const officialSourceUrl of [
    'https://publication.pravo.gov.ru/document/0001202611180029?download=1',
    'https://publication.pravo.gov.ru:8443/document/0001202611180029',
    'https://publication.pravo.gov.ru/document/0001202611180029/extra',
    'https://publication.pravo.gov.ru/document/000120261118002',
    'https://publication.pravo.gov.ru/document/00012026111800290',
    'https://publication.pravo.gov.ru/document/0001202611180029%2Fextra',
    'https://user:password@publication.pravo.gov.ru/document/0001202611180029',
    'https://publication.pravo.gov.ru/document/0001202611180029#section',
  ]) {
    assert.equal(check([good],[{...proof,officialSourceUrl}]).formMatricesReady,false,officialSourceUrl);
  }
});
