import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";
import { NextRequest } from "next/server";
import { SYSTEM_ROLES } from "../../src/db/catalog";
import { PROFILE_EDIT, inspectPhoto, PHOTO_LIMITS } from "../../src/features/profile/model";
import { ownProfileSummary, previewProfileEdit } from "../../src/features/profile/service.server";
import { handleProfilePreview } from "../../src/features/profile/transport.server";
import { dashboardContext } from "../dashboard/fixtures";
import { profileFixtureContext } from "../profile/fixtures";
import { AccessError } from "../../src/lib/auth/policy";

const origin = "http://127.0.0.1:4318";
const request = (data: unknown, headers: Record<string,string> = {}, query = "") => new Request(origin + "/profile/preview" + query, { method: "POST", headers: { Origin: origin, Host: "127.0.0.1:4318", "Content-Type": "application/json", ...headers }, body: JSON.stringify(data) });
const input = { fullName: "Fictional Revised Operator" };
for (const { key } of SYSTEM_ROLES) test(`self profile is available to ACTIVE ${key}, not dependent on administrative grants`, () => {
  const context = { ...dashboardContext(key,["SPES"]), permissions: [] };
  const summary = ownProfileSummary(context);
  assert.deepEqual(Object.keys(summary).sort(), ["fullName","username","roleName","accountStatus","allPrograms","programs"].sort());
  assert.equal(summary.fullName,context.profile.fullName); assert.deepEqual(summary.programs,["SPES"]);
  assert.equal(summary.allPrograms,key === "SUPER_ADMIN");
  assert.equal(previewProfileEdit(context,input)?.fullName,input.fullName);
  assert.doesNotMatch(JSON.stringify(summary), /00000000-|roleId|password|token/);
});
test("synthetic preview does not mutate the current identity, assignments or account", () => {
  const context = dashboardContext(), before = JSON.stringify(context);
  assert.deepEqual(previewProfileEdit(context,input), { source: "synthetic", ...input });
  assert.equal(JSON.stringify(context),before);
});
for (const value of ["", "   ", "a".repeat(201), "A\nB", "A\u0000B", "A\u202eB"]) test(`name validation rejects invalid synthetic value ${JSON.stringify(value.slice(0,10))}`, () => assert.equal(PROFILE_EDIT.safeParse({ fullName:value }).success,false));
test("Unicode names, punctuation and harmless markup are data, not an official naming policy", () => {
  for (const value of ["  José D’Angelo-Santos  ","王 小明", "<script>alert(1)</script>"]) assert.equal(PROFILE_EDIT.parse({ fullName:value }).fullName,value.trim());
});
for (const field of ["id","userId","actorId","roleId","role","permissions","programs","accountStatus","positionId","email","password","avatarUrl","photo","updatedAt","username"]) test(`strict writable allowlist rejects ${field}`, () => assert.equal(previewProfileEdit(dashboardContext(),{ ...input,[field]:"forged" }),null));
for (const scope of ["disabled","anonymous","mismatched"]) test(`self projection and preview deny ${scope}`, () => {
  assert.throws(() => ownProfileSummary(profileFixtureContext(scope)),AccessError);
  assert.throws(() => previewProfileEdit(profileFixtureContext(scope),input),AccessError);
});
function png(width=64,height=64) {
  const bytes = new Uint8Array(33);bytes.set([137,80,78,71,13,10,26,10]);const view=new DataView(bytes.buffer);view.setUint32(8,13);bytes.set([73,72,68,82],12);view.setUint32(16,width);view.setUint32(20,height);return bytes;
}
test("photo header validation bounds PNG dimensions and assigns safe fixed filename", () => {
  assert.deepEqual(inspectPhoto(png(),"image/png"),{width:64,height:64,filename:"profile-preview.png"});
  assert.equal(inspectPhoto(png(2048,2048),"image/png").width,2048);
  for(const [w,h] of [[0,64],[63,64],[64,2049],[0xffffffff,64]])assert.throws(()=>inspectPhoto(png(w,h),"image/png"));
});
test("JPEG frame bounds use bytes, never the user-supplied filename", () => {
  const bytes=new Uint8Array([255,216,255,192,0,8,8,0,64,0,64,0,255,217]);
  assert.deepEqual(inspectPhoto(bytes,"image/jpeg"),{width:64,height:64,filename:"profile-preview.jpg"});
  assert.throws(()=>inspectPhoto(bytes.subarray(0,8),"image/jpeg"));
});
test("unsupported MIME, SVG, mismatched signatures, truncated and oversized photos fail closed", () => {
  for(const mime of ["image/svg+xml","image/gif","image/webp","text/html",""])assert.throws(()=>inspectPhoto(png(),mime));
  for(const bytes of [new Uint8Array(),png().subarray(0,20),new TextEncoder().encode("<svg onload='alert(1)'/>"),new Uint8Array(PHOTO_LIMITS.bytes+1)])assert.throws(()=>inspectPhoto(bytes,"image/png"));
  assert.throws(()=>inspectPhoto(png(),"image/jpeg"));
});
test("preview POST re-verifies current self, is stateless and sends private headers", async () => {
  let calls=0;const response=await handleProfilePreview(new NextRequest(request(input)),async()=>{calls++;return profileFixtureContext(null);});
  assert.equal(calls,1);assert.equal(response.status,200);assert.deepEqual(await response.json(),{source:"synthetic",...input});
  assert.equal(response.headers.get("cache-control"),"private, no-store");assert.equal(response.headers.get("vary"),"Cookie, Origin");assert.equal(response.headers.has("set-cookie"),false);
});
test("cross-origin and forwarded-host substitutions fail before identity lookup", async () => {
  let calls=0;
  for(const headers of [{Origin:"https://evil.invalid"},{Origin:""},{Host:""},{Host:"evil.invalid","X-Forwarded-Host":"127.0.0.1:4318"},{Origin:origin+"/"},{"Sec-Fetch-Site":"cross-site"}] as Record<string,string>[]){
    assert.equal((await handleProfilePreview(request(input,headers),async()=>{calls++;return dashboardContext();})).status,403);
  }assert.equal(calls,0);
});
test("unauthorized, disabled, mismatched and unexpected failures have fixed non-disclosing responses", async () => {
  for(const [scope,status] of [["anonymous",401],["disabled",403],["mismatched",403],["unavailable",503]] as const){
    const response=await handleProfilePreview(request(input),async()=>profileFixtureContext(scope));assert.equal(response.status,status);
    assert.doesNotMatch(await response.text(),/PRIVATE|Operator|fullName|00000000-|password|cookie|token/);
  }
});
test("forged targets, malformed payloads, content types and body limits are rejected", async () => {
  for(const req of [request(input,{},"?userId=forged"),request({...input,userId:"forged"}),request({fullName:"x".repeat(3000)}),request(input,{"Content-Type":"text/plain"}),new Request(request(input),{body:"{"})])assert.equal((await handleProfilePreview(req,async()=>dashboardContext())).status,400);
});
test("actual preview route delegates to existing ACTIVE-profile verifier", async () => {
  const filename="src/app/(workspace)/profile/preview/route.ts",loaded={exports:{}},requireForTest=createRequire(import.meta.url);let calls=0;
  const output=ts.transpileModule(readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  vm.runInThisContext("(function(require,module,exports){"+output+"\n})",{filename})((name:string)=>{
    if(name==="@/lib/auth/server")return{requireActiveProfile:async()=>{calls++;return dashboardContext();}};
    if(name==="@/features/profile/transport.server")return requireForTest("../../src/features/profile/transport.server.ts");throw new Error("PROFILE_IMPORT_REFUSED");
  },loaded,loaded.exports);
  assert.equal((await(loaded.exports as {POST:(r:Request)=>Promise<Response>}).POST(request(input))).status,200);assert.equal(calls,1);
});
test("profile has a leaf guard, no upload/password update route, live adapter, raw logging or storage", () => {
  const page=readFileSync("src/app/(workspace)/profile/page.tsx","utf8");assert.ok(page.indexOf("await requirePageAccess()")<page.indexOf("return <ProfileWorkspace"));
  assert.deepEqual(readdirSync("src/app/(workspace)/profile").sort(),["error.tsx","loading.tsx","page.tsx","preview"]);
  for(const file of readdirSync("src/features/profile"))assert.doesNotMatch(readFileSync("src/features/profile/"+file,"utf8"),/console\.|process\.env|localStorage|sessionStorage|getDatabase\(|updateUser\(|signInWithPassword\(|\.upload\(|from ["']postgres/);
  const menu=readFileSync("src/components/layout/user-menu.tsx","utf8");assert.match(menu,/Link href="\/profile"/);
});
