import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dashboardContext } from "../dashboard/fixtures";
import { canCreateManagedTupad, canReviewManagedTupad } from "../../src/features/tupad/management/policy";
import { applicationDecisionSchema, participantCreateSchema, managedDirectory, nextApplicationDecision, managedPersonalFields, TUPAD_SOURCE_BATCHES } from "../../src/features/tupad/management/model";
import { registerTemporary, decideTemporary } from "../../src/features/tupad/management/temporary-workflow";
const capabilities={view:true,create:true,decide:true,reopen:true};
const registration=()=>({submissionId:randomUUID(),category:"Applicants" as const,year:2026,batchId:TUPAD_SOURCE_BATCHES[0].id,duplicateReview:true,values:{...Object.fromEntries(managedPersonalFields.map(field=>[field.name,""])),firstName:"Fictional",lastName:"Participant",tupadId:"SYNTHETIC"}});
test("employee registration cannot forge a beneficiary or decision classification",()=>{
  assert.ok(participantCreateSchema.safeParse(registration()).success);
  for(const extra of [{category:"Beneficiaries"},{applicationDecision:"Approved"},{actorId:randomUUID()},{sourceFile:"forged"}])assert.equal(participantCreateSchema.safeParse({...registration(),...extra}).success,false);
  const rows=registerTemporary([],registration(),capabilities);assert.equal(rows[0].applicationDecision,"Pending Review");assert.equal(managedDirectory(rows[0]),"Applicants");assert.equal(rows[0].paymentStatus,null);
});
test("approve projects to Beneficiaries without changing identity, batch, classification or payroll",()=>{
  const rows=registerTemporary([],registration(),capabilities),before=rows[0];
  const after=decideTemporary(rows,{id:before.id,expectedVersion:1,requestId:randomUUID(),action:"approve",reason:""},capabilities);
  assert.equal(after.length,1);assert.equal(managedDirectory(after[0]),"Beneficiaries");
  for(const key of ["id","personId","batchId","year","category","participationKind","workflowStatus","paymentStatus","registrationState","values"] as const)assert.deepEqual(after[0][key],before[key]);
  assert.equal(after[0].decisionHistory?.[0].from,"Pending Review");assert.equal(after[0].version,2);
});
test("not approved and reopen require reasons and retain every previous decision",()=>{
  let rows=registerTemporary([],registration(),capabilities);
  const decide=(action:string,reason:string)=>({id:rows[0].id,expectedVersion:rows[0].version,requestId:randomUUID(),action,reason});
  for(const action of ["not_approve","reopen"])assert.equal(applicationDecisionSchema.safeParse(decide(action,"  ")).success,false);
  rows=decideTemporary(rows,decide("not_approve","Synthetic review reason"),capabilities);assert.equal(managedDirectory(rows[0]),"Applicants");
  rows=decideTemporary(rows,decide("reopen","Synthetic reconsideration"),capabilities);assert.equal(rows[0].applicationDecision,"Pending Review");
  assert.deepEqual(rows[0].decisionHistory?.map(event=>event.to),["Not Approved","Pending Review"]);
});
test("STAFF creator rights are not reviewer rights and decide/reopen designations are independent",()=>{
  const context=dashboardContext("STAFF",["TUPAD"]);context.permissions=["tupad.view","tupad.create","tupad.update"];
  assert.ok(canCreateManagedTupad(context,true));assert.equal(canReviewManagedTupad(context),false);assert.ok(canReviewManagedTupad(context,true));
  let rows=registerTemporary([],registration(),capabilities),input={id:rows[0].id,expectedVersion:1,requestId:randomUUID(),action:"approve",reason:""};
  assert.throws(()=>decideTemporary(rows,input,{view:true,create:true}));rows=decideTemporary(rows,input,{view:true,create:false,decide:true});
  input={...input,expectedVersion:2,requestId:randomUUID(),action:"reopen",reason:"Synthetic review"};
  assert.throws(()=>decideTemporary(rows,input,{view:true,create:true,decide:true,reopen:false}));
  assert.equal(decideTemporary(rows,input,{view:true,create:false,reopen:true})[0].applicationDecision,"Pending Review");
});
test("roles, ACTIVE status, actual grants and assignment remain mandatory",()=>{
  for(const role of ["SUPER_ADMIN","ADMIN","STAFF","ENCODER","VIEWER"] as const){
    const context=dashboardContext(role,["TUPAD"]);context.permissions=["tupad.view","tupad.update"];
    assert.equal(canReviewManagedTupad(context,true),["SUPER_ADMIN","ADMIN","STAFF"].includes(role));
    if(role==="ADMIN")assert.equal(canReviewManagedTupad(context),false);
    context.permissions=["tupad.view"];assert.equal(canReviewManagedTupad(context,true),false);
    context.permissions=["tupad.view","tupad.update"];Object.assign(context.profile,{accountStatus:"DISABLED"});assert.equal(canReviewManagedTupad(context,true),false);
  }
  const unassigned=dashboardContext("STAFF",[]);unassigned.permissions=["tupad.view","tupad.update"];assert.equal(canReviewManagedTupad(unassigned,true),false);
});
test("stale versions, replay IDs, illegal transitions and forged fields are refused",()=>{
  const rows=registerTemporary([],registration(),capabilities),input={id:rows[0].id,expectedVersion:1,requestId:randomUUID(),action:"approve",reason:""};
  assert.throws(()=>registerTemporary(rows,{...registration(),submissionId:rows[0].submissionId},capabilities));
  const approved=decideTemporary(rows,input,capabilities);
  assert.throws(()=>decideTemporary(approved,input,capabilities));assert.throws(()=>decideTemporary(approved,{...input,requestId:randomUUID()},capabilities));
  for(const extra of [{actorId:randomUUID()},{category:"Beneficiaries"},{paymentStatus:"Released"},{sourceSheet:"forged"}])assert.equal(applicationDecisionSchema.safeParse({...input,...extra}).success,false);
  assert.equal(nextApplicationDecision("Approved","not_approve"),null);assert.equal(nextApplicationDecision("Pending Review","reopen"),null);
});
test("historical decisions stay unknown; no DIDNT WORK to Not Approved inference or beneficiary backfill",()=>{
  assert.equal(nextApplicationDecision(null,"approve"),null);assert.equal(nextApplicationDecision(undefined,"not_approve"),null);
  assert.equal(managedDirectory({category:"Beneficiaries",applicationDecision:null}),"Beneficiaries");assert.equal(managedDirectory({category:"Applicants",applicationDecision:null}),"Applicants");
  const migration=readFileSync("src/features/tupad/management/migrations/0002_tupad_application_decisions_candidate.sql","utf8");assert.doesNotMatch(migration,/UPDATE app\.tupad_records|INSERT INTO app\.tupad_records/);assert.match(migration,/BEFORE TRUNCATE/);
});
