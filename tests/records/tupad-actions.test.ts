import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { actionHarness } from "../tupad-persistence/action-harness";
import { tupadFormDefaults } from "../../src/features/tupad/form-validation";
import { AccessError } from "../../src/lib/auth/policy";
import type { Database } from "../../src/db/connection";

const actor=randomUUID(),record=randomUUID();
const input=()=>({submissionId:randomUUID(),values:{...tupadFormDefaults(),tupadId:"SYNTHETIC-ID",firstName:"Fictional",lastName:"Applicant"}});
function harness(headers?:Headers){
  const calls:string[]=[];
  const actions=actionHarness({headers,user:async()=>{calls.push("identity");return{id:actor};},database:async()=>{calls.push("database");return {} as Database;},
    factory:dependencies=>({
      createManual:async()=>{calls.push((await dependencies.getVerifiedUser()).id);return {ok:true,data:{id:record,version:1,privateCanary:"DO_NOT_RETURN"}};},
      updateManual:async()=>{calls.push((await dependencies.getVerifiedUser()).id);return {ok:true,data:{id:record,version:2,privateCanary:"DO_NOT_RETURN"}};},
    })});
  return {actions,calls};
}
test("Create/Edit action boundaries authenticate and return only id/version",async()=>{
  const {actions,calls}=harness();
  assert.deepEqual(await actions.createTupadApplication(input()),{ok:true,data:{id:record,version:1}});
  assert.deepEqual(await actions.editTupadApplication({id:record,expectedVersion:1,values:input().values}),{ok:true,data:{id:record,version:2}});
  assert.deepEqual(calls,["identity","database",actor,"identity","database",actor]);
});
const rejectedHeaders:Record<string,string>[]=[
  {host:"127.0.0.1:4320"},{origin:"null",host:"127.0.0.1:4320"},
  {origin:"http://evil.invalid",host:"127.0.0.1:4320"},{origin:"http://127.0.0.1:4320/path",host:"127.0.0.1:4320"},
  {origin:"http://127.0.0.1:4320/",host:"127.0.0.1:4320"},{origin:"http://127.0.0.1:4320",host:"other.invalid"},
  {origin:"http://127.0.0.1:4320",host:"127.0.0.1:4320","sec-fetch-site":"cross-site"},
  {origin:"http://evil.invalid",host:"127.0.0.1:4320","x-forwarded-host":"evil.invalid"},
];
for(const header of rejectedHeaders)test(`Origin check fails closed: ${JSON.stringify(header)}`,async()=>{
  const {actions,calls}=harness(new Headers(header));
  assert.deepEqual(await actions.createTupadApplication(input()),{ok:false,error:"denied"});assert.deepEqual(calls,[]);
});
for(const extra of [{actorId:actor},{createdBy:actor},{permissions:["tupad.create"]},{sourceFile:"FORGED"},{source_sheet:"FORGED"}])
  test(`crafted top-level keys rejected: ${Object.keys(extra)[0]}`,async()=>{
    const {actions,calls}=harness();assert.deepEqual(await actions.createTupadApplication({...input(),...extra}),{ok:false,error:"validation"});
    assert.deepEqual(calls,["identity"]);
  });
test("crafted nested provenance rejected for Create and Edit",async()=>{
  const {actions}=harness();
  for(const extra of [{sourceFile:"FORGED"},{sourceSheet:"FORGED"},{source_file:"FORGED"},{source_sheet:"FORGED"}]){
    const values={...input().values,...extra};
    assert.deepEqual(await actions.createTupadApplication({...input(),values}),{ok:false,error:"validation"});
    assert.deepEqual(await actions.editTupadApplication({id:record,expectedVersion:1,values}),{ok:false,error:"validation"});
  }
});
test("missing version and invalid form fields fail before DB resolution",async()=>{
  const {actions,calls}=harness();
  for(const values of [{...input().values,firstName:""},{...input().values,daysWorked:"-1"},{...input().values,totalAmount:"1.009"}])
    assert.deepEqual(await actions.createTupadApplication({...input(),values}),{ok:false,error:"validation"});
  assert.deepEqual(await actions.editTupadApplication({id:record,values:input().values}),{ok:false,error:"validation"});
  assert.ok(!calls.includes("database"));
});
test("anonymous/failed provider identity never reaches DB and leaks no diagnostic",async()=>{
  for(const error of [new AccessError("unauthenticated"),new Error("SYNTHETIC_TOKEN_PASSWORD_COOKIE")]){
    const actions=actionHarness({user:async()=>{throw error;},database:async()=>{throw new Error("DB_MUST_NOT_RUN");}});
    assert.deepEqual(await actions.createTupadApplication(input()),{ok:false,error:error instanceof AccessError?"denied":"unavailable"});
  }
});
test("default application database binding is unavailable without using any environment/connection factory",async()=>{
  const actions=actionHarness({user:async()=>({id:actor})});
  assert.deepEqual(await actions.createTupadApplication(input()),{ok:false,error:"unavailable"});
  assert.doesNotMatch(readFileSync("src/features/tupad/persistence/action-runtime.ts","utf8"),/from ["']@\/db["']|process\.env|postgres\(/);
});
