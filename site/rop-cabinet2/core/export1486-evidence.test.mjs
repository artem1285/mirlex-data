import test from "node:test";
import assert from "node:assert/strict";
import {reserveExportEvidence} from "./export1486-evidence.mjs";
const a=(overrides={})=>({organizationId:"org1",documentType:"DT",documentNumber:"123",documentLine:"1",lotId:"lot1",grams:"1250",evidenceVerified:true,...overrides});
test("separate document lines are independently reservable",()=>{
 const r=reserveExportEvidence({organizationId:"org1",allocations:[a(),a({documentLine:"2",grams:"750"})]});
 assert.equal(r.status,"STAGING");assert.equal(r.lotTotals[0].grams,"2000");assert.equal(r.publicationAllowed,false);
});
test("same document line cannot be allocated twice",()=>{
 assert.equal(reserveExportEvidence({organizationId:"org1",allocations:[a(),a({lotId:"lot2"})]}).reason,"DOCUMENT_LINE_REUSED");
});
test("prior reservation prevents duplicate claim",()=>{
 assert.equal(reserveExportEvidence({organizationId:"org1",previouslyReserved:[a()],allocations:[a()]}).reason,"DOCUMENT_LINE_REUSED");
});
test("organization isolation and evidence required",()=>{
 assert.equal(reserveExportEvidence({organizationId:"org1",allocations:[a({organizationId:"org2"})]}).reason,"UNVERIFIED_EVIDENCE");
 assert.equal(reserveExportEvidence({organizationId:"org1",allocations:[a({evidenceVerified:false})]}).reason,"UNVERIFIED_EVIDENCE");
});
test("large integer mass stays exact",()=>{
 const r=reserveExportEvidence({organizationId:"org1",allocations:[a({grams:"999999999999999999999999"})]});
 assert.equal(r.lotTotals[0].grams,"999999999999999999999999");
});

test("lot identity is normalized consistently with capacity reconciliation",()=>{
 const r=reserveExportEvidence({organizationId:"org1",previouslyReserved:[a({lotId:" lot1 ",documentLine:"1",grams:"500"})],allocations:[a({lotId:"lot1",documentLine:"2",grams:"750"})]});
 assert.equal(r.status,"STAGING");
 assert.equal(r.lotTotals.length,1);
 assert.equal(r.lotTotals[0].grams,"1250");
 assert.equal(r.reservations[0].lotId,"lot1");
});

test("whitespace-only lot identity is rejected before reservation",()=>{
 const r=reserveExportEvidence({organizationId:"org1",allocations:[a({lotId:"   "})]});
 assert.equal(r.status,"BLOCKED");
 assert.equal(r.reason,"UNVERIFIED_EVIDENCE");
});
test("only new rows are returned, never previously reserved rows",()=>{
 const prior=a({documentLine:"1",grams:"500"});
 const current=a({documentLine:"2",grams:"750"});
 const r=reserveExportEvidence({organizationId:"org1",previouslyReserved:[prior],allocations:[current]});
 assert.equal(r.status,"STAGING");
 assert.equal(r.reservations.length,1);
 assert.equal(r.reservations[0].grams,"750");
 assert.equal(r.lotTotals[0].grams,"1250");
});

test("reject whitespace-only organization scope even with no allocations",()=>{
 const r=reserveExportEvidence({organizationId:"   ",allocations:[]});
 assert.equal(r.status,"BLOCKED");
 assert.equal(r.reason,"INVALID_CONTEXT");
});

test("malformed evidence context fails closed",()=>{
 for(const value of [null,undefined,[],42,"invalid"]){
  assert.deepEqual(reserveExportEvidence(value),{status:"BLOCKED",reason:"INVALID_CONTEXT",publicationAllowed:false});
 }
});
test("array-shaped verified evidence records are rejected",()=>{
 const forged=Object.assign([],a());
 assert.equal(reserveExportEvidence({organizationId:"org1",allocations:[forged]}).reason,"UNVERIFIED_EVIDENCE");
 assert.equal(reserveExportEvidence({organizationId:"org1",allocations:[],previouslyReserved:[forged]}).reason,"UNVERIFIED_EVIDENCE");
});

test("reject forged non-record customs evidence objects",()=>{
 for(const row of [Object.assign(new Date("2026-01-01"),a()),Object.assign(new Map(),a()),Object.assign(new String("x"),a())]){
  assert.equal(reserveExportEvidence({organizationId:"org1",allocations:[row]}).reason,"UNVERIFIED_EVIDENCE");
  assert.equal(reserveExportEvidence({organizationId:"org1",allocations:[],previouslyReserved:[row]}).reason,"UNVERIFIED_EVIDENCE");
 }
});
