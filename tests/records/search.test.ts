import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync,readdirSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import ts from "typescript";
import {NextRequest} from "next/server";
import {dashboardContext} from "../dashboard/fixtures";
import {SYSTEM_ROLES} from "../../src/db/catalog";
import {AccessError} from "../../src/lib/auth/policy";
import {SEARCH_INPUT,SEARCH_MODULES,SEARCH_RESPONSE,normalizeSearchQuery} from "../../src/features/search/model";
import {getSearchModules,searchSyntheticRecords,SearchInputError} from "../../src/features/search/service.server";
import {SYNTHETIC_SEARCH_PROVIDERS} from "../../src/features/search/providers.server";
import {handleSearchRequest} from "../../src/features/search/transport.server";
const context=dashboardContext(), origin="http://127.0.0.1:4318";
const request=(input:unknown,headers:Record<string,string>={})=>new Request(origin+"/search/query",{method:"POST",headers:{Origin:origin,Host:"127.0.0.1:4318","Content-Type":"application/json",...headers},body:JSON.stringify(input)});

test("eight active adapters match canonical module read routes and carry no business write policy",()=>{
  assert.equal(SEARCH_MODULES.length,8);assert.deepEqual(SYNTHETIC_SEARCH_PROVIDERS.map(p=>p.module.program),SEARCH_MODULES.map(m=>m.program));
  assert.equal(normalizeSearchQuery("  ＤＥＭＯＮＳＴＲＡＴＩＯＮ   Student  "),"demonstration student");
});
test("multi-module search returns minimized bounded results and authorized counts",async()=>{
  const page=await searchSyntheticRecords(context,{query:"Demonstration",pageSize:50});
  assert.equal(page.total,192);assert.equal(page.results.length,50);assert.equal(page.source,"synthetic");
  assert.deepEqual([...new Set(page.results.map(row=>row.module))],["TUPAD","SPES","LIVELIHOOD"]);
  for(const row of page.results)assert.deepEqual(Object.keys(row).sort(),["href","key","label","module","status","summary","title"]);
  assert.doesNotMatch(JSON.stringify(page),/sourceFile|contact|birthdate|tupadId|00000000-|demo-tupad-|5700/);
});
for(const definition of SEARCH_MODULES)test(`module-specific search and canonical navigation: ${definition.program}`,async()=>{
  const page=await searchSyntheticRecords(context,{query:"Demonstration",module:definition.program,pageSize:50});
  assert.equal(page.total,24);assert.equal(page.results.length,24);
  for(const row of page.results){assert.equal(row.module,definition.program);assert.equal(row.href,definition.href);assert.equal(row.label,definition.label);}
});
test("normalized NFKC/case/whitespace matching is stable",async()=>{
  assert.deepEqual(await searchSyntheticRecords(context,{query:"  ＤＥＭＯＮＳＴＲＡＴＩＯＮ   STUDENT  "}),await searchSyntheticRecords(context,{query:"demonstration student"}));
});
test("server pagination crosses provider boundaries without duplicates or omissions",async()=>{
  const keys:string[]=[];
  for(let page=1;page<=20;page++){const result=await searchSyntheticRecords(context,{query:"demonstration",page,pageSize:10});assert.equal(result.total,192);keys.push(...result.results.map(row=>row.key));}
  assert.equal(keys.length,192);assert.equal(new Set(keys).size,192);
  assert.deepEqual((await searchSyntheticRecords(context,{query:"demonstration",page:10000})).results,[]);
});
test("empty queries do not invoke any adapter or enumerate records",async()=>{
  const page=await searchSyntheticRecords(context,{query:"   "},[]);assert.deepEqual(page,{source:"synthetic",state:"idle",results:[],total:0,page:1,pageSize:10});
});
for(const input of [null,[],{}, {query:1},{query:"x".repeat(201)},{query:"x\ny"},{query:"x\u0000"},{query:"x",page:0},{query:"x",page:1.5},{query:"x",page:10001},{query:"x",pageSize:500},{query:"x",module:"__proto__"},{query:"x",actorId:"forged"},{query:"x",permissions:["*"]}])test(`strict invalid input: ${JSON.stringify(input)}`,async()=>{
  assert.equal(SEARCH_INPUT.safeParse(input).success,false);await assert.rejects(()=>searchSyntheticRecords(context,input),SearchInputError);
});
for(const query of ["%","_",".*","' OR 1=1 --","<img src=x onerror=alert(1)>","../../private"])
  test(`malformed-looking text is literal and never echoed: ${query}`,async()=>{const result=await searchSyntheticRecords(context,{query});assert.equal(result.total,0);assert.doesNotMatch(JSON.stringify(result),/onerror|OR 1=1|private/);});
for(const {key} of SYSTEM_ROLES)test(`actual grants and assignment boundaries for ${key}`,async()=>{
  const ctx=dashboardContext(key,["SPES"]),modules=getSearchModules(ctx);
  assert.deepEqual(modules.map(m=>m.program),key==="SUPER_ADMIN"?SEARCH_MODULES.map(m=>m.program):["SPES"]);
  const result=await searchSyntheticRecords(ctx,{query:"demonstration",pageSize:50});assert.equal(result.total,key==="SUPER_ADMIN"?192:24);
  const revoked={...ctx,permissions:["search.use"] as const};assert.deepEqual(getSearchModules(revoked),[]);
  assert.equal((await searchSyntheticRecords(revoked,{query:"demonstration"})).total,0);
});
test("disabled profile and missing search grant deny before any adapter is called",async()=>{
  for(const ctx of [{...context,permissions:[]},{...context,profile:{...context.profile,accountStatus:"DISABLED" as never}}]){
    assert.throws(()=>getSearchModules(ctx),AccessError);await assert.rejects(()=>searchSyntheticRecords(ctx,{query:"x"},[]),AccessError);
  }
});
test("unassigned scope and forged module filters disclose no title/count",async()=>{
  const ctx=dashboardContext("ADMIN",["SPES"]);
  await assert.rejects(()=>searchSyntheticRecords(ctx,{query:"",module:"TUPAD"}),AccessError);
  const spies=SYNTHETIC_SEARCH_PROVIDERS.map(provider=>({...provider,search:async()=>{if(provider.module.program!=="SPES")throw new Error("UNAUTHORIZED_PROVIDER_INVOKED");return {total:0,hits:[]};}}));
  assert.equal((await searchSyntheticRecords(ctx,{query:"demonstration"},spies)).total,0);
  await assert.rejects(()=>SYNTHETIC_SEARCH_PROVIDERS[0].search(ctx,"demonstration",{offset:0,limit:10}),AccessError);
});
for(const query of ["DEMO-CONTACT-003","DEMO-JS-CONTACT","DEMO-ONLY-tupad","1990-01-15","DEMO-001","5700.00","00000001-0000-4000"])
  test(`restricted fields cannot be used as a match oracle: ${query}`,async()=>assert.equal((await searchSyntheticRecords(context,{query})).total,0));
test("provider failure never fabricates a zero or returns a partial page",async()=>{
  await assert.rejects(()=>searchSyntheticRecords(context,{query:"demonstration"},[]),/SEARCH_PROVIDER_UNAVAILABLE/);
  await assert.rejects(()=>searchSyntheticRecords(context,{query:"demonstration"},[{...SYNTHETIC_SEARCH_PROVIDERS[0],search:async()=>({total:24,hits:[]})}]),/INVALID_SEARCH_PROVIDER_PAGE/);
});
test("strict response refuses open redirects, extra fields and excessive pages",()=>{
  const row={key:"synthetic",module:"SPES",label:"SPES",href:"/programs/spes",title:"Fictional",summary:"",status:"Applied"};
  const page={source:"synthetic",state:"ready",results:[row],total:1,page:1,pageSize:10};
  assert.ok(SEARCH_RESPONSE.safeParse(page).success);
  for(const patch of [{href:"https://untrusted.invalid"},{href:"/programs/spes?record=private"},{contact:"hidden"},{module:"TUPAD"}])assert.equal(SEARCH_RESPONSE.safeParse({...page,results:[{...row,...patch}]}).success,false);
});
test("read-only request requires verified context, strict origin and private/no-store responses",async()=>{
  let calls=0;const getContext=async()=>{calls++;return context;};
  const response=await handleSearchRequest(request({query:"demonstration",module:"SPES"}),getContext);
  assert.equal(response.status,200);assert.equal((await response.json()).total,24);assert.equal(calls,1);
  assert.equal(response.headers.get("cache-control"),"private, no-store");assert.equal(response.headers.get("vary"),"Cookie, Origin");
  for(const headers of [{Origin:"https://evil.invalid"},{Origin:"null"},{Origin:""},{"Sec-Fetch-Site":"cross-site"}] as Record<string,string>[])assert.equal((await handleSearchRequest(request({query:"x"},headers),getContext)).status,403);
  assert.equal(calls,1);
});
test("transport sanitizes anonymous/disabled/provider errors without raw details",async()=>{
  for(const [error,status] of [[new AccessError("unauthenticated"),401],[new AccessError("disabled"),403],[new Error("SYNTHETIC_SECRET_PROVIDER_DETAILS"),503]] as const){
    const response=await handleSearchRequest(request({query:"demonstration"}),async()=>{throw error;});assert.equal(response.status,status);assert.doesNotMatch(await response.text(),/SECRET|PROVIDER|000000/);
  }
  assert.equal((await handleSearchRequest(request({query:"x"}),async()=>({...context,permissions:[]}))).status,403);
});
test("malformed JSON, oversized body and wrong content type are refused",async()=>{
  for(const req of [new Request(origin+"/search/query",{method:"POST",headers:{Origin:origin,Host:"127.0.0.1:4318","Content-Type":"application/json"},body:"{"}),request({query:"x".repeat(3000)}),request({query:"x"},{"Content-Type":"text/plain"})]){
    const response=await handleSearchRequest(req,async()=>context);assert.equal(response.status,400);assert.deepEqual(await response.json(),{error:"Search input is invalid."});
  }
});
test("actual POST delegates to verified ACTIVE-profile boundary for every request",async()=>{
  const filename="src/app/(workspace)/search/query/route.ts",requireForTest=createRequire(import.meta.url),loaded={exports:{}};let calls=0;
  const output=ts.transpileModule(readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  vm.runInThisContext("(function(require,module,exports){"+output+"\n})",{filename})((name:string)=>{
    if(name==="@/features/tupad/management/live-providers.server")return {searchProductionRecords:searchSyntheticRecords};
    if(name==="@/lib/auth/server")return {requireActiveProfile:async()=>{calls++;return context;}};
    if(name==="@/features/search/transport.server")return requireForTest("../../src/features/search/transport.server.ts");
    throw new Error("UNEXPECTED_IMPORT");
  },loaded,loaded.exports);
  const post=(loaded.exports as {POST:(request:Request)=>Promise<Response>}).POST;
  assert.equal((await post(request({query:"demonstration"}))).status,200);assert.equal((await post(request({query:"demonstration"}))).status,200);assert.equal(calls,2);
});
test("NextRequest loopback normalization preserves strict Origin/Host verification",async()=>{
  const req=new NextRequest(request({query:"demonstration"}));
  assert.notEqual(new URL(req.url).origin,origin);
  assert.equal((await handleSearchRequest(req,async()=>context)).status,200);
  for(const headers of [{Host:""},{Host:"untrusted.invalid"},{Origin:"http://localhost:4318"},{Origin:origin+"/"},{Origin:"https://127.0.0.1:4318"},{Host:"evil.invalid","X-Forwarded-Host":"127.0.0.1:4318"}] as Record<string,string>[])
    assert.equal((await handleSearchRequest(new NextRequest(request({query:"x"},headers)),async()=>context)).status,403);
});
test("search leaf guards precede metadata; source has no writes, raw logging or live DB",()=>{
  const page=readFileSync("src/app/(workspace)/search/page.tsx","utf8");assert.ok(page.indexOf('await requirePageAccess("/search")')<page.indexOf("return <SearchWorkspace"));
  for(const file of readdirSync("src/features/search"))assert.doesNotMatch(readFileSync(`src/features/search/${file}`,"utf8"),/console\.|process\.env|localStorage|sessionStorage|getDatabase\(|["']use server["']|from ["']postgres/);
});
test("topbar entry and shortcut retain permission checks and safe fixed navigation",()=>{
  const source=readFileSync("src/components/layout/topbar.tsx","utf8");
  assert.match(source,/if \(!allowedHrefs.includes\("\/search"\)\) return/);
  assert.match(source,/allowedHrefs.includes\("\/search"\) && <Link/);
  assert.match(source,/searchLink.current\?\.click\(\)/);assert.match(source,/href="\/search"/);
  assert.doesNotMatch(source,/Search is not implemented|searchOpen|placeholder/);
});
