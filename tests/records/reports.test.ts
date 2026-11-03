import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync,readdirSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import ts from "typescript";
import {NextRequest} from "next/server";
import {SYSTEM_ROLES} from "../../src/db/catalog";
import {AccessError} from "../../src/lib/auth/policy";
import {dashboardContext} from "../dashboard/fixtures";
import {REPORT_PROGRAMS,MAX_REPORT_ROWS,MAX_REPORT_BYTES} from "../../src/features/reports/model";
import {getReportScope,generateSyntheticReport,reportPeriodMatches,ReportError} from "../../src/features/reports/service.server";
import {SYNTHETIC_REPORT_PROVIDERS} from "../../src/features/reports/providers.server";
import {handleReportRequest} from "../../src/features/reports/transport.server";
import {encodeCsv,csvCell,summaryCsv,reportFilename,exactDecimalText,SUMMARY_CSV_HEADERS} from "../../src/features/reports/csv";
const context=dashboardContext(),now=new Date("2026-10-17T00:00:00Z");
const input={type:"program-summary",program:"SPES",period:"all",status:"all"};
const origin="http://127.0.0.1:4318";
const request=(value:unknown,headers:Record<string,string>={})=>new Request(origin+"/reports/preview",{method:"POST",headers:{Origin:origin,Host:"127.0.0.1:4318","Content-Type":"application/json",...headers},body:JSON.stringify(value)});

for(const definition of REPORT_PROGRAMS)test(`canonical synthetic summary, no inferred outcomes: ${definition.program}`,()=>{
  const report=generateSyntheticReport(context,{...input,program:definition.program},false,undefined,now);
  assert.equal(report.total,24);assert.deepEqual(report.counts.map(row=>row.status),definition.statuses);assert.equal(report.counts.reduce((sum,row)=>sum+row.count,0),24);
  assert.equal(report.generatedAt,now.toISOString());assert.equal(report.source,"synthetic");assert.equal(report.artaRows.length,0);
  assert.doesNotMatch(JSON.stringify(report),/Demonstration Beneficiary|contact|sourceFile|tupadId|birthdate|5700\.00|00000000-/);
  for(const status of definition.statuses){const filtered=generateSyntheticReport(context,{...input,program:definition.program,status});assert.equal(filtered.counts.length,1);assert.equal(filtered.counts[0].status,status);}
});
for(const {key} of SYSTEM_ROLES)test(`role ${key} uses actual grants, not defaults for production authorization`,()=>{
  const ctx=dashboardContext(key,["SPES"]);
  if(key==="ENCODER"){assert.throws(()=>getReportScope(ctx),AccessError);return;}
  const scope=getReportScope(ctx);assert.equal(scope.generate,key!=="VIEWER");assert.equal(scope.export,key==="SUPER_ADMIN"||key==="ADMIN");
  assert.deepEqual(scope.programs.map(item=>item.program),key==="SUPER_ADMIN"?REPORT_PROGRAMS.map(item=>item.program):["SPES"]);
  if(key==="VIEWER")assert.throws(()=>generateSyntheticReport(ctx,input),AccessError);else assert.equal(generateSyntheticReport(ctx,input).total,24);
});
test("revoked SUPER_ADMIN generation/export grants and disabled profiles deny",()=>{
  for(const ctx of [{...context,permissions:[]},{...context,permissions:["reports.view","spes.view"] as const},{...context,profile:{...context.profile,accountStatus:"DISABLED" as never}}])assert.throws(()=>generateSyntheticReport(ctx,input),AccessError);
  assert.throws(()=>generateSyntheticReport({...context,permissions:["reports.view","reports.generate","spes.view"]},input,true),AccessError);
});
test("assignments and module read permissions gate previews and direct provider reads",()=>{
  const ctx=dashboardContext("ADMIN",["SPES"]);
  assert.throws(()=>generateSyntheticReport(ctx,{...input,program:"TUPAD"}),AccessError);
  assert.throws(()=>SYNTHETIC_REPORT_PROVIDERS[0].read(ctx),AccessError);
  const noPrograms=getReportScope(dashboardContext("ADMIN"));assert.equal(noPrograms.programs.length,0);
});
for(const definition of REPORT_PROGRAMS.filter(item=>!item.periodBasis))test(`no invented reporting dates for ${definition.program}`,()=>{
  const report=generateSyntheticReport(context,{...input,program:definition.program,period:"2026-01"});assert.equal(report.state,"unavailable");assert.equal(report.total,null);assert.deepEqual(report.counts,[]);assert.match(report.reason,/No structured/);
});
for(const definition of REPORT_PROGRAMS.filter(item=>item.periodBasis))test(`month boundaries use explicit ${definition.periodBasis} for ${definition.program}`,()=>{
  const first=generateSyntheticReport(context,{...input,program:definition.program,period:"2026-01"}),second=generateSyntheticReport(context,{...input,program:definition.program,period:"2026-02"});
  assert.equal(first.total,11);assert.equal(second.total,12);assert.equal(first.excludedUndated,1);assert.equal(second.excludedUndated,1);
  const empty=generateSyntheticReport(context,{...input,program:definition.program,period:"2027-01"});assert.equal(empty.state,"empty");assert.equal(empty.total,0);
});
test("date-only leap, month/year boundaries and early dates remain exact",()=>{
  for(const date of ["2024-02-01","2024-02-29"])assert.equal(reportPeriodMatches(date,"2024-02"),true);
  assert.equal(reportPeriodMatches("2024-03-01","2024-02"),false);assert.equal(reportPeriodMatches("2025-12-31","2026-01"),false);
  assert.equal(reportPeriodMatches("0001-01-01","0001-01"),true);assert.equal(reportPeriodMatches("9999-12-31","9999-12"),true);
  assert.equal(reportPeriodMatches(null,"all"),true);assert.equal(reportPeriodMatches(null,"2026-01"),false);
  for(const date of ["2026-02-29","2026-13","2026-01-01T00:00:00Z"])assert.throws(()=>reportPeriodMatches(date,"all"),ReportError);
});
test("ARTA five recorded fields never infer compliance from target/actual days",()=>{
  const report=generateSyntheticReport(context,{...input,type:"arta-recorded",program:"ARTA"});assert.equal(report.artaRows.length,24);
  assert.deepEqual(Object.keys(report.artaRows[0]),["serviceTransaction","targetProcessingDays","actualDays","reportingMonth","status"]);
  const mismatched=report.artaRows.find(row=>row.status==="Compliant"&&row.actualDays==="100");assert.ok(mismatched);assert.equal(mismatched.status,"Compliant");
  const csv=summaryCsv(report);assert.doesNotMatch(csv,/Demonstration Transaction|Actual Days|Target Processing Days/);assert.match(csv,/Compliant/);
});
test("LMI/custom and missing report-date definitions are unavailable, never fabricated zero",()=>{
  for(const type of ["lmi","custom"]){const report=generateSyntheticReport(context,{type,program:"",period:"all",status:"all"});assert.equal(report.state,"unavailable");assert.equal(report.total,null);assert.throws(()=>summaryCsv(report));}
});
for(const value of [null,{},[],{...input,actorId:"forged"},{...input,filename:"private.csv"},{...input,type:"raw-dump"},{...input,status:"Certified"},{...input,period:"2026-13"},{...input,period:"2026-1"},{...input,period:"0000-01"},{...input,type:"arta-recorded"},{...input,program:""}])test(`invalid/forged selection: ${JSON.stringify(value)}`,()=>assert.throws(()=>generateSyntheticReport(context,value)));
test("provider failures, invalid data and result-size limits fail closed",()=>{
  assert.throws(()=>generateSyntheticReport(context,input,false,[]),ReportError);
  for(const rows of [Array.from({length:MAX_REPORT_ROWS+1},()=>({status:"Applied",period:null})),[{status:"Fake",period:null}],[{status:"Applied",period:"invalid"}]])assert.throws(()=>generateSyntheticReport(context,input,false,[{program:"SPES",read:()=>rows}]),ReportError);
});
test("CSV has BOM, UTF-8, CRLF, stable headers and synthetic labels in every row",()=>{
  const report=generateSyntheticReport(context,input,false,undefined,now),csv=summaryCsv(report);assert.ok(csv.startsWith("\ufeff"));assert.ok(csv.endsWith("\r\n"));
  assert.equal(csv.split("\r\n")[0],"\ufeff"+SUMMARY_CSV_HEADERS.map(csvCell).join(","));assert.equal(csv.match(/SYNTHETIC DEMONSTRATION ONLY/g)?.length,4);
  assert.equal(csvCell('A, B "C"\r\nD'), '"A, B ""C""\r\nD"');assert.equal(csvCell("José Ñ"),'"José Ñ"');
});
for(const value of ["=SUM(A1:A2)","+cmd","-1+2","@SUM(A1)","  =1","\t=1","\r\n+1","\ufeff@x","＝1","\u0001=1"])
  test(`CSV formula defense: ${JSON.stringify(value)}`,()=>assert.ok(csvCell(value).startsWith('"\'')));
test("exact decimal formatting never rounds via binary floating point or invents payments",()=>{
  assert.equal(exactDecimalText("999999999999.99"),"999999999999.99");assert.equal(exactDecimalText("0.1"),"0.10");assert.equal(csvCell({decimal:"9.99"}),'"9.99"');
  for(const value of ["1e3","-1","1.999","NaN","Infinity"])assert.throws(()=>exactDecimalText(value));
  assert.doesNotMatch(summaryCsv(generateSyntheticReport(context,input)),/allowance|dailyWage|assistanceAmount|budget|monthlyAllowance/i);
});
test("CSV size limits and filenames cannot be bypassed",()=>{
  assert.throws(()=>encodeCsv(Array.from({length:202},()=>["x"])));assert.throws(()=>encodeCsv([["x".repeat(MAX_REPORT_BYTES)]]));assert.throws(()=>csvCell("x\u0000y"));
  assert.equal(reportFilename(generateSyntheticReport(context,input)),"e-peso-synthetic-program-summary-spes-all-periods.csv");
  assert.throws(()=>reportFilename({...generateSyntheticReport(context,input),period:'../../private"\r\n'}));
});
test("preview/export transports re-authorize and send private bounded content",async()=>{
  const preview=await handleReportRequest(new NextRequest(request(input)),async()=>context,"preview");assert.equal(preview.status,200);assert.equal((await preview.json()).total,24);
  const exported=await handleReportRequest(request(input),async()=>context,"export");assert.equal(exported.status,200);assert.equal(exported.headers.get("content-type"),"text/csv; charset=utf-8");
  assert.match(exported.headers.get("content-disposition")!,/^attachment; filename="e-peso-synthetic-/);assert.equal(exported.headers.get("cache-control"),"private, no-store");
  assert.match(await exported.text(),/SYNTHETIC DEMONSTRATION ONLY/);
});
test("cross-origin, missing Origin/Host and forwarded-host substitution fail closed",async()=>{
  let calls=0;
  for(const headers of [{Origin:"https://evil.invalid"},{Origin:""},{Host:""},{Host:"evil.invalid","X-Forwarded-Host":"127.0.0.1:4318"},{Origin:origin+"/"},{"Sec-Fetch-Site":"cross-site"}] as Record<string,string>[]){const result=await handleReportRequest(request(input,headers),async()=>{calls++;return context;},"preview");assert.equal(result.status,403);assert.equal(result.headers.has("content-disposition"),false);}
  assert.equal(calls,0);
});
test("denied export requests reveal neither filenames, counts, rows nor diagnostics",async()=>{
  const cases:[()=>Promise<typeof context>,number][]=[[async()=>{throw new AccessError("unauthenticated");},401],[async()=>dashboardContext("STAFF",["SPES"]),403],[async()=>({...context,profile:{...context.profile,accountStatus:"DISABLED" as never}}),403],[async()=>{throw new Error("SYNTHETIC_PROVIDER_SECRET");},503]];
  for(const [getContext,status] of cases){const result=await handleReportRequest(request(input),getContext,"export");assert.equal(result.status,status);assert.equal(result.headers.has("content-disposition"),false);assert.doesNotMatch(await result.text(),/filename|csv|total|counts|rows|SECRET/);}
});
test("unsupported period export and invalid payloads never download files",async()=>{
  assert.equal((await handleReportRequest(request({...input,period:"2026-01"}),async()=>context,"export")).status,409);
  for(const req of [request({...input,generatedBy:"forged"}),request({...input,status:"x".repeat(3000)}),request(input,{"Content-Type":"text/plain"}),new Request(origin+"/reports/preview",{method:"POST",headers:{Origin:origin,Host:"127.0.0.1:4318","Content-Type":"application/json"},body:"{"})]){
    const response=await handleReportRequest(req,async()=>context,"preview");assert.equal(response.status,400);assert.equal(response.headers.has("content-disposition"),false);
  }
});
for(const operation of ["preview","export"])test(`actual ${operation} POST delegates to ACTIVE-profile verification`,async()=>{
  const filename=`src/app/(workspace)/reports/${operation}/route.ts`,loaded={exports:{}},requireForTest=createRequire(import.meta.url);let calls=0;
  const output=ts.transpileModule(readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  vm.runInThisContext("(function(require,module,exports){"+output+"\n})",{filename})((name:string)=>{if(name==="@/features/tupad/management/live-providers.server")return {generateProductionReport:generateSyntheticReport};if(name==="@/lib/auth/server")return {requireActiveProfile:async()=>{calls++;return context;}};if(name==="@/features/reports/transport.server")return requireForTest("../../src/features/reports/transport.server.ts");throw new Error("UNEXPECTED_IMPORT");},loaded,loaded.exports);
  assert.equal((await(loaded.exports as {POST:(request:Request)=>Promise<Response>}).POST(request(input))).status,200);assert.equal(calls,1);
});
test("source enforces leaf guard and contains no live connection, writes or raw logging",()=>{
  const page=readFileSync("src/app/(workspace)/reports/page.tsx","utf8");assert.ok(page.indexOf('await requirePageAccess("/reports")')<page.indexOf("return <ReportsWorkspace"));
  for(const file of readdirSync("src/features/reports"))assert.doesNotMatch(readFileSync(`src/features/reports/${file}`,"utf8"),/console\.|process\.env|localStorage|sessionStorage|getDatabase\(|["']use server["']|from ["']postgres/);
});
