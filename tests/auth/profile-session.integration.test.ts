import assert from "node:assert/strict";
import test from "node:test";
import { createOfflineHarness, offlineBoundaryViolationCount } from "./support/offline-harness";
import { profileServerSource } from "../profile/source";
import { AccessError } from "../../src/lib/auth/policy";
const profile=profileServerSource();
async function preview(h:ReturnType<typeof createOfflineHarness>) {
  const origin="http://127.0.0.1:4318";
  return (await h.runRequest("render","/profile",()=>profile.handleProfilePreview(new Request(origin+"/profile/preview",{
    method:"POST",headers:{Origin:origin,Host:"127.0.0.1:4318","Content-Type":"application/json"},body:JSON.stringify({fullName:"Fictional Session Preview"})
  }),async()=>{try{return await h.guards.requireActiveProfile();}catch(error){if(error instanceof h.policy.AccessError)throw new AccessError(error.reason);throw error;}}))).result!;
}
test("profile uses actual official SSR session cookie handoff with mocked provider and DB boundaries",async()=>{
  const h=createOfflineHarness();await h.login();assert.ok(h.cookieJar.size>0);
  const own=await h.runRequest("render","/profile",async()=>profile.ownProfileSummary(await h.guards.requireActiveProfile()));
  assert.equal(own.result?.accountStatus,"ACTIVE");assert.doesNotMatch(JSON.stringify(own.result),/00000000-|token|privateMarker/);
  assert.equal((await preview(h)).status,200);assert.deepEqual(h.state.audit,["LOGIN"]);assert.equal(offlineBoundaryViolationCount(),0);
});
test("expired profile session refreshes through official SDK and remains usable",async()=>{
  const h=createOfflineHarness();h.seedExpiredSession();assert.equal((await h.proxy("/profile")).status,200);
  assert.ok(h.state.calls.includes("/auth/v1/token:refresh_token"));assert.equal((await preview(h)).status,200);
});
test("rejected profile refresh denies without a login redirect loop",async()=>{
  const h=createOfflineHarness({refreshFailure:true});h.seedExpiredSession();assert.equal((await h.proxy("/profile")).status,307);
  assert.equal((await h.proxy("/login")).headers.get("location"),null);assert.equal((await preview(h)).status,401);
});
test("malformed profile cookie never authorizes",async()=>{
  const h=createOfflineHarness();h.cookieJar.set("e-peso-auth","not-a-real-session");assert.equal((await preview(h)).status,401);
});
test("cookie presence is insufficient when provider identity verification rejects the token",async()=>{
  const h=createOfflineHarness();await h.login();h.state.tokens.clear();assert.equal((await preview(h)).status,401);
});
test("profile preview rechecks a newly disabled account on the following request",async()=>{
  const h=createOfflineHarness();await h.login();h.state.scenario.disabled=true;assert.equal((await preview(h)).status,403);
});
test("logout clears profile session while preserving unrelated cookies",async()=>{
  const h=createOfflineHarness();await h.login();h.cookieJar.set("unrelated","fictional-preference");await h.logout();
  assert.equal((await preview(h)).status,401);assert.equal(h.cookieJar.get("unrelated"),"fictional-preference");assert.deepEqual(h.state.audit,["LOGIN","LOGOUT"]);
});
test("unexpected provider profile error is sanitized without identity mutations or leaks",async()=>{
  const h=createOfflineHarness();await h.login();h.state.scenario.providerFailure=true;const response=await preview(h);
  assert.ok([401,503].includes(response.status));assert.doesNotMatch(await response.text(),/SYNTHETIC_PRIVATE|token|password/);
  assert.ok(h.state.calls.every(call=>!call.includes("reauthenticate")));assert.deepEqual(h.state.audit,["LOGIN"]);assert.equal(offlineBoundaryViolationCount(),0);
});
