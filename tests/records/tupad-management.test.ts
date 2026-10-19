import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dashboardContext } from "../dashboard/fixtures";
import { canCreateManagedTupad } from "../../src/features/tupad/management/policy";
import { managedCreateSchema, managedPersonalFields, possibleManagedDuplicate, TUPAD_SOURCE_BATCHES, validSourceBatch } from "../../src/features/tupad/management/model";
import { historicalWorkbook, payrollWorkbook } from "../tupad-import/fixtures";
import { preparePrivateTupadMigration, applySyntheticTupadMigration } from "../../src/features/tupad/management/private-migration";

const payload=()=>({submissionId:randomUUID(),category:"Applicants",year:2026,batchId:TUPAD_SOURCE_BATCHES[0].id,duplicateReview:false,values:{...Object.fromEntries(managedPersonalFields.map(field=>[field.name,""])),tupadId:"SYNTHETIC",firstName:"Fictional",lastName:"Example"}});
test("individual STAFF designation is additional to ACTIVE status, create grants and assignment",()=>{
  const staff=dashboardContext("STAFF",["TUPAD"]);staff.permissions=["tupad.view","tupad.create"];
  assert.equal(canCreateManagedTupad(staff),false);assert.equal(canCreateManagedTupad(staff,true),true);
  staff.programs=[];assert.equal(canCreateManagedTupad(staff,true),false);
  staff.programs=["TUPAD"];staff.permissions=["tupad.view"];assert.equal(canCreateManagedTupad(staff,true),false);
  staff.permissions=["tupad.view","tupad.create"];Object.assign(staff.profile,{accountStatus:"DISABLED"});assert.equal(canCreateManagedTupad(staff,true),false);
});
test("SUPER_ADMIN and ADMIN preserve actual grants while ENCODER/VIEWER gain no T3 creation rights",()=>{
  for(const role of ["SUPER_ADMIN","ADMIN","ENCODER","VIEWER"] as const){const context=dashboardContext(role,["TUPAD"]);context.permissions=["tupad.view","tupad.create"];assert.equal(canCreateManagedTupad(context,true),["SUPER_ADMIN","ADMIN"].includes(role));context.permissions=["tupad.view"];assert.equal(canCreateManagedTupad(context,true),false);}
});
test("manual validation is strict, provisional and does not accept provenance/status/actor fields",()=>{
  assert.ok(managedCreateSchema.safeParse(payload()).success);
  for(const values of [{actorId:randomUUID()},{sourceFile:"forged.xlsx"},{paymentStatus:"Paid"},{workflowStatus:"Released"}])assert.equal(managedCreateSchema.safeParse({...payload(),...values}).success,false);
  for(const values of [{birthdate:"2025-02-29"},{daysWorked:"1.5"},{totalAmount:"-1"},{dailyWage:"1.234"},{sourceSheet:"forged"},{firstName:""}])assert.equal(managedCreateSchema.safeParse({...payload(),values:{...payload().values,...values}}).success,false);
  assert.ok(managedCreateSchema.safeParse({...payload(),values:{...payload().values,totalAmount:"0.01"}}).success);
});
test("batch/year identity is explicit and duplicate candidates never define unique person identity",()=>{
  assert.equal(TUPAD_SOURCE_BATCHES.length,4);assert.equal(validSourceBatch(TUPAD_SOURCE_BATCHES[0].id,2026),true);assert.equal(validSourceBatch(TUPAD_SOURCE_BATCHES[0].id,2024),false);
  assert.equal(possibleManagedDuplicate(payload().values,{...payload().values,tupadId:"DIFFERENT"}),true);
  assert.equal(possibleManagedDuplicate(payload().values,{...payload().values,firstName:"Other",lastName:"Other",tupadId:"OTHER"}),false);
});
const sources=()=>[{file:"2026Record300_292.xlsx",workbook:payrollWorkbook(),fingerprint:"a".repeat(64)},{file:"2026Record988_952.xlsx",workbook:payrollWorkbook(false),fingerprint:"b".repeat(64)},{file:"2024and2025_fromDOLE.xlsx",workbook:historicalWorkbook(),fingerprint:"c".repeat(64)}];
test("private synthetic dry runs preserve all source references, classifications and unset workflow",()=>{
  const plan=preparePrivateTupadMigration(sources(),"synthetic");assert.equal(plan.rows.length,58);assert.deepEqual(plan.sourceCounts,[28,28,2]);assert.equal(plan.rows.filter(row=>row.category==="Applicants").length,28);
  assert.ok(plan.rows.every(row=>row.workflowStatus===null));assert.equal(new Set(plan.rows.map(row=>`${row.sourceFile}:${row.sourceSheet}:${row.sourceRow}`)).size,58);
  assert.equal(plan.rows.find(row=>row.year===2024)?.sourceSheet,"2024 ");
});
test("private plans reject missing sources, bad fingerprints, blocked rows and fake real-source reconciliation",()=>{
  assert.throws(()=>preparePrivateTupadMigration(sources().slice(0,2),"synthetic"));
  assert.throws(()=>preparePrivateTupadMigration(sources().map(source=>({...source,fingerprint:"bad"})),"synthetic"));
  assert.throws(()=>preparePrivateTupadMigration(sources(),"operator-original"));
  const input=sources();input[2].workbook.sheets[0].rows[1].cells.F={value:"02/03/1990"};assert.throws(()=>preparePrivateTupadMigration(input,"synthetic"));
});
test("real-source execution is rejected before any database use",async()=>{
  const plan=preparePrivateTupadMigration(sources(),"synthetic");
  await assert.rejects(()=>applySyntheticTupadMigration(null as never,{...plan,sourceKind:"operator-original"},randomUUID(),true),/ACTUAL_SOURCE_WRITES_NOT_AUTHORIZED/);
});
test("employee pages cannot import the private parser UI or expose spreadsheet controls",()=>{
  for(const name of ["beneficiaries","applicants"]){const page=readFileSync(`src/app/(workspace)/programs/tupad/${name}/page.tsx`,"utf8");assert.match(page,/requirePageAccess/);assert.match(page,/TupadManagementWorkspace/);assert.doesNotMatch(page,/TupadImportWorkspace|ImportDialog/);}
  const workspace=readFileSync("src/features/tupad/management/workspace.tsx","utf8");assert.doesNotMatch(workspace,/type=["']file|TupadImport|setInputFiles|\.xlsx|fetch\(|localStorage|sessionStorage/);
  assert.deepEqual(readdirSync("src/features/tupad/import").sort(),["model.ts","ooxml.ts","parse.ts"]);
  assert.doesNotMatch(readFileSync("src/db/schema/index.ts","utf8"),/management\/schema/);
  assert.match(readFileSync("src/features/tupad/persistence/action-runtime.ts","utf8"),/throw new TupadPersistenceError\("unavailable"\)/);
});
test("manual runtime has no provenance, import-run or designation writes",()=>{
  const source=readFileSync("src/features/tupad/management/repository.ts","utf8");
  const recordInsert=source.match(/recordInsert:\[([^\]]+)/)?.[1]??"";assert.ok(recordInsert);assert.doesNotMatch(recordInsert,/source_|import_run|created_at|updated_at|version/);
  const actions=readFileSync("src/features/tupad/management/actions.ts","utf8");assert.match(actions,/requireTupadActionOrigin/);assert.match(actions,/requireUser/);assert.doesNotMatch(actions,/applySynthetic|preparePrivate|acceptHistorical/);
});
