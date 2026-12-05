import test from 'node:test';
import assert from 'node:assert/strict';
import {previewExport1486VerifiedReplacement as check} from './export1486-verified-replacement.mjs';
const row=(line,grams,revisionId='v1')=>({organizationId:'A',year:2026,revisionId,lotId:'L',documentType:'DT',documentNumber:'N',documentLine:line,grams,evidenceVerified:true});
const old=row('1','60'),other=row('2','20','other');
const base=()=>({organizationId:'A',year:2026,previousRevision:'v1',currentRevision:'v2',lots:[{organizationId:'A',year:2026,lotId:'L',availableGrams:'100',sourceVerified:true}],activeReservations:[old,other],previousRows:[old],otherReservations:[other],currentRows:[row('1','70','v2')]});
const run=extra=>check({...base(),...extra});
test('exact partition allows staging replacement and preserves other reservation',()=>{const r=run();assert.equal(r.status,'STAGING');assert.equal(r.verifiedPartition,true);assert.equal(r.activeCount,2);assert.equal(r.lotBalances[0].remainingGrams,'10');assert.equal(r.publicationAllowed,false)});
test('unaccounted active reservation blocked',()=>assert.equal(run({otherReservations:[]}).reason,'UNACCOUNTED_ACTIVE_RESERVATION'));
test('invented replacement cannot release allocation',()=>assert.equal(run({previousRows:[row('3','60')]}).reason,'RESERVATION_NOT_ACTIVE'));
test('tampered replacement mass blocked',()=>assert.equal(run({previousRows:[row('1','61')]}).reason,'RESERVATION_SNAPSHOT_MISMATCH'));
test('tampered lot identity blocked',()=>assert.equal(run({previousRows:[{...old,lotId:'OTHER'}]}).reason,'RESERVATION_SNAPSHOT_MISMATCH'));
test('other reservation may not be omitted or altered',()=>assert.equal(run({otherReservations:[row('2','21','other')]}).reason,'RESERVATION_SNAPSHOT_MISMATCH'));
test('cannot release another revision',()=>assert.equal(run({previousRows:[other],otherReservations:[old]}).reason,'REPLACEMENT_REVISION_MISMATCH'));
test('previous revision cannot be retained in other partition',()=>assert.equal(run({previousRows:[old],otherReservations:[{...old,documentLine:'2',grams:'20'}]}).reason,'UNRELEASED_PREVIOUS_REVISION'));
test('overlapping partitions rejected',()=>assert.equal(run({otherReservations:[old,other]}).reason,'DUPLICATE_PARTITION_RESERVATION'));
test('duplicate active document line rejected',()=>assert.equal(run({activeReservations:[old,{...old,lotId:'X'},other]}).reason,'DUPLICATE_ACTIVE_RESERVATION'));
test('unverified active reservation rejected',()=>assert.equal(run({activeReservations:[{...old,evidenceVerified:false},other]}).reason,'UNVERIFIED_ACTIVE_RESERVATION'));
test('foreign active reservation rejected',()=>assert.equal(run({activeReservations:[{...old,organizationId:'B'},other]}).reason,'UNVERIFIED_ACTIVE_RESERVATION'));
test('current capacity still enforced after partition',()=>assert.equal(run({currentRows:[row('1','90','v2')]}).reason,'LOT_CAPACITY_EXCEEDED'));
test('24-digit mass remains exact',()=>{const huge='999999999999999999999999';const r=run({lots:[{...base().lots[0],availableGrams:huge}],activeReservations:[row('1',huge)],previousRows:[row('1',huge)],otherReservations:[],currentRows:[row('1','1','v2')]});assert.equal(r.status,'STAGING');assert.equal(r.deltaGrams,'-999999999999999999999998')});

test('current rows cannot be assigned to an unrelated revision',()=>assert.equal(run({currentRows:[row('1','70','v3')]}).reason,'CURRENT_REVISION_MISMATCH'));
test('current rows must carry an explicit revision identity',()=>assert.equal(run({currentRows:[{...row('1','70','v2'),revisionId:''}]}).reason,'CURRENT_REVISION_MISMATCH'));
test('same revision with whitespace variation cannot replace itself',()=>assert.equal(run({currentRevision:' v1 '}).reason,'INVALID_CONTEXT'));
test('new rows must be verified before capacity preview',()=>assert.equal(run({currentRows:[{...row('1','70','v2'),evidenceVerified:false}]}).reason,'CURRENT_REVISION_MISMATCH'));

test('already-active target revision cannot be silently retained',()=>assert.equal(run({activeReservations:[old,row('2','20','v2')],otherReservations:[row('2','20','v2')]}).reason,'CURRENT_REVISION_ALREADY_ACTIVE'));
test('target revision with whitespace-normalized identity is rejected',()=>assert.equal(run({activeReservations:[old,row('2','20',' v2 ')],otherReservations:[row('2','20',' v2 ')]}).reason,'CURRENT_REVISION_ALREADY_ACTIVE'));
