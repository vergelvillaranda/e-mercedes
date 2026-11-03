import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { parseTupadDirectoryParams } from "../../src/features/tupad/management/read-model";
import { managedRecordEditSchema, managedPersonalFields } from "../../src/features/tupad/management/model";
import { summarizeTupadCounts } from "../../src/features/tupad/management/live-summary";
import { REPORT_RESPONSE } from "../../src/features/reports/model";
import { summaryCsv, reportFilename } from "../../src/features/reports/csv";

test("directory parameters retain server pagination/filter/sort and reject injection-shaped sorts",()=>{
  const query=parseTupadDirectoryParams("Applicants",{page:"2",pageSize:"50",search:"  Name  ",year:"2026",sort:"days",direction:"desc",decision:"unrecorded"});
  assert.equal(query.page,2);assert.equal(query.pageSize,50);assert.equal(query.search,"Name");assert.equal(query.sort,"days");assert.equal(query.decision,"unrecorded");
  for(const params of [{page:"-1"},{sort:"id; DROP TABLE app.tupad_records"},{pageSize:"100000"}])assert.throws(()=>parseTupadDirectoryParams("Applicants",params));
});
test("edits preserve absent imported values and cannot submit source, identity or decision overrides",()=>{
  const values=Object.fromEntries(managedPersonalFields.map(field=>[field.name,""]));
  const input={id:randomUUID(),expectedVersion:1,values};assert.ok(managedRecordEditSchema.safeParse(input).success);
  for(const extra of [{personId:randomUUID()},{sourceFile:"forged"},{applicationDecision:"Approved"},{category:"Beneficiaries"}])assert.equal(managedRecordEditSchema.safeParse({...input,...extra}).success,false);
  assert.equal(managedRecordEditSchema.safeParse({...input,values:{...values,dailyWage:"1.234"}}).success,false);
});
test("live totals keep historical status unknown, retain every participation and filter exact statuses",()=>{
  const rows=[{category:"Beneficiaries",decision:null,workflow:null,year:2024,count:3000},{category:"Beneficiaries",decision:"Approved",workflow:"Pending",year:2026,count:2},{category:"Applicants",decision:"Not Approved",workflow:"Pending",year:2026,count:3}];
  const total=summarizeTupadCounts(rows);assert.equal(total.total,3005);assert.equal(total.beneficiaries,3002);assert.equal(total.applicants,3);
  assert.deepEqual(total.counts,[{status:"No recorded status",count:3000},{status:"Approved",count:2},{status:"Not Approved",count:3}]);
  assert.equal(summarizeTupadCounts(rows,"Not Approved").total,3);assert.throws(()=>summarizeTupadCounts([{...rows[0],count:-1}]));
});
test("verified aggregate reports exceed demo row count without exporting names or fictional labels",()=>{
  const report=REPORT_RESPONSE.parse({source:"verified",state:"ready",type:"program-summary",program:"TUPAD",programLabel:"TUPAD",reportName:"TUPAD recorded status summary",period:"all",status:"all",periodBasis:"All program years",generatedBy:"Authenticated operator",generatedAt:new Date().toISOString(),total:4483,excludedUndated:0,counts:[{status:"No recorded status",count:4483}],artaRows:[],reason:""});
  assert.match(summaryCsv(report),/LIVE TUPAD RECORDS/);assert.doesNotMatch(summaryCsv(report),/SYNTHETIC/);assert.match(reportFilename(report),/^e-peso-tupad-/);
  assert.equal(REPORT_RESPONSE.safeParse({...report,source:"synthetic"}).success,false);
});
