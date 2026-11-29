import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {renderGapReport} from './official-form-gap-report-cli.mjs';
const source=new URL('../data/official-form-review-queue.staging.json',import.meta.url);
test('machine-readable report has all six blocked procedures',()=>{
 const output=renderGapReport(readFileSync(source,'utf8'));
 const report=JSON.parse(output);
 assert.equal(report.ready,false);
 assert.equal(report.releaseAllowed,false);
 assert.equal(report.gaps.length,6);
 assert.ok(report.gaps.every(g=>g.pendingChecks.length===5));
 assert.equal(output,renderGapReport(readFileSync(source,'utf8')));
});
test('CLI stdout exactly matches library output',()=>{
 const run=spawnSync(process.execPath,[new URL('./official-form-gap-report-cli.mjs',import.meta.url).pathname],{encoding:'utf8'});
 assert.equal(run.status,0,run.stderr);
 assert.equal(run.stdout,renderGapReport(readFileSync(source,'utf8')));
});
test('invalid input cannot yield a successful report',()=>{
 assert.throws(()=>renderGapReport('{bad json'));
 const report=JSON.parse(renderGapReport('null'));
 assert.equal(report.ready,false);
 assert.equal(report.releaseAllowed,false);
 assert.ok(report.queueErrors.includes('INVALID_QUEUE'));
});
