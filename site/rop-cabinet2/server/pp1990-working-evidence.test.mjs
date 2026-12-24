import test from 'node:test';
import assert from 'node:assert/strict';
import {loadWorkingEvidence} from './pp1990-working-evidence.mjs';
import {workingJournalBinding} from './pp1990-working-documents.mjs';

test('a verified snapshot cannot retain credit after one complete journal binding disappears',async()=>{
 const entries=[{id:'one',quantity:'600'},{id:'two',quantity:'400'}];
 const snapshot={source_ids:['one','two','proof'],evidence:{positions:[]},
  bindings:Object.fromEntries(entries.map(entry=>[entry.id,workingJournalBinding(entry)]))};
 const pool={query:async()=>({rows:[snapshot]})};
 const load=operations=>loadWorkingEvidence({pool,organizationId:'org',year:2026,operations});
 assert.equal((await load(entries)).evidence.verified,true);
 assert.equal((await load([entries[0]])).reason,'VERIFIED_JOURNAL_EVIDENCE_OUTDATED');
 assert.equal((await load([entries[0],{...entries[1],archived:true}])).reason,'VERIFIED_JOURNAL_EVIDENCE_OUTDATED');
 assert.equal((await load([entries[0],{...entries[1],quantity:'800'}])).reason,'VERIFIED_JOURNAL_EVIDENCE_OUTDATED');
});
