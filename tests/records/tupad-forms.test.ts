import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { TUPAD_DEMO_RECORDS } from "../../src/features/tupad/demo-data.server";
import { TUPAD_STATUSES, findTupadDemoRecord } from "../../src/features/tupad/demo-records";
import { TUPAD_FORM_SCHEMA, TUPAD_VALIDATION_MATRIX, createTupadFormSchema, tupadFormDefaults } from "../../src/features/tupad/form-validation";
import { createTupadDemoStore } from "../../src/features/tupad/demo-store";
import { getTupadDemoCapabilities } from "../../src/features/tupad/demo-capabilities";
import type { AuthorizationContext } from "../../src/lib/auth/types";
import { DEFAULT_ROLE_PERMISSIONS, SYSTEM_ROLES } from "../../src/db/catalog";

const full = {view:true,create:true,update:true};
const create = (store: ReturnType<typeof createTupadDemoStore>, input: unknown, caps = full, submission: string = randomUUID()) => store.create(input, caps, submission);
const valid = () => ({...tupadFormDefaults(),tupadId:"DEMO-NEW",firstName:"Fictional",lastName:"Applicant"});
function context(role: AuthorizationContext["role"]["key"], assigned = true): AuthorizationContext {
  return { user:{id:"synthetic"}, profile:{id:"synthetic",fullName:"Fictional",username:"synthetic",roleId:"role",accountStatus:"ACTIVE"},
    role:{id:"role",name:role,key:role},permissions:DEFAULT_ROLE_PERMISSIONS[role],programs:assigned?["TUPAD"]:[] };
}
test("matrix covers 19 fields in four groups and marks requiredness as provisional",()=>{
  assert.equal(TUPAD_VALIDATION_MATRIX.length,19);
  assert.equal(new Set(TUPAD_VALIDATION_MATRIX.map(f=>f.section)).size,4);
  assert.deepEqual(TUPAD_VALIDATION_MATRIX.filter(f=>f.required).map(f=>f.name),["tupadId","firstName","lastName","status"]);
  for(const field of TUPAD_VALIDATION_MATRIX)assert.equal(field.businessRequiredness,"owner approval pending");
  assert.ok(createTupadFormSchema({firstName:false}).safeParse({...valid(),firstName:"",sourceFile:"",sourceSheet:""}).success);
});
test("minimal valid input keeps all optional fields blank and trims text",()=>{
  const parsed=TUPAD_FORM_SCHEMA.parse({...valid(),firstName:"  Fictional  "});
  assert.equal(parsed.firstName,"Fictional");assert.equal(parsed.middleName,"");assert.equal(parsed.totalAmount,"");
});
for(const key of ["tupadId","firstName","lastName","status"])test(`required demo field: ${key}`,()=>{
  assert.equal(TUPAD_FORM_SCHEMA.safeParse({...valid(),[key]:" "}).success,false);
});
for(const status of TUPAD_STATUSES)test(`official status accepted without deriving release: ${status}`,()=>{
  assert.ok(TUPAD_FORM_SCHEMA.safeParse({...valid(),status,totalAmount:""}).success);
});
for(const [key,value] of [["status","Paid"],["birthdate","2025-02-29"],["birthdate","2024-02-30"],["birthdate","2024-13-01"],["birthdate","01/02/2024"],
  ["daysWorked","-1"],["daysWorked","1.5"],["daysWorked","1e2"],["daysWorked","1000000"],["dailyWage","-1"],["totalAmount","NaN"],["totalAmount","Infinity"],
  ["totalAmount","1e4"],["totalAmount","1,000"],["totalAmount","1.234"],["totalAmount","1000000000000"],["firstName","a\u0001b"],["lastName","x".repeat(121)]]) {
  test(`invalid ${key}: ${JSON.stringify(value)}`,()=>assert.equal(TUPAD_FORM_SCHEMA.safeParse({...valid(),[key]:value}).success,false));
}
test("calendar and numeric zero/decimal boundaries remain explicit",()=>{
  for(const birthdate of ["","2024-02-29","2000-01-01"])assert.ok(TUPAD_FORM_SCHEMA.safeParse({...valid(),birthdate}).success);
  for(const totalAmount of ["","0","0.00","999999999999.99"])assert.ok(TUPAD_FORM_SCHEMA.safeParse({...valid(),totalAmount,daysWorked:"0"}).success);
});
test("strict schema denies hidden internal properties and non-string values",()=>{
  for(const extra of [{id:"demo-tupad-1"},{demonstration:false},{fullName:"injected"},{daysWorked:3}])assert.equal(TUPAD_FORM_SCHEMA.safeParse({...valid(),...extra}).success,false);
});
test("edit defaults round-trip every field, null to blank and decimal text unchanged",()=>{
  const source=TUPAD_DEMO_RECORDS[2],values=tupadFormDefaults(source);
  assert.equal(values.firstName,"Demonstration");assert.equal(values.lastName,"Beneficiary 03");
  assert.equal(values.middleName,"");assert.equal(values.daysWorked,"10");assert.equal(values.dailyWage,"570.00");
  assert.ok(TUPAD_FORM_SCHEMA.safeParse(values).success);
  assert.equal(tupadFormDefaults(TUPAD_DEMO_RECORDS[0]).totalAmount,"");
});
test("store creates all fields without calculating money, payroll releases or source classification",()=>{
  const store=createTupadDemoStore(TUPAD_DEMO_RECORDS);
  const result=create(store,{...valid(),middleName:"Demo",extensionName:"Jr.",daysWorked:"10",dailyWage:"570.00",totalAmount:"0.01",status:"Pending"},full);
  assert.equal(result.ok,true);if(!result.ok)return;
  const row=findTupadDemoRecord(store.getSnapshot(),result.id)!;
  assert.equal(row.fullName,"Fictional Demo Applicant Jr.");assert.equal(row.totalAmount,"0.01");assert.equal(row.status,"Pending");
  assert.equal(row.daysWorked,10);assert.equal(row.birthdate,null);assert.equal(row.demonstration,true);
  assert.equal(store.getSnapshot().length,25);assert.equal(TUPAD_DEMO_RECORDS.length,24);
});
test("snapshots immutable and stable until successful save; notifications unsubscribe correctly",()=>{
  const store=createTupadDemoStore(TUPAD_DEMO_RECORDS),initial=store.getSnapshot();let calls=0;
  const unsubscribe=store.subscribe(()=>calls++);
  assert.equal(store.getSnapshot(),initial);assert.notEqual(initial,TUPAD_DEMO_RECORDS);
  assert.ok(Object.isFrozen(initial));assert.ok(Object.isFrozen(initial[0]));
  assert.equal(create(store,{},full).ok,false);assert.equal(calls,0);assert.equal(store.getSnapshot(),initial);
  create(store,valid(),full);assert.equal(calls,1);assert.notEqual(store.getSnapshot(),initial);assert.equal(store.getServerSnapshot(),initial);
  unsubscribe();create(store,{...valid(),tupadId:"DEMO-ANOTHER"},full);assert.equal(calls,1);
});
test("repeated TUPAD identifiers are allowed; updates retain internal participation identity",()=>{
  const store=createTupadDemoStore(TUPAD_DEMO_RECORDS);
  assert.equal(create(store,{...valid(),tupadId:"ｄｅｍｏ-００１"},full).ok,true);
  assert.deepEqual(store.update("demo-tupad-1",{...tupadFormDefaults(TUPAD_DEMO_RECORDS[0]),firstName:"Edited"},full),{ok:true,id:"demo-tupad-1"});
  assert.equal(store.getSnapshot()[0].firstName,"Edited");assert.equal(store.getSnapshot().length,25);
  assert.deepEqual(store.update("demo-tupad-2",{...valid(),tupadId:"DEMO-001"},full),{ok:true,id:"demo-tupad-2"});
  assert.deepEqual(store.update("../missing",valid(),full),{ok:false,reason:"missing"});
});
test("store rechecks view and operation permissions independently on every save",()=>{
  const store=createTupadDemoStore(TUPAD_DEMO_RECORDS),initial=store.getSnapshot();
  for(const caps of [{view:false,create:true,update:true},{view:true,create:false,update:false}]){
    assert.deepEqual(create(store,valid(),caps),{ok:false,reason:"forbidden"});
    assert.deepEqual(store.update("demo-tupad-1",valid(),caps),{ok:false,reason:"forbidden"});
  }
  assert.equal(store.getSnapshot(),initial);
  assert.equal(create(store,valid(),{view:true,create:true,update:false}).ok,true);
  assert.equal(store.update("demo-tupad-1",{...valid(),tupadId:"DEMO-EDITED"},{view:true,create:false,update:true}).ok,true);
});
test("stores are per-workspace, reset on recreation, and refuse non-demo fixture input",()=>{
  const first=createTupadDemoStore(TUPAD_DEMO_RECORDS),second=createTupadDemoStore(TUPAD_DEMO_RECORDS);
  create(first,valid(),full);assert.equal(second.getSnapshot().length,24);
  assert.equal(createTupadDemoStore(TUPAD_DEMO_RECORDS).getSnapshot().length,24);
  assert.throws(()=>createTupadDemoStore([{...TUPAD_DEMO_RECORDS[0],demonstration:false} as never]));
});
test("submission keys prevent replay without confusing repeated beneficiary IDs",()=>{
  const store=createTupadDemoStore(TUPAD_DEMO_RECORDS),key=randomUUID();
  assert.equal(create(store,{...valid(),tupadId:"DEMO-001"},full,key).ok,true);
  assert.deepEqual(create(store,valid(),full,key.toUpperCase()),{ok:false,reason:"conflict"});
  assert.equal(create(store,{...valid(),tupadId:"DEMO-001"}).ok,true);
  assert.deepEqual(create(store,valid(),full,"invalid"),{ok:false,reason:"invalid"});
  assert.equal(store.getSnapshot().length,26);
});
test("manual payloads cannot forge provenance; edits retain original historical labels",()=>{
  const store=createTupadDemoStore(TUPAD_DEMO_RECORDS);
  for(const extra of [{sourceFile:"forged"},{sourceSheet:"forged"},{source_file:"forged"},{source_sheet:"forged"}]){
    assert.deepEqual(create(store,{...valid(),...extra}),{ok:false,reason:"invalid"});
    assert.deepEqual(store.update("demo-tupad-3",{...valid(),...extra},full),{ok:false,reason:"invalid"});
  }
  assert.equal(store.update("demo-tupad-3",tupadFormDefaults(TUPAD_DEMO_RECORDS[2]),full).ok,true);
  assert.equal(store.getSnapshot()[2].sourceFile,TUPAD_DEMO_RECORDS[2].sourceFile);
  assert.equal(store.getSnapshot()[2].sourceSheet,TUPAD_DEMO_RECORDS[2].sourceSheet);
  assert.equal(Object.keys(tupadFormDefaults()).length,17);
  assert.equal(tupadFormDefaults().status,"Pending");
});
for(const {key} of SYSTEM_ROLES)test(`capabilities use actual grants and program scope: ${key}`,()=>{
  const assigned=context(key),unassigned=context(key,false),caps=getTupadDemoCapabilities(assigned);
  assert.equal(caps.view,true);assert.equal(caps.create,assigned.permissions.includes("tupad.create"));assert.equal(caps.update,assigned.permissions.includes("tupad.update"));
  assert.equal(getTupadDemoCapabilities(unassigned).view,key==="SUPER_ADMIN");
  assert.deepEqual(getTupadDemoCapabilities({...assigned,permissions:[]}),{view:false,create:false,update:false});
  assert.deepEqual(getTupadDemoCapabilities({...assigned,permissions:["tupad.create","tupad.update"]}),{view:false,create:false,update:false});
});
test("no persistence, network, server action or live adapter added to demo save surface",()=>{
  for(const file of ["demo-store.ts","form-validation.ts","tupad-workspace.tsx","tupad-record-form.tsx"]){
    const source=readFileSync(`src/features/tupad/${file}`,"utf8");
    assert.doesNotMatch(source,/\bfetch\s*\(|\b(?:localStorage|sessionStorage|indexedDB)\b|["']use server["']|from ["'](?:postgres|@\/db\/connection|@\/lib\/supabase)/);
  }
});
