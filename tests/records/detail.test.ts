import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { findTupadDemoRecord, tupadSearchValues } from "../../src/features/tupad/demo-records";
import { TUPAD_DEMO_RECORDS } from "../../src/features/tupad/demo-data.server";
import { tupadDetailSections } from "../../src/features/tupad/tupad-detail";
import { recordDetailValue } from "../../src/lib/records/detail";

test("valid identifiers resolve the exact supplied record only", () => {
  assert.equal(findTupadDemoRecord(TUPAD_DEMO_RECORDS,"demo-tupad-3"),TUPAD_DEMO_RECORDS[2]);
  assert.equal(findTupadDemoRecord([],"demo-tupad-3"),null);
});
for(const id of [null,undefined,3,{},["demo-tupad-3"],"","demo-tupad-03","demo-tupad-999"," demo-tupad-3","demo-tupad-3\n","../demo-tupad-3","__proto__","<script>alert(1)</script>","demo-tupad-3?edit=true"]) {
  test(`invalid/unavailable identifier fails closed (${typeof id}: ${JSON.stringify(id)})`,()=>{
    assert.equal(findTupadDemoRecord(TUPAD_DEMO_RECORDS,id),null);
  });
}
test("four sections display exactly the requested fields and supplied values",()=>{
  const record=TUPAD_DEMO_RECORDS[2];
  const sections=tupadDetailSections(record);
  assert.deepEqual(sections.map(s=>s.title),["Beneficiary information","Address information","Program information","Historical source information"]);
  assert.deepEqual(sections.flatMap(s=>s.fields.map(f=>f.value)),[
    record.tupadId,record.fullName,record.sex,record.birthdate,record.contact,
    record.street,record.barangay,record.municipality,record.province,
    record.batchPeriod,record.status,record.daysWorked,record.dailyWage,record.totalAmount,
    record.sourceFile,record.sourceSheet,
  ]);
});
test("absent/blank values remain missing while zero remains visible",()=>{
  for(const value of [null,undefined,"","  "])assert.equal(recordDetailValue(value),"Not provided");
  assert.equal(recordDetailValue(0),"0");assert.equal(recordDetailValue("0.00"),"0.00");
});
test("registry-style fixture keeps its missing payroll and source labels",()=>{
  const record=TUPAD_DEMO_RECORDS[0];
  assert.equal(record.daysWorked,null);assert.equal(record.dailyWage,null);assert.equal(record.totalAmount,null);
  assert.equal(record.sourceFile,"DEMO-ONLY-tupad-registry.xlsx");assert.equal(record.sourceSheet,"DEMO Registry");
});
test("detail projection never calculates total, classifies status or trusts worksheet names",()=>{
  const record={...TUPAD_DEMO_RECORDS[2],daysWorked:0,dailyWage:"999.9999",totalAmount:null,status:"Pending" as const,sourceSheet:"PAYROLL"};
  const fields=tupadDetailSections(record).flatMap(s=>s.fields);
  assert.equal(fields.find(f=>f.label==="Days worked")?.value,0);
  assert.equal(fields.find(f=>f.label==="Daily wage (PHP)")?.value,"999.9999");
  assert.equal(fields.find(f=>f.label==="Total amount (PHP)")?.value,null);
  assert.equal(fields.find(f=>f.label==="Status")?.value,"Pending");
  assert.equal(fields.find(f=>f.label==="Source sheet")?.value,"PAYROLL");
});
test("table search stays limited to its displayed summary fields",()=>{
  const values=tupadSearchValues(TUPAD_DEMO_RECORDS[2]);
  assert.ok(!values.includes("DEMO-CONTACT-003 (not dialable)"));
  assert.ok(!values.includes("1990-01-15"));assert.ok(!values.includes("5700.00"));
});
test("details enter the client through the guarded server page, never a data endpoint or client fixture import",()=>{
  const page=readFileSync("src/app/(workspace)/programs/tupad/page.tsx","utf8");
  assert.ok(page.indexOf('await requirePageAccess("/programs/tupad")')<page.indexOf("return <TupadWorkspace records={TUPAD_DEMO_RECORDS}"));
  assert.match(readFileSync("src/features/tupad/demo-data.server.ts","utf8"),/import "server-only"/);
  for(const file of ["src/features/tupad/tupad-workspace.tsx","src/features/tupad/tupad-record-detail.tsx","src/features/tupad/tupad-detail.ts","src/components/records/record-detail-dialog.tsx"]){
    const source=readFileSync(file,"utf8");
    assert.doesNotMatch(source,/demo-data\.server|fetch\(|from ["'](?:postgres|@\/db|@\/lib\/supabase)|use server|dangerouslySetInnerHTML/);
  }
});
