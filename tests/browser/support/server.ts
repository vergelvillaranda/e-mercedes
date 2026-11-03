import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import type { TupadDemoRecord } from "../../../src/features/tupad/demo-records";
import { getTupadDemoCapabilities } from "../../../src/features/tupad/demo-capabilities";
import type { SpesDemoRecord } from "../../../src/features/spes/demo-records";
import { getSpesDemoCapabilities } from "../../../src/features/spes/demo-capabilities";
import type { LivelihoodDemoRecord } from "../../../src/features/livelihood/demo-records";
import type { GipDemoRecord } from "../../../src/features/gip/demo-records";
import type { ArtaDemoRecord } from "../../../src/features/arta/demo-records";
import type { CdspDemoRecord } from "../../../src/features/cdsp/demo-records";
import { getLivelihoodDemoCapabilities } from "../../../src/features/livelihood/demo-capabilities";
import { getGipDemoCapabilities } from "../../../src/features/gip/demo-capabilities";
import { getArtaDemoCapabilities } from "../../../src/features/arta/demo-capabilities";
import { getCdspDemoCapabilities } from "../../../src/features/cdsp/demo-capabilities";
import type { OfwDemoRecord } from "../../../src/features/ofw/demo-records";
import { getOfwDemoCapabilities } from "../../../src/features/ofw/demo-capabilities";
import type { TesdaDemoRecord } from "../../../src/features/tesda/demo-records";
import type { JobSeekerDemoRecord } from "../../../src/features/job-seekers/demo-records";
import type { JobReferralDemoRecord } from "../../../src/features/job-referrals/demo-records";
import { getTesdaDemoCapabilities } from "../../../src/features/tesda/demo-capabilities";
import { getJobSeekerDemoCapabilities } from "../../../src/features/job-seekers/demo-capabilities";
import { getJobReferralDemoCapabilities } from "../../../src/features/job-referrals/demo-capabilities";
import type { AuthorizationContext } from "../../../src/lib/auth/types";
import { dashboardServerSource } from "../../dashboard/source";
import { calendarServerSource } from "../../calendar/source";
import { searchServerSource } from "../../search/source";
import { reportsServerSource } from "../../reports/source";
import { profileServerSource } from "../../profile/source";
import { usersServerSource } from "../../users/source";
import type { DashboardSnapshot } from "../../../src/features/dashboard/model";
import { AccessError } from "../../../src/lib/auth/policy";
import { buildBrowserFixture } from "./build";
import { createOfflineHarness, offlineBoundaryViolationCount, type Scenario } from "../../auth/support/offline-harness";

const localOrigin="http://127.0.0.1:4318";
const requireForFixture=createRequire(import.meta.url);
const { ResponseCookies }=requireForFixture("next/dist/server/web/spec-extension/cookies");
// Load the actual synthetic-only server fixture without making React's client
// fixture use react-server conditions. Stub the import marker, not data/Auth/DB.
function loadProgramFixtures<T>(program: "tupad" | "spes" | "livelihood" | "ofw" | "tesda" | "job-seekers" | "job-referrals" | "cdsp" | "gip" | "arta", exportName: string): readonly T[] {
  const filename=path.resolve(`src/features/${program}/demo-data.server.ts`);
  const output=ts.transpileModule(readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const loaded={exports:{} as Record<string, readonly T[]>};
  const localRequire=(name:string)=>{
    if(name==="server-only")return {};
    if(name==="./demo-records")return requireForFixture(path.resolve(`src/features/${program}/demo-records.ts`));
    throw new Error("SYNTHETIC_DETAIL_IMPORT_REFUSED");
  };
  vm.runInThisContext("(function(require,module,exports){"+output+"\n})",{filename})(localRequire,loaded,loaded.exports);
  if(!loaded.exports[exportName])throw new Error("SYNTHETIC_DETAIL_FIXTURE_MISSING");
  return loaded.exports[exportName];
}
async function main(){
const assets=await buildBrowserFixture();
const dashboard=dashboardServerSource();
const calendar=calendarServerSource();
const search=searchServerSource();
const reports=reportsServerSource();
const profile=profileServerSource();
const users=usersServerSource();
const tupadRecords=loadProgramFixtures<TupadDemoRecord>("tupad", "TUPAD_DEMO_RECORDS");
const spesRecords=loadProgramFixtures<SpesDemoRecord>("spes", "SPES_DEMO_RECORDS");
const livelihoodRecords=loadProgramFixtures<LivelihoodDemoRecord>("livelihood", "LIVELIHOOD_DEMO_RECORDS");
const gipRecords=loadProgramFixtures<GipDemoRecord>("gip", "GIP_DEMO_RECORDS");
const artaRecords=loadProgramFixtures<ArtaDemoRecord>("arta", "ARTA_DEMO_RECORDS");
const cdspRecords=loadProgramFixtures<CdspDemoRecord>("cdsp", "CDSP_DEMO_RECORDS");
const ofwRecords=loadProgramFixtures<OfwDemoRecord>("ofw", "OFW_DEMO_RECORDS");
const tesdaRecords=loadProgramFixtures<TesdaDemoRecord>("tesda", "TESDA_DEMO_RECORDS");
const jobSeekerRecords=loadProgramFixtures<JobSeekerDemoRecord>("job-seekers", "JOB_SEEKERS_DEMO_RECORDS");
const jobReferralRecords=loadProgramFixtures<JobReferralDemoRecord>("job-referrals", "JOB_REFERRALS_DEMO_RECORDS");
const fixtures=new Map<string,ReturnType<typeof createOfflineHarness>>();
function cookies(request:IncomingMessage){return new Map((request.headers.cookie||"").split(";").map(x=>x.trim()).filter(Boolean).map(x=>{const at=x.indexOf("=");return [x.slice(0,at),x.slice(at+1)] as const;}));}
function fixture(request:IncomingMessage,response:ServerResponse){
  const incoming=cookies(request);let id=incoming.get("r03-fixture-id");
  if(!id||!fixtures.has(id)){id=randomBytes(16).toString("hex");fixtures.set(id,createOfflineHarness());response.setHeader("Set-Cookie",`r03-fixture-id=${id}; Path=/; HttpOnly; SameSite=Lax`);}
  const h=fixtures.get(id)!;h.cookieJar.clear();for(const [k,v]of incoming)if(k.startsWith("e-peso-auth"))h.cookieJar.set(k,v);
  return h;
}
function writeCookies(response:ServerResponse,h:ReturnType<typeof createOfflineHarness>,metadata:Array<{name:string;path?:string;sameSite?:string;secure?:boolean;maxAge?:number}>){
  const headers=new Headers();const store=new ResponseCookies(headers);
  for(const c of metadata)store.set(c.name,h.cookieJar.get(c.name)||"",{path:c.path||"/",sameSite:c.sameSite||"lax",secure:c.secure||false,...(c.maxAge!==undefined?{maxAge:c.maxAge}:{})});
  const prior=response.getHeader("Set-Cookie");const previous=typeof prior==="string"?[prior]:Array.isArray(prior)?prior:[];
  response.setHeader("Set-Cookie",[...previous,...headers.getSetCookie()]);
}
function json(response:ServerResponse,value:unknown,status=200){response.writeHead(status,{"Content-Type":"application/json","Cache-Control":"private, no-store"});response.end(JSON.stringify(value));}
async function body(request:IncomingMessage){let text="";for await(const bytes of request){text+=bytes.toString();if(text.length>8192)throw new Error("R03_BODY_LIMIT");}return text?JSON.parse(text):{};}
const server=createServer(async(request,response)=>{
  try{
    if(request.headers.host!=="127.0.0.1:4318"){json(response,{error:"Local fixture only"},403);return;}
    const url=new URL(request.url||"/",localOrigin);
    if(offlineBoundaryViolationCount()){json(response,{error:"Offline boundary violation"},503);return;}
    if(url.pathname==="/__r03/health"){json(response,{r03SyntheticOnly:true,auth:"mocked",database:"memory",nextWireProtocol:false});return;}
    if(url.pathname==="/__r03/script.js"){response.writeHead(200,{"Content-Type":"application/javascript"});response.end(assets.script);return;}
    if(url.pathname.startsWith("/__r03/chunks/")){
      const chunk=assets.chunks.get(url.pathname.slice("/__r03/chunks/".length));
      response.writeHead(chunk?200:404,{"Content-Type":"application/javascript"});response.end(chunk??"");return;
    }
    if(url.pathname==="/__r03/style.css"){response.writeHead(200,{"Content-Type":"text/css"});response.end(assets.css);return;}
    if(url.pathname==="/__r03/font.woff2"&&assets.font){response.writeHead(200,{"Content-Type":"font/woff2"});response.end(assets.font);return;}
    if(url.pathname==="/church1.png"&&request.method==="GET"){response.writeHead(200,{"Content-Type":"image/png"});response.end(readFileSync("public/church1.png"));return;}
    if(url.pathname==="/church1.webp"&&request.method==="GET"){response.writeHead(200,{"Content-Type":"image/webp"});response.end(readFileSync("public/church1.webp"));return;}
    if(request.method==="POST"&&request.headers.origin!==localOrigin){json(response,{error:"Local fixture origin required"},403);return;}
    const h=fixture(request,response);
    if(url.pathname==="/__r03/scenario"&&request.method==="POST"){
      const selected=await body(request);const roles=["SUPER_ADMIN","ADMIN","STAFF","ENCODER","VIEWER"];
      if(selected.role&&!roles.includes(selected.role)){json(response,{error:"Unsupported fixture"},400);return;}
      const safe:Scenario={role:selected.role||"SUPER_ADMIN",disabled:selected.disabled===true,invalidCredentials:selected.invalidCredentials===true};
      safe.programs=[...(selected.assignedTupad===true?["TUPAD" as const]:[]), ...(selected.assignedSpes===true?["SPES" as const]:[])];
      if(selected.assignedLivelihood===true)safe.programs=[...safe.programs,"LIVELIHOOD"];
      if(selected.assignedGip===true)safe.programs=[...safe.programs,"GIP"];
      if(selected.assignedArta===true)safe.programs=[...safe.programs,"ARTA"];
      if(selected.assignedCdsp===true)safe.programs=[...safe.programs,"CDSP"];
      if(selected.assignedOfw===true)safe.programs=[...safe.programs,"OFW"];
      if(selected.assignedTesda===true)safe.programs=[...safe.programs,"TESDA"];
      if(selected.assignedJobSeeker===true)safe.programs=[...safe.programs,"JOB_SEEKERS"];
      if(selected.assignedJobReferral===true)safe.programs=[...safe.programs,"JOB_REFERRALS"];
      if(selected.noDashboard===true)safe.grants=["calendar.view"];
      if(selected.noSearch===true)safe.grants=["dashboard.view"];
      if(selected.noReports===true)safe.grants=["dashboard.view"];
      if(selected.noSettings===true)safe.grants=["dashboard.view"];
      if(selected.settingsViewOnly===true)safe.grants=["dashboard.view","settings.view"];
      if(selected.noUsers===true)safe.grants=["dashboard.view"];
      if(selected.noUserRoleDraft===true)safe.grants=h.catalog.DEFAULT_ROLE_PERMISSIONS[safe.role!].filter(key=>key!=="users.assign_role");
      if(selected.noReportGenerate===true)safe.grants=h.catalog.DEFAULT_ROLE_PERMISSIONS[safe.role!].filter(key=>key!=="reports.generate");
      if(selected.noReportExport===true)safe.grants=h.catalog.DEFAULT_ROLE_PERMISSIONS[safe.role!].filter(key=>key!=="reports.export");
      if(selected.searchOnly===true)safe.grants=["dashboard.view","search.use"];
      if(selected.noCalendar===true)safe.grants=["dashboard.view"];
      if(selected.noCalendarManage===true)safe.grants=["dashboard.view","calendar.view"];
      if(selected.noTupad===true)safe.grants=["dashboard.view"];
      if(selected.noSpes===true)safe.grants=["dashboard.view","tupad.view"];
      if(selected.noLivelihood===true)safe.grants=["dashboard.view","tupad.view","spes.view"];
      if(selected.noGip===true)safe.grants=["dashboard.view","tupad.view","spes.view"];
      if(selected.noArta===true)safe.grants=["dashboard.view","tupad.view","spes.view"];
      if(selected.noCdsp===true)safe.grants=["dashboard.view","tupad.view","spes.view"];
      if(selected.noOfw===true)safe.grants=["dashboard.view","tupad.view","spes.view","livelihood.view"];
      if(selected.noOfw===true)safe.grants=["dashboard.view","tupad.view","spes.view","gip.view"];
      if(selected.noOfw===true)safe.grants=["dashboard.view","tupad.view","spes.view","cdsp.view"];
      if(selected.noTesda===true)safe.grants=["dashboard.view","tupad.view","spes.view","livelihood.view","ofw.view"];
      if(selected.noTesda===true)safe.grants=["dashboard.view","tupad.view","spes.view","gip.view","ofw.view"];
      if(selected.noTesda===true)safe.grants=["dashboard.view","tupad.view","spes.view","cdsp.view","ofw.view"];
      if(selected.noJobSeeker===true)safe.grants=["dashboard.view","tupad.view","spes.view","livelihood.view","ofw.view","tesda.view"];
      if(selected.noJobSeeker===true)safe.grants=["dashboard.view","tupad.view","spes.view","gip.view","ofw.view","tesda.view"];
      if(selected.noJobSeeker===true)safe.grants=["dashboard.view","tupad.view","spes.view","cdsp.view","ofw.view","tesda.view"];
      if(selected.noJobReferral===true)safe.grants=["dashboard.view","tupad.view","spes.view","livelihood.view","ofw.view","tesda.view"];
      if(selected.noJobReferral===true)safe.grants=["dashboard.view","tupad.view","spes.view","gip.view","ofw.view","tesda.view"];
      if(selected.noJobReferral===true)safe.grants=["dashboard.view","tupad.view","spes.view","cdsp.view","ofw.view","tesda.view"];
      if(selected.noTupadCreate===true||selected.noTupadUpdate===true)
        safe.grants=h.catalog.DEFAULT_ROLE_PERMISSIONS[safe.role!].filter(key => !(selected.noTupadCreate===true&&key==="tupad.create")&&!(selected.noTupadUpdate===true&&key==="tupad.update"));
      if(selected.noSpesCreate===true||selected.noSpesUpdate===true)
        safe.grants=(safe.grants??h.catalog.DEFAULT_ROLE_PERMISSIONS[safe.role!]).filter(key => !(selected.noSpesCreate===true&&key==="spes.create")&&!(selected.noSpesUpdate===true&&key==="spes.update"));
      if(selected.noLivelihoodCreate===true||selected.noLivelihoodUpdate===true)
        safe.grants=(safe.grants??h.catalog.DEFAULT_ROLE_PERMISSIONS[safe.role!]).filter(key => !(selected.noLivelihoodCreate===true&&key==="livelihood.create")&&!(selected.noLivelihoodUpdate===true&&key==="livelihood.update"));
      if(selected.noGipCreate===true||selected.noGipUpdate===true)
        safe.grants=(safe.grants??h.catalog.DEFAULT_ROLE_PERMISSIONS[safe.role!]).filter(key => !(selected.noGipCreate===true&&key==="gip.create")&&!(selected.noGipUpdate===true&&key==="gip.update"));
      if(selected.noArtaCreate===true||selected.noArtaUpdate===true)
        safe.grants=(safe.grants??h.catalog.DEFAULT_ROLE_PERMISSIONS[safe.role!]).filter(key => !(selected.noArtaCreate===true&&key==="arta.create")&&!(selected.noArtaUpdate===true&&key==="arta.update"));
      if(selected.noCdspCreate===true||selected.noCdspUpdate===true)
        safe.grants=(safe.grants??h.catalog.DEFAULT_ROLE_PERMISSIONS[safe.role!]).filter(key => !(selected.noCdspCreate===true&&key==="cdsp.create")&&!(selected.noCdspUpdate===true&&key==="cdsp.update"));
      if(selected.noOfwCreate===true||selected.noOfwUpdate===true)
        safe.grants=(safe.grants??h.catalog.DEFAULT_ROLE_PERMISSIONS[safe.role!]).filter(key => !(selected.noOfwCreate===true&&key==="ofw.create")&&!(selected.noOfwUpdate===true&&key==="ofw.update"));
      if(selected.noTesdaCreate===true||selected.noTesdaUpdate===true)
        safe.grants=(safe.grants??h.catalog.DEFAULT_ROLE_PERMISSIONS[safe.role!]).filter(key => !(selected.noTesdaCreate===true&&key==="tesda.create")&&!(selected.noTesdaUpdate===true&&key==="tesda.update"));
      if(selected.noJobSeekerCreate===true||selected.noJobSeekerUpdate===true)
        safe.grants=(safe.grants??h.catalog.DEFAULT_ROLE_PERMISSIONS[safe.role!]).filter(key => !(selected.noJobSeekerCreate===true&&key==="job_seekers.create")&&!(selected.noJobSeekerUpdate===true&&key==="job_seekers.update"));
      if(selected.noJobReferralCreate===true||selected.noJobReferralUpdate===true)
        safe.grants=(safe.grants??h.catalog.DEFAULT_ROLE_PERMISSIONS[safe.role!]).filter(key => !(selected.noJobReferralCreate===true&&key==="job_referrals.create")&&!(selected.noJobReferralUpdate===true&&key==="job_referrals.update"));
      Object.assign(h.state.scenario,safe);json(response,{configured:true});return;
    }
    if(url.pathname==="/__r03/login"&&request.method==="POST"){
      const form=await body(request);const result=await h.login(String(form.next||"/dashboard"),String(form.email||""),String(form.password||""));
      writeCookies(response,h,result.cookies);json(response,{result:result.result,redirected:result.redirected});return;
    }
    if(url.pathname==="/__r03/logout"&&request.method==="POST"){
      const result=await h.logout();writeCookies(response,h,result.cookies);json(response,{redirected:result.redirected});return;
    }
    if(url.pathname==="/administration/users/review"&&request.method==="POST"){
      const chunks:Buffer[]=[];let size=0;
      for await(const bytes of request){size+=bytes.length;if(size>2048){json(response,{error:"User proposal is invalid."},400);return;}chunks.push(bytes);}
      const input=new Request(url,{method:"POST",headers:{Origin:request.headers.origin||"",Host:request.headers.host||"","Content-Type":request.headers["content-type"]||"","Sec-Fetch-Site":String(request.headers["sec-fetch-site"]||"")},body:Buffer.concat(chunks)});
      const result=await h.runRequest("render","/administration/users",()=>users.handleUserReview(input,async()=>{
        try{return await h.guards.requireActiveProfile();}catch(error){if(error instanceof h.policy.AccessError)throw new AccessError(error.reason);throw error;}
      }));
      const resource=result.result!;response.writeHead(resource.status,Object.fromEntries(resource.headers));response.end(await resource.text());return;
    }
    if(url.pathname==="/profile/preview"&&request.method==="POST"){
      const chunks:Buffer[]=[];let size=0;
      for await(const bytes of request){size+=bytes.length;if(size>2048){json(response,{error:"Profile preview input is invalid."},400);return;}chunks.push(bytes);}
      const input=new Request(url,{method:"POST",headers:{Origin:request.headers.origin||"",Host:request.headers.host||"","Content-Type":request.headers["content-type"]||"","Sec-Fetch-Site":String(request.headers["sec-fetch-site"]||"")},body:Buffer.concat(chunks)});
      const result=await h.runRequest("render","/profile",()=>profile.handleProfilePreview(input,async()=>{
        try{return await h.guards.requireActiveProfile();}catch(error){if(error instanceof h.policy.AccessError)throw new AccessError(error.reason);throw error;}
      }));
      const resource=result.result!;response.writeHead(resource.status,Object.fromEntries(resource.headers));response.end(await resource.text());return;
    }
    if(["/reports/preview","/reports/export"].includes(url.pathname)&&request.method==="POST"){
      const chunks:Buffer[]=[];let size=0;
      for await(const bytes of request){size+=bytes.length;if(size>2048){json(response,{error:"Report selection is invalid."},400);return;}chunks.push(bytes);}
      const input=new Request(url,{method:"POST",headers:{Origin:request.headers.origin||"",Host:request.headers.host||"","Content-Type":request.headers["content-type"]||"","Sec-Fetch-Site":String(request.headers["sec-fetch-site"]||"")},body:Buffer.concat(chunks)});
      const result=await h.runRequest("render","/reports",()=>reports.handleReportRequest(input,async()=>{
        try{return await h.guards.requireActiveProfile();}catch(error){if(error instanceof h.policy.AccessError)throw new AccessError(error.reason);throw error;}
      },url.pathname==="/reports/export"?"export":"preview"));
      const resource=result.result!;response.writeHead(resource.status,Object.fromEntries(resource.headers));response.end(Buffer.from(await resource.arrayBuffer()));return;
    }
    if(url.pathname==="/search/query"&&request.method==="POST"){
      const chunks:Buffer[]=[];let size=0;
      for await(const bytes of request){size+=bytes.length;if(size>2048){json(response,{error:"Search input is invalid."},400);return;}chunks.push(bytes);}
      const input=new Request(url,{method:"POST",headers:{Origin:request.headers.origin||"",Host:request.headers.host||"","Content-Type":request.headers["content-type"]||"","Sec-Fetch-Site":String(request.headers["sec-fetch-site"]||"")},body:Buffer.concat(chunks)});
      const result=await h.runRequest("render","/search",()=>search.handleSearchRequest(input,async()=>{
        try{return await h.guards.requireActiveProfile();}catch(error){if(error instanceof h.policy.AccessError)throw new AccessError(error.reason);throw error;}
      }));
      const resource=result.result!;response.writeHead(resource.status,Object.fromEntries(resource.headers));response.end(await resource.text());return;
    }
    if(url.pathname==="/dashboard/lmi"){
      const result=await h.runRequest("render",url.pathname,()=>dashboard.getLmiDocumentResponse(async()=>{
        try{return await h.guards.requireActiveProfile();}
        catch(error){if(error instanceof h.policy.AccessError)throw new AccessError(error.reason);throw error;}
      }));
      const resource=result.result!;response.writeHead(resource.status,Object.fromEntries(resource.headers));response.end(await resource.text());return;
    }
    const proxied=await h.proxy(url.pathname);
    const proxyCookies=proxied.cookies.getAll().map(c=>({name:c.name,path:c.path,sameSite:typeof c.sameSite==="string"?c.sameSite:undefined,secure:c.secure,maxAge:c.maxAge}));
    writeCookies(response,h,proxyCookies);
    const location=proxied.headers.get("location");if(location){
      // NextRequest normalizes loopback names to localhost. The test adapter
      // preserves its one allowed authority without changing production logic.
      const destination=new URL(location);
      if(![localOrigin,"http://localhost:4318"].includes(destination.origin))throw new Error("R03_REDIRECT_AUTHORITY_VIOLATION");
      response.writeHead(307,{Location:localOrigin+destination.pathname+destination.search,"Cache-Control":"private, no-store"});response.end();return;
    }
    let view="login";
    let dashboardSnapshot:DashboardSnapshot|undefined;
    let searchModules:ReturnType<typeof search.getSearchModules>|undefined;
    let reportScope:ReturnType<typeof reports.getReportScope>|undefined;
    let ownProfile:ReturnType<typeof profile.ownProfileSummary>|undefined;
    let usersSnapshot:ReturnType<typeof users.getSyntheticDirectory>|undefined;
    let calendarSnapshot:ReturnType<typeof calendar.getCalendarDemoSnapshot>|undefined;
    let tupadCapabilities={view:false,create:false,update:false};
    let spesCapabilities={view:false,create:false,update:false};
    let livelihoodCapabilities={view:false,create:false,update:false};
    let gipCapabilities={view:false,create:false,update:false};
    let artaCapabilities={view:false,create:false,update:false};
    let cdspCapabilities={view:false,create:false,update:false};
    let ofwCapabilities={view:false,create:false,update:false};
    let tesdaCapabilities={view:false,create:false,update:false};
    let jobSeekerCapabilities={view:false,create:false,update:false};
    let jobReferralCapabilities={view:false,create:false,update:false};
    if(url.pathname==="/login"){
      let active=false;
      try {active=!!(await h.runRequest("render","/login",()=>h.guards.requireActiveProfile())).result;}catch{/* Existing login-page blocked/anonymous presentation. */}
      if(active){
        response.writeHead(307,{Location:h.safeDestination(url.searchParams.get("next")),"Cache-Control":"private, no-store"});response.end();return;
      }
    }else{
      const guardHref=url.pathname==="/__r03/dashboard-components"?"/dashboard":url.pathname==="/__r03/records-components"&&url.searchParams.has("detailId")?"/programs/tupad":["/profile","/access-denied","/__r03/records-components"].includes(url.pathname)?undefined:url.pathname;
      const access=await h.runRequest("render",url.pathname,()=>h.guards.requirePageAccess(guardHref));
      if(access.redirected){response.writeHead(307,{Location:access.redirected,"Cache-Control":"private, no-store"});response.end();return;}
      if(url.pathname==="/dashboard")dashboardSnapshot=dashboard.getDashboardSnapshot(access.result as AuthorizationContext,url.searchParams.get("mode"),"2026-10",url.searchParams.get("period")??"all");
      if(url.pathname==="/search"&&!url.searchParams.has("loading")&&!url.searchParams.has("error"))searchModules=search.getSearchModules(access.result as AuthorizationContext);
      if(url.pathname==="/reports"&&!url.searchParams.has("loading")&&!url.searchParams.has("error"))reportScope=reports.getReportScope(access.result as AuthorizationContext);
      if(url.pathname==="/profile"&&!["loading","error","empty"].some(key=>url.searchParams.has(key)))ownProfile=profile.ownProfileSummary(access.result as AuthorizationContext);
      if(url.pathname==="/administration/users"&&!["loading","error"].some(key=>url.searchParams.has(key))){usersSnapshot=users.getSyntheticDirectory(access.result as AuthorizationContext);if(url.searchParams.has("empty"))usersSnapshot.records=[];}
      if(url.pathname==="/calendar"&&!url.searchParams.has("loading")&&!url.searchParams.has("error"))calendarSnapshot=calendar.getCalendarDemoSnapshot(access.result as AuthorizationContext,new Date("2026-10-16T05:00:00Z"),url.searchParams.has("empty"));
      if(url.pathname==="/__r03/dashboard-components")view="dashboard-components";
      if(url.pathname==="/programs/tupad")tupadCapabilities=getTupadDemoCapabilities(access.result as AuthorizationContext);
      if(url.pathname==="/programs/spes")spesCapabilities=getSpesDemoCapabilities(access.result as AuthorizationContext);
      if(url.pathname==="/programs/livelihood")livelihoodCapabilities=getLivelihoodDemoCapabilities(access.result as AuthorizationContext);
      if(url.pathname==="/gip")gipCapabilities=getGipDemoCapabilities(access.result as AuthorizationContext);
      if(url.pathname==="/arta")artaCapabilities=getArtaDemoCapabilities(access.result as AuthorizationContext);
      if(url.pathname==="/cdsp")cdspCapabilities=getCdspDemoCapabilities(access.result as AuthorizationContext);
      if(url.pathname==="/programs/ofw")ofwCapabilities=getOfwDemoCapabilities(access.result as AuthorizationContext);
      if(url.pathname==="/programs/tesda")tesdaCapabilities=getTesdaDemoCapabilities(access.result as AuthorizationContext);
      if(url.pathname==="/job-seekers")jobSeekerCapabilities=getJobSeekerDemoCapabilities(access.result as AuthorizationContext);
      if(url.pathname==="/job-referrals")jobReferralCapabilities=getJobReferralDemoCapabilities(access.result as AuthorizationContext);
      view=url.pathname==="/access-denied"?"denied":url.pathname==="/programs/tupad"?"tupad":url.pathname==="/programs/spes"?"spes":url.pathname==="/__r03/records-components"?"records-components":"dashboard";
      if(url.pathname==="/__r03/dashboard-components")view="dashboard-components";
      if(url.pathname==="/programs/livelihood")view="livelihood";
      if(url.pathname==="/calendar")view="calendar";
      if(url.pathname==="/search")view="search";
      if(url.pathname==="/reports")view="reports";
      if(url.pathname==="/profile")view="profile";
      if(url.pathname==="/administration/settings")view="settings";
      if(url.pathname==="/administration/users")view="users";
      if(url.pathname==="/gip")view="gip";
      if(url.pathname==="/arta")view="arta";
      if(url.pathname==="/cdsp")view="cdsp";
      if(url.pathname==="/programs/ofw")view="ofw";
      if(url.pathname==="/programs/tesda")view="tesda";
      if(url.pathname==="/job-seekers")view="job-seekers";
      if(url.pathname==="/job-referrals")view="job-referrals";
    }
    response.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","Content-Security-Policy":"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; font-src 'self'; frame-ancestors 'none'"});
    // Fixture transport only: expanded values follow the actual permission guard.
    let detailPayload=view==="tupad"||(view==="records-components"&&url.searchParams.has("detailId"))
      ? `<script type="application/json" id="r03-tupad-records">${JSON.stringify(tupadRecords).replace(/</g,"\\u003c")}</script><script type="application/json" id="r03-tupad-capabilities">${JSON.stringify(tupadCapabilities)}</script>`:"";
    if(dashboardSnapshot&&!url.searchParams.has("loading")&&!url.searchParams.has("error"))detailPayload=`<script type="application/json" id="r03-dashboard-snapshot">${JSON.stringify(dashboardSnapshot).replace(/</g,"\\u003c")}</script>`;
    if(calendarSnapshot)detailPayload=`<script type="application/json" id="r03-calendar-snapshot">${JSON.stringify(calendarSnapshot).replace(/</g,"\\u003c")}</script>`;
    if(searchModules)detailPayload=`<script type="application/json" id="r03-search-modules">${JSON.stringify(searchModules).replace(/</g,"\\u003c")}</script>`;
    if(reportScope)detailPayload=`<script type="application/json" id="r03-report-scope">${JSON.stringify(reportScope).replace(/</g,"\\u003c")}</script>`;
    if(ownProfile)detailPayload=`<script type="application/json" id="r03-own-profile">${JSON.stringify(ownProfile).replace(/</g,"\\u003c")}</script>`;
    if(usersSnapshot)detailPayload=`<script type="application/json" id="r03-users-snapshot">${JSON.stringify(usersSnapshot).replace(/</g,"\\u003c")}</script>`;
    if(view==="spes")detailPayload=`<script type="application/json" id="r03-spes-records">${JSON.stringify(url.searchParams.has("empty")?[]:spesRecords).replace(/</g,"\\u003c")}</script><script type="application/json" id="r03-spes-capabilities">${JSON.stringify(spesCapabilities)}</script>`;
    if(view==="livelihood")detailPayload=`<script type="application/json" id="r03-livelihood-records">${JSON.stringify(url.searchParams.has("empty")||url.searchParams.has("loading")||url.searchParams.has("error")?[]:livelihoodRecords).replace(/</g,"\\u003c")}</script><script type="application/json" id="r03-livelihood-capabilities">${JSON.stringify(livelihoodCapabilities)}</script>`;
    if(view==="gip")detailPayload=`<script type="application/json" id="r03-gip-records">${JSON.stringify(url.searchParams.has("empty")||url.searchParams.has("loading")||url.searchParams.has("error")?[]:gipRecords).replace(/</g,"\\u003c")}</script><script type="application/json" id="r03-gip-capabilities">${JSON.stringify(gipCapabilities)}</script>`;
    if(view==="arta")detailPayload=`<script type="application/json" id="r03-arta-records">${JSON.stringify(url.searchParams.has("empty")||url.searchParams.has("loading")||url.searchParams.has("error")?[]:artaRecords).replace(/</g,"\\u003c")}</script><script type="application/json" id="r03-arta-capabilities">${JSON.stringify(artaCapabilities)}</script>`;
    if(view==="cdsp")detailPayload=`<script type="application/json" id="r03-cdsp-records">${JSON.stringify(url.searchParams.has("empty")||url.searchParams.has("loading")||url.searchParams.has("error")?[]:cdspRecords).replace(/</g,"\\u003c")}</script><script type="application/json" id="r03-cdsp-capabilities">${JSON.stringify(cdspCapabilities)}</script>`;
    if(view==="ofw")detailPayload=`<script type="application/json" id="r03-ofw-records">${JSON.stringify(url.searchParams.has("empty")||url.searchParams.has("loading")||url.searchParams.has("error")?[]:ofwRecords).replace(/</g,"\\u003c")}</script><script type="application/json" id="r03-ofw-capabilities">${JSON.stringify(ofwCapabilities)}</script>`;
    if(view==="tesda")detailPayload=`<script type="application/json" id="r03-tesda-records">${JSON.stringify(url.searchParams.has("empty")||url.searchParams.has("loading")||url.searchParams.has("error")?[]:tesdaRecords).replace(/</g,"\\u003c")}</script><script type="application/json" id="r03-tesda-capabilities">${JSON.stringify(tesdaCapabilities)}</script>`;
    if(view==="job-seekers")detailPayload=`<script type="application/json" id="r03-job-seekers-records">${JSON.stringify(url.searchParams.has("empty")||url.searchParams.has("loading")||url.searchParams.has("error")?[]:jobSeekerRecords).replace(/</g,"\\u003c")}</script><script type="application/json" id="r03-job-seekers-capabilities">${JSON.stringify(jobSeekerCapabilities)}</script>`;
    if(view==="job-referrals")detailPayload=`<script type="application/json" id="r03-job-referrals-records">${JSON.stringify(url.searchParams.has("empty")||url.searchParams.has("loading")||url.searchParams.has("error")?[]:jobReferralRecords).replace(/</g,"\\u003c")}</script><script type="application/json" id="r03-job-referrals-capabilities">${JSON.stringify(jobReferralCapabilities)}</script>`;
    response.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>e-PESO R03 synthetic fixture</title><link rel="stylesheet" href="/__r03/style.css"></head><body><div id="r03-root" data-view="${view}"></div>${detailPayload}<script src="/__r03/script.js" defer></script></body></html>`);
  }catch{json(response,{error:"Synthetic fixture unavailable"},503);}
});
server.on("error",(error:NodeJS.ErrnoException)=>{const code=["EPERM","EACCES","EADDRINUSE"].includes(error.code||"")?error.code:"UNKNOWN";process.stderr.write(`R03_LOCAL_FIXTURE_BIND_FAILED ${code}\n`);process.exitCode=1;});
server.listen(4318,"127.0.0.1",()=>process.stdout.write("R03_SYNTHETIC_FIXTURE_READY 127.0.0.1:4318\n"));
for(const signal of ["SIGTERM","SIGINT"] as const)process.on(signal,()=>server.close(()=>process.exit(0)));
}
void main().catch(()=>{process.stderr.write("R03_FIXTURE_PREPARATION_FAILED\n");process.exitCode=1;});
