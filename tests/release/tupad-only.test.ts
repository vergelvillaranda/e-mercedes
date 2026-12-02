import { createOfflineHarness, offlineBoundaryViolationCount } from "../auth/support/offline-harness";
import assert from "node:assert/strict";
import test, { before, after } from "node:test";
import { NextRequest } from "next/server";
import { dashboardContext } from "../dashboard/fixtures";
import { isReleaseRouteEnabled } from "../../src/config/release";
import { resolveContext, canPerformProgramOperation, hasPermission } from "../../src/lib/auth/policy";


import { getSearchModules, searchSyntheticRecords } from "../../src/features/search/service.server";
import { getReportScope, generateSyntheticReport } from "../../src/features/reports/service.server";

import { summaryCsv } from "../../src/features/reports/csv";

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

// Exercise the unchanged server boundaries without constructing Next render
// contexts or opening any hosted connection. Unexpected database reads fail.
function loadServer<T>(filename:string,mocks:Record<string,unknown>):T {
  const requireFile=createRequire(path.resolve(filename)),loaded={exports:{}};
  const output=ts.transpileModule(readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  vm.runInThisContext("(function(require,module,exports){"+output+"\n})",{filename})((name:string)=>name in mocks?mocks[name]:requireFile(name),loaded,loaded.exports);
  return loaded.exports as T;
}
const noDatabase=()=>{throw new Error("UNEXPECTED_DATABASE_READ");};
const {proxy}=loadServer<typeof import("../../src/proxy")>("src/proxy.ts",{"@/lib/supabase/proxy":{updateSession:noDatabase}});
const {getProductionDashboardSnapshot}=loadServer<typeof import("../../src/features/dashboard/live-data.server")>("src/features/dashboard/live-data.server.ts",{"@/features/tupad/management/live-records.server":{loadTupadCounts:noDatabase}});
const {searchProductionRecords,generateProductionReport}=loadServer<typeof import("../../src/features/tupad/management/live-providers.server")>("src/features/tupad/management/live-providers.server.ts",{"./live-records.server":{withTupadRead:noDatabase,loadTupadCounts:noDatabase}});

const previous=process.env.NODE_ENV;
before(()=>{Object.assign(process.env,{NODE_ENV:"production"});});
after(()=>{if(previous===undefined)Reflect.deleteProperty(process.env,"NODE_ENV");else Object.assign(process.env,{NODE_ENV:previous});});
const counts=async()=>[
  {category:"Beneficiaries",decision:null,workflow:null,year:2024,count:4439},
  {category:"Applicants",decision:null,workflow:null,year:2024,count:44},
];

test("production permits only release routes; hidden GET and action POST paths fail before authentication",async()=>{
  for(const route of ["/login","/dashboard","/search/query","/reports/export","/programs/tupad/applicants/","/programs/tupad/applicants/export","/programs/tupad/beneficiaries/export"])assert.equal(isReleaseRouteEnabled(route),true);
  for(const route of ["/programs/livelihood","/programs/tesda","/cdsp","/arta"])assert.equal(isReleaseRouteEnabled(route),true);
  for(const route of ["/job-seekers","/job-referrals"])assert.equal(isReleaseRouteEnabled(route),false);
  for(const route of ["/calendar","/profile","/profile/preview","/design-system","/dashboard/lmi","/programs/spes","/programs/ofw","/gip","/administration/users","/administration/users/review","/administration/settings","/administration/audit-logs","/programs/tupad/unapproved"]){
    assert.equal(isReleaseRouteEnabled(route),false);
    for(const method of ["GET","POST"]){const response=await proxy(new NextRequest("https://release.example.invalid"+route,{method}));assert.equal(response.status,404);assert.match(response.headers.get("Cache-Control")??"",/private, no-store/);assert.match(await response.text(),/unavailable/);}
  }
});

test("release availability intersects real grants and does not grant TUPAD access to unassigned viewers",()=>{
  const original=dashboardContext("SUPER_ADMIN",["TUPAD","SPES"]);const date=new Date();
  const role={...original.role,isSystem:true,description:"Test fixture",createdAt:date,updatedAt:date};
  const profile={...original.profile,positionId:null,lastLoginAt:null,createdAt:date,updatedAt:date};
  const active=resolveContext(profile.id,profile,role,original.permissions,original.programs);
  assert.ok(active.permissions.every(p=>p.startsWith("tupad.")||["livelihood.","tesda.","job_seekers.","job_referrals.","cdsp.","arta."].some(prefix=>p.startsWith(prefix))||["dashboard.view","search.use","reports.view","reports.generate","reports.export"].includes(p)));
  assert.deepEqual(active.programs,["TUPAD"]);assert.equal(hasPermission(active,"users.create"),false);assert.equal(hasPermission(active,"spes.view"),false);
  const viewerRole={...role,key:"VIEWER",name:"Viewer"};
  const viewer=resolveContext(profile.id,profile,viewerRole,["dashboard.view","search.use","tupad.view"],[]);
  assert.equal(canPerformProgramOperation(viewer,"TUPAD","tupad.view"),false);assert.equal(hasPermission(viewer,"tupad.create"),false);assert.equal(hasPermission(viewer,"tupad.update"),false);
});

test("crafted demonstration dashboard requests expose only live TUPAD totals",async()=>{
  const dashboard=await getProductionDashboardSnapshot(dashboardContext(),"demonstration",undefined,"invalid-period",counts);
  assert.equal(dashboard.mode,"overview");assert.deepEqual(dashboard.core.map(s=>s.data.state==="available"?s.data.value:null),[4439,44]);
  assert.deepEqual(dashboard.special,[]);assert.deepEqual(dashboard.analytics.programs,[]);assert.deepEqual(dashboard.analytics.periods,[]);
  for(const section of [dashboard.calendar,dashboard.activity,dashboard.trends,dashboard.categories])assert.equal(section.state,"unavailable");
  assert.equal(dashboard.lmi.allowed,false);assert.doesNotMatch(JSON.stringify(dashboard),/"source":"synthetic"|Fictional|demo-event/);
  const noScope={...dashboardContext(),permissions:[]};await assert.rejects(()=>getProductionDashboardSnapshot(noScope,"overview",undefined,"all",counts));
});

test("search accepts only live TUPAD providers and rejects other modules even for administrators",async()=>{
  const context=dashboardContext();assert.deepEqual(getSearchModules(context).map(m=>m.program),["TUPAD"]);
  await assert.rejects(()=>searchProductionRecords(context,{query:"sample",module:"SPES"}));
  await assert.rejects(()=>searchSyntheticRecords(context,{query:"sample"}));
  const idle=await searchProductionRecords(context,{query:"",module:"all"});assert.equal(idle.source,"verified");assert.equal(idle.total,0);
  let calls=0;const page=await searchSyntheticRecords(context,{query:"sample",module:"all"},[{module:getSearchModules(context)[0],search:async()=>{calls++;return {total:0,hits:[]};}}],"verified");
  assert.equal(calls,1);assert.equal(page.source,"verified");
});

test("reports and CSV retain verified counts; non-TUPAD and demonstration providers are disabled",async()=>{
  const context=dashboardContext();const scope=getReportScope(context);assert.deepEqual(scope.programs.map(p=>p.program),["TUPAD"]);assert.equal(scope.lmi,false);
  const input={type:"program-summary",program:"TUPAD",period:"all",status:"all"};const report=await generateProductionReport(context,input,true,counts);
  assert.equal(report.total,4483);assert.equal(report.source,"verified");assert.match(summaryCsv(report),/LIVE TUPAD RECORDS/);assert.doesNotMatch(summaryCsv(report),/SYNTHETIC/);
  assert.throws(()=>generateSyntheticReport(context,input));
  for(const program of ["SPES","ARTA",""])await assert.rejects(()=>generateProductionReport(context,{...input,program},false,counts));
  await assert.rejects(()=>generateProductionReport(context,{...input,type:"custom"},false,counts));
  const unavailable=await generateProductionReport(context,{...input,period:"2026-01"},false,counts);assert.equal(unavailable.state,"unavailable");assert.equal(unavailable.total,null);
});


test("production login, audit and verified server guards retain RBAC while disabling unfinished features",async()=>{
  const admin=createOfflineHarness();assert.equal((await admin.login()).redirected,"/dashboard");
  assert.equal((await admin.page("/programs/tupad")).redirected,null);
  for(const route of ["/programs/spes","/calendar","/administration/users","/administration/settings"])assert.equal((await admin.page(route)).redirected,"/access-denied");
  assert.deepEqual(admin.state.audit,["LOGIN"]);
  const viewer=createOfflineHarness({role:"VIEWER",programs:[]});assert.equal((await viewer.login()).redirected,"/dashboard");
  assert.equal((await viewer.page("/programs/tupad")).redirected,"/access-denied");
  const anonymous=createOfflineHarness();assert.match((await anonymous.page("/programs/tupad")).redirected??"",/^\/login\?/);
  assert.equal((await anonymous.proxy("/dashboard")).status,307);
  assert.equal(offlineBoundaryViolationCount(),0);
});
