import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";
import { createOfflineHarness, offlineBoundaryViolationCount } from "./support/offline-harness";

const href="/administration/settings",requireForTest=createRequire(import.meta.url);
/** Actual production page with only presentation/metadata imports replaced.
 * Existing request-scoped guards and official Supabase SSR SDK are exercised
 * through the offline harness; provider and DB responses remain mocked. */
function actualPage(h:ReturnType<typeof createOfflineHarness>) {
  const filename="src/app/(workspace)/administration/settings/page.tsx",loaded={exports:{}};
  const output=ts.transpileModule(readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  vm.runInThisContext("(function(require,module,exports){"+output+"\n})",{filename})((name:string)=>{
    if(name==="@/lib/auth/server")return h.guards;
    if(name==="@/components/layout/module-placeholder")return {getModuleMetadata:()=>({title:"Settings fixture"})};
    if(name==="@/features/settings/settings-workspace")return {SettingsWorkspace:"synthetic-settings-ui"};
    if(name==="react/jsx-runtime")return requireForTest(name);throw new Error("SETTINGS_TEST_IMPORT_REFUSED");
  },loaded,loaded.exports);
  return h.runRequest("render",href,()=>(loaded.exports as {default:()=>Promise<{type:string}>}).default());
}
for(const role of ["SUPER_ADMIN","ADMIN","STAFF","ENCODER","VIEWER"] as const)test(`Settings retains actual canonical ${role} access boundaries`,async()=>{
  const h=createOfflineHarness({role});await h.login();const result=await actualPage(h);
  if(role==="SUPER_ADMIN"){assert.equal(result.redirected,null);assert.equal(result.result?.type,"synthetic-settings-ui");}
  else{assert.equal(result.redirected,"/access-denied");assert.equal(result.result,undefined);}
  assert.deepEqual(h.state.audit,["LOGIN"]);assert.equal(offlineBoundaryViolationCount(),0);
});
test("reserved-role name does not bypass a revoked settings.view grant",async()=>{
  const h=createOfflineHarness({grants:["dashboard.view","settings.manage"]});await h.login();assert.equal((await actualPage(h)).redirected,"/access-denied");
});
test("actual settings.view permits the presentation without granting settings.manage or program access",async()=>{
  const h=createOfflineHarness({role:"ADMIN",grants:["settings.view"]});await h.login();assert.equal((await actualPage(h)).redirected,null);
  assert.equal((await h.page("/programs/tupad")).redirected,"/access-denied");assert.equal((await h.page("/administration/users")).redirected,"/access-denied");
});
test("anonymous Settings request redirects safely without UI or identity payload",async()=>{
  const h=createOfflineHarness();const result=await actualPage(h);assert.equal(result.redirected,"/login?next=%2Fadministration%2Fsettings");assert.equal(result.result,undefined);
});
test("newly disabled profile is rechecked on subsequent Settings request",async()=>{
  const h=createOfflineHarness();await h.login();h.state.scenario.disabled=true;
  const result=await actualPage(h);assert.equal(result.redirected,"/login?next=%2Fadministration%2Fsettings&reason=access");assert.equal(result.result,undefined);
});
test("expired Settings session refreshes only through mocked official SDK and keeps actual guard",async()=>{
  const h=createOfflineHarness();h.seedExpiredSession();assert.equal((await h.proxy(href)).status,200);assert.equal((await actualPage(h)).redirected,null);assert.ok(h.state.calls.includes("/auth/v1/token:refresh_token"));
});
test("invalid Settings session and rejected refresh cannot create redirect loops",async()=>{
  const h=createOfflineHarness({refreshFailure:true});h.seedExpiredSession();assert.equal((await h.proxy(href)).status,307);assert.equal((await h.proxy("/login")).headers.get("location"),null);assert.equal((await actualPage(h)).result,undefined);
});
test("Settings preserves logout cleanup and never produces preference audit writes",async()=>{
  const h=createOfflineHarness();await h.login();await actualPage(h);await h.logout();assert.equal(h.cookieJar.size,0);assert.equal((await actualPage(h)).result,undefined);assert.deepEqual(h.state.audit,["LOGIN","LOGOUT"]);assert.equal(offlineBoundaryViolationCount(),0);
});
