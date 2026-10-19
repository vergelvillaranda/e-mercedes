import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { createOfflineHarness, offlineBoundaryViolationCount, syntheticPassword, type Scenario } from "./support/offline-harness";

afterEach(()=>assert.equal(offlineBoundaryViolationCount(),0,"Unexpected external/DB/socket access must fail the suite even when application catches it."));

test("SPES actual server guard accepts an ACTIVE assigned STAFF session", async () => {
  const h = createOfflineHarness({ role: "STAFF", programs: ["SPES"] });
  assert.equal((await h.login()).redirected, "/dashboard");
  const access = await h.page("/programs/spes");
  assert.equal(access.redirected, null);
  assert.equal(access.result?.role.key, "STAFF");
  assert.deepEqual(access.result?.programs, ["SPES"]);
});
test("SPES actual server guard rejects a TUPAD-only assignment and the inverse", async () => {
  for (const [assigned, denied] of [["TUPAD", "/programs/spes"], ["SPES", "/programs/tupad"]] as const) {
    const h = createOfflineHarness({ role: "STAFF", programs: [assigned] });
    await h.login();
    const access = await h.page(denied);
    assert.equal(access.redirected, "/access-denied");
    assert.equal(access.result, undefined);
  }
});
test("SPES actual server guard never restores a revoked SUPER_ADMIN view grant", async () => {
  const h = createOfflineHarness({ role: "SUPER_ADMIN", grants: ["dashboard.view", "tupad.view"] });
  await h.login();
  const access = await h.page("/programs/spes");
  assert.equal(access.redirected, "/access-denied");
  assert.equal(access.result, undefined);
});

test("R03 official SDK login writes cookies; next Proxy/server request admits ACTIVE SUPER_ADMIN", async () => {
  const h = createOfflineHarness();
  const login = await h.login();
  assert.equal(login.redirected,"/dashboard");
  assert.ok(h.cookieJar.size > 0);
  assert.ok(login.cookies.filter(x=>x.name.startsWith("e-peso-auth")).every(x=>x.path==="/" && x.sameSite==="lax"));
  const proxy = await h.proxy("/dashboard");
  assert.equal(proxy.status,200);assert.equal(proxy.headers.get("location"),null);
  const dashboard = await h.page("/dashboard");
  assert.equal(dashboard.redirected,null);assert.equal(dashboard.result?.role.key,"SUPER_ADMIN");
  assert.deepEqual(h.state.audit,["LOGIN"]);
  assert.ok(h.state.calls.includes("/auth/v1/token:password"));
  assert.ok(h.state.calls.filter(x=>x==="/auth/v1/user").length>=2);
});
test("R03 actual async cookies rejects writes during rendering", async () => {
  const h=createOfflineHarness();
  await assert.rejects(h.writeCookieDuringRender(),/Cookies can only be modified/);
  assert.equal(h.cookieJar.size,0);
});
test("R03 official SSR chunked session survives fresh request", async () => {
  const h=createOfflineHarness({largeSession:true});await h.login();
  assert.ok([...h.cookieJar.keys()].filter(x=>x.startsWith("e-peso-auth.")).length>1);
  assert.equal((await h.proxy("/dashboard")).status,200);
  assert.equal((await h.page("/dashboard")).redirected,null);
});
test("R03 anonymous dashboard → login; anonymous login Proxy does not redirect-loop", async () => {
  const h=createOfflineHarness();
  const denied=await h.proxy("/dashboard");
  assert.equal(denied.status,307);
  assert.equal(new URL(denied.headers.get("location")!).pathname,"/login");
  assert.equal(new URL(denied.headers.get("location")!).searchParams.get("next"),"/dashboard");
  assert.equal((await h.proxy("/login")).headers.get("location"),null);
  assert.equal((await h.page("/dashboard")).redirected,"/login?next=%2Fdashboard");
  assert.equal(h.state.contextReads,0);
});
test("R03 invalid credentials are generic and leave no session", async () => {
  const h=createOfflineHarness({invalidCredentials:true});const result=await h.login();
  assert.equal(result.result?.error,"Invalid sign-in credentials.");
  assert.equal(result.redirected,null);assert.equal(h.cookieJar.size,0);
  assert.equal(h.state.contextReads,0);assert.deepEqual(h.state.audit,[]);
  assert.equal(JSON.stringify(result.result).includes(h.privateMarker),false);
});
test("R03 invalid form never reaches provider or context", async () => {
  const h=createOfflineHarness();const result=await h.login("/dashboard","not-an-email","");
  assert.equal(result.result?.error,"Check the sign-in fields.");
  assert.equal(h.state.calls.length,0);assert.equal(h.state.contextReads,0);
});
for(const [name,scenario]of [
  ["disabled profile",{disabled:true}], ["missing profile",{missingProfile:true}],
  ["anonymous provider identity",{anonymous:true}], ["identity verification failure",{verificationFailure:true}],
  ["context repository failure",{databaseFailure:true}], ["mandatory login audit failure",{auditFailure:true}],
] as const){
  test(`R03 ${name} denies login and cleans session`,async()=>{
    const h=createOfflineHarness(scenario);const result=await h.login();
    assert.equal(result.result?.error,"Application access is unavailable for this account. Contact your administrator.");
    assert.equal(result.redirected,null);assert.equal(h.cookieJar.size,0);
    assert.equal(JSON.stringify(result.result).includes(h.privateMarker),false);
    assert.deepEqual(h.state.audit,[]);
  });
}
test("R03 provider transport failure is sanitized and fail-closed",async()=>{
  const h=createOfflineHarness({providerFailure:true});const result=await h.login();
  assert.equal(result.redirected,null);assert.equal(h.cookieJar.size,0);
  assert.equal(JSON.stringify(result.result).includes(h.privateMarker),false);
});
test("R03 malformed stored session does not authorize",async()=>{
  const h=createOfflineHarness();h.cookieJar.set("e-peso-auth","not-a-session");
  assert.equal((await h.proxy("/dashboard")).status,307);
  assert.ok((await h.page("/dashboard")).redirected?.startsWith("/login?"));
});
test("R03 forged session/identity cannot replace provider verification",async()=>{
  const h=createOfflineHarness();await h.login();h.state.tokens.clear();
  assert.equal((await h.proxy("/dashboard")).status,307);
  assert.ok((await h.page("/dashboard")).redirected?.startsWith("/login?"));
});
test("R03 expired session refreshes via mocked official SDK then recognizes identity",async()=>{
  const h=createOfflineHarness();h.seedExpiredSession();
  assert.equal((await h.proxy("/dashboard")).status,200);
  assert.ok(h.state.calls.includes("/auth/v1/token:refresh_token"));
  assert.equal((await h.page("/dashboard")).redirected,null);
});
test("R03 expired session/rejected refresh denies without loop",async()=>{
  const h=createOfflineHarness({refreshFailure:true});h.seedExpiredSession();
  assert.equal((await h.proxy("/dashboard")).status,307);
  assert.equal((await h.proxy("/login")).headers.get("location"),null);
  assert.ok((await h.page("/dashboard")).redirected?.startsWith("/login?"));
});
test("R03 logout clears every auth chunk/verifier but preserves unrelated cookie",async()=>{
  const h=createOfflineHarness({largeSession:true});await h.login();
  h.cookieJar.set("unrelated","synthetic-theme");h.cookieJar.set("e-peso-auth-code-verifier","synthetic-verifier");
  assert.equal((await h.logout()).redirected,"/login");
  assert.equal([...h.cookieJar.keys()].some(x=>x.startsWith("e-peso-auth")),false);
  assert.equal(h.cookieJar.get("unrelated"),"synthetic-theme");
  assert.deepEqual(h.state.audit,["LOGIN","LOGOUT"]);
  assert.equal((await h.proxy("/dashboard")).status,307);
});
for(const scenario of [{auditFailure:true},{logoutFailure:true}] satisfies Scenario[]){
  test(`R03 logout cleanup survives ${scenario.auditFailure?"audit":"provider revocation"} failure`,async()=>{
    const h=createOfflineHarness();await h.login();Object.assign(h.state.scenario,scenario);
    assert.equal((await h.logout()).redirected,"/login");assert.equal(h.cookieJar.size,0);
    assert.ok(h.state.warnings.every(x=>/^AUTH_[A-Z_]+$/.test(x)));
  });
}
test("R03 disabled account on a subsequent request is rechecked",async()=>{
  const h=createOfflineHarness();await h.login();h.state.scenario.disabled=true;
  assert.equal((await h.proxy("/dashboard")).status,200);
  assert.equal((await h.page("/dashboard")).redirected,"/login?next=%2Fdashboard&reason=access");
});
for(const role of ["SUPER_ADMIN","ADMIN","STAFF","ENCODER","VIEWER"] as const){
  test(`R03 ${role} cannot regain revoked dashboard or reserved grant`,async()=>{
    const h=createOfflineHarness({role,grants:["calendar.view"]});await h.login();
    assert.equal((await h.page("/dashboard")).redirected,"/access-denied");
    assert.equal((await h.page("/administration/users")).redirected,"/access-denied");
  });
}
test("R03 ADMIN still needs program assignment",async()=>{
  const h=createOfflineHarness({role:"ADMIN"});await h.login();
  assert.equal((await h.page("/programs/tupad")).redirected,"/access-denied");
});
test("R03 assigned STAFF can view TUPAD, not unassigned SPES",async()=>{
  const h=createOfflineHarness({role:"STAFF",programs:["TUPAD"]});await h.login();
  assert.equal((await h.page("/programs/tupad")).redirected,null);
  assert.equal((await h.page("/programs/spes")).redirected,"/access-denied");
});
test("R03 assigned VIEWER may read, not update or export",async()=>{
  const h=createOfflineHarness({role:"VIEWER",programs:["TUPAD"]});await h.login();
  assert.equal((await h.page("/programs/tupad")).redirected,null);
  await assert.rejects(h.runRequest("render","/programs/tupad",()=>h.guards.requireProgramAccess("TUPAD","tupad.update")),{message:"Application access denied."});
  await assert.rejects(h.runRequest("render","/programs/tupad",()=>h.guards.requireProgramAccess("TUPAD","tupad.export")),{message:"Application access denied."});
});
test("R03 SUPER_ADMIN assignment bypass never bypasses removed program grant",async()=>{
  const h=createOfflineHarness({grants:["dashboard.view"]});await h.login();
  assert.equal((await h.page("/programs/tupad")).redirected,"/access-denied");
});
test("R03 server requireRole denies wrong role independently",async()=>{
  const h=createOfflineHarness({role:"STAFF"});await h.login();
  await assert.rejects(h.runRequest("render","/dashboard",()=>h.guards.requireRole("SUPER_ADMIN")),{message:"Application access denied."});
});
test("R03 safe redirects reject external/traversal/login-loop targets through real login action",async()=>{
  for(const next of ["https://example.invalid","//example.invalid","/login","/dashboard?next=https://example.invalid","/dashboard/../login","/%2f%2fexample.invalid"]){
    const h=createOfflineHarness();assert.equal((await h.login(next)).redirected,"/dashboard");
    assert.equal((await h.proxy("/dashboard")).status,200);
    assert.equal((await h.page("/dashboard")).redirected,null);
  }
});
test("R03 exact allowed internal target survives login",async()=>{
  const h=createOfflineHarness();assert.equal((await h.login("/reports")).redirected,"/reports");
});
test("R03 request-scoped auth does not leak previous user's cookies/context",async()=>{
  const first=createOfflineHarness();await first.login();assert.equal((await first.page("/dashboard")).redirected,null);
  const second=createOfflineHarness();assert.equal((await second.proxy("/dashboard")).status,307);
  assert.equal((await second.page("/dashboard")).result,undefined);assert.equal(second.state.contextReads,0);
});
test("R03 concurrent independent cookie contexts do not share sessions",async()=>{
  const active=createOfflineHarness();const denied=createOfflineHarness({invalidCredentials:true});
  const [a,b]=await Promise.all([active.login(),denied.login()]);
  assert.equal(a.redirected,"/dashboard");assert.equal(b.redirected,null);
  assert.ok(active.cookieJar.size>0);assert.equal(denied.cookieJar.size,0);
});
test("R03 denied responses/DTOs do not expose provider metadata/password/session",async()=>{
  const h=createOfflineHarness({role:"VIEWER"});await h.login();
  const denied=await h.page("/administration/users");assert.equal(denied.result,undefined);
  const response=await h.proxy("/dashboard");const text=await response.text();
  assert.equal(text.includes(h.privateMarker),false);assert.equal(text.includes(syntheticPassword),false);
  const context=(await h.page("/dashboard")).result!;
  assert.equal(JSON.stringify(context).includes(h.privateMarker),false);
  assert.equal(Object.keys(context).some(x=>/token|password|secret/.test(x)),false);
});
test("R03 every Proxy response is private/no-store",async()=>{
  for(const h of [createOfflineHarness(),createOfflineHarness({invalidCredentials:true})]){
    const response=await h.proxy("/dashboard");assert.match(response.headers.get("cache-control")!,/private, no-store/);
  }
});
