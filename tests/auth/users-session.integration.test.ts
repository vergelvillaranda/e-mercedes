import assert from "node:assert/strict";
import test from "node:test";
import { createOfflineHarness, offlineBoundaryViolationCount } from "./support/offline-harness";
import { usersServerSource } from "../users/source";
import { AccessError } from "../../src/lib/auth/policy";
const users=usersServerSource();
const input={targetId:"demo-user-003",expectedVersion:1,submissionId:"00000000-0000-4000-8000-000000000100",operation:"role-draft",proposedRole:"VIEWER"};
async function review(h:ReturnType<typeof createOfflineHarness>,data:unknown=input) {
  return (await h.runRequest("render","/administration/users",()=>users.handleUserReview(new Request("http://127.0.0.1:4318/administration/users/review",{
    method:"POST",headers:{Origin:"http://127.0.0.1:4318",Host:"127.0.0.1:4318","Content-Type":"application/json"},body:JSON.stringify(data)
  }),async()=>{try{return await h.guards.requireActiveProfile();}catch(error){if(error instanceof h.policy.AccessError)throw new AccessError(error.reason);throw error;}}))).result!;
}
test("users directory and draft review consume actual SSR cookie handoff with mocked provider/DB only",async()=>{
  const h=createOfflineHarness();await h.login();assert.ok(h.cookieJar.size>0);
  const access=await h.runRequest("render","/administration/users",()=>h.guards.requirePageAccess("/administration/users"));
  assert.equal(users.getSyntheticDirectory(access.result!).records.length,24);assert.equal((await review(h)).status,200);
  assert.deepEqual(h.state.audit,["LOGIN"]);assert.equal(offlineBoundaryViolationCount(),0);
});
for(const role of ["ADMIN","STAFF","ENCODER","VIEWER"] as const)
  test(`${role} cannot use reserved reviews; only ADMIN has canonical directory read grant`,async()=>{
    const h=createOfflineHarness({role});await h.login();
    const access=await h.runRequest("render","/administration/users",()=>h.guards.requirePageAccess("/administration/users"));
    assert.equal(access.redirected,role==="ADMIN"?null:"/access-denied");assert.equal((await review(h)).status,403);
  });
test("review rechecks disabled status and revoked grants rather than earlier capabilities",async()=>{
  const h=createOfflineHarness();await h.login();h.state.scenario.grants=["users.view"];assert.equal((await review(h)).status,403);
  h.state.scenario.disabled=true;assert.equal((await review(h)).status,403);
});
test("expired users session refreshes through official SDK and review remains draft-only",async()=>{
  const h=createOfflineHarness();h.seedExpiredSession();assert.equal((await h.proxy("/administration/users")).status,200);
  assert.ok(h.state.calls.includes("/auth/v1/token:refresh_token"));assert.equal((await review(h)).status,200);assert.deepEqual(h.state.audit,[]);
});
test("invalid and rejected refresh sessions cannot obtain review data",async()=>{
  const h=createOfflineHarness({refreshFailure:true});h.seedExpiredSession();assert.equal((await h.proxy("/administration/users")).status,307);assert.equal((await review(h)).status,401);
  assert.equal((await h.proxy("/login")).headers.get("location"),null);h.cookieJar.set("e-peso-auth","not-a-session");assert.equal((await review(h)).status,401);
});
test("unexpected provider failures never expose diagnostic details",async()=>{
  const h=createOfflineHarness();await h.login();h.state.scenario.providerFailure=true;
  const response=await review(h);assert.ok([401,503].includes(response.status));assert.doesNotMatch(await response.text(),/PRIVATE|token|demo-user|proposedRole/);assert.equal(offlineBoundaryViolationCount(),0);
});
test("logout clears admin session; protected targets and forged actors remain denied",async()=>{
  const h=createOfflineHarness();await h.login();assert.equal((await review(h,{...input,targetId:"demo-user-001"})).status,403);
  assert.equal((await review(h,{...input,actorId:"forged"})).status,400);await h.logout();assert.equal((await review(h)).status,401);assert.deepEqual(h.state.audit,["LOGIN","LOGOUT"]);
});
