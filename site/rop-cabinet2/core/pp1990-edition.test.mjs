import test from 'node:test';
import assert from 'node:assert/strict';
import {feeReportEdition,annualImportReportEdition} from './pp1990-edition.mjs';
test('PP650 point 5 applies from Jan 1 2027, not Sept 2026',()=>{
 assert.equal(feeReportEdition('2026-12-31').edition,'2025-12-30');
 assert.equal(feeReportEdition('2027-01-01').edition,'2026-05-30');
 assert.equal(feeReportEdition('2027-04-15').app3AutomaticColumnsFrom,'2028-01-01');
 assert.equal(annualImportReportEdition({year:2026,submissionDate:'2026-12-31'}),null);
 assert.equal(annualImportReportEdition({year:2026,submissionDate:'2027-04-15'}).annualImportTransitionEnd,'2027-12-31');
 assert.equal(annualImportReportEdition({year:2027,submissionDate:'2028-04-15'}).edition,'2026-05-30');
 assert.equal(annualImportReportEdition({year:2028,submissionDate:'2029-04-15'}),null);
 assert.equal(feeReportEdition('2027-02-29'),null);
});
