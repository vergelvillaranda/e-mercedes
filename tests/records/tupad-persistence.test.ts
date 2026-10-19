import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { getTableConfig } from "drizzle-orm/pg-core";
import { tupadFormDefaults } from "../../src/features/tupad/form-validation";
import { tupadParticipations, tupadStatus } from "../../src/features/tupad/persistence/schema";
import { createManualSchema, historicalClassification, historicalRecordSchema, listSchema, TUPAD_PERSISTENCE_FIELD_MODEL } from "../../src/features/tupad/persistence/validation";
import { sanitizeTupadFailure } from "../../src/features/tupad/persistence/errors";
import { TUPAD_RUNTIME_COLUMNS } from "../../src/features/tupad/persistence/privileges";

const fields=()=>{const values=tupadFormDefaults();delete values.sourceFile;delete values.sourceSheet;return {...values,tupadId:"SYNTHETIC-ID",firstName:"Fictional",lastName:"Applicant"};};
const id="00000000-0000-4000-8000-000000000001";
test("proposed field matrix covers all 19 form fields without approving policy",()=>{
  assert.equal(TUPAD_PERSISTENCE_FIELD_MODEL.length,19);
  for(const field of TUPAD_PERSISTENCE_FIELD_MODEL)assert.equal(field.ownerApproval,"required before live activation");
  assert.equal(TUPAD_PERSISTENCE_FIELD_MODEL.find(f=>f.field==="sourceFile")?.manual,"system managed; rejected in manual input");
});
test("manual contract reuses provisional validation and rejects forged actor/provenance/version",()=>{
  assert.ok(createManualSchema.safeParse({submissionId:id,values:fields()}).success);
  for(const extra of [{createdBy:id},{version:9},{sourceFile:"forged"}])assert.equal(createManualSchema.safeParse({submissionId:id,values:fields(),...extra}).success,false);
  assert.equal(createManualSchema.safeParse({submissionId:id,values:{...fields(),sourceSheet:"forged"}}).success,false);
});
test("participations are not unique people or unique TUPAD IDs/batches",()=>{
  const table=getTableConfig(tupadParticipations);
  assert.equal(table.schema,"app");assert.equal(tupadParticipations.id.getSQLType(),"uuid");
  assert.deepEqual(table.uniqueConstraints.map(key=>key.columns.map(column=>column.name)),[["submission_id"],["source_artifact_sha256","source_sheet","source_row"]]);
  assert.equal(tupadParticipations.tupadId.isUnique,false);assert.equal(tupadParticipations.firstName.notNull,false);
  assert.equal(tupadParticipations.totalAmount.getSQLType(),"numeric");assert.deepEqual(tupadStatus.enumValues,["Pending","Approved","Released","Completed"]);
});
for(const [total,expected] of [[null,"Pending"],[undefined,"Pending"],["","Pending"],["0","REVIEW_REQUIRED"],["0.00","REVIEW_REQUIRED"],["-1","REVIEW_REQUIRED"],["NaN","REVIEW_REQUIRED"],["1.234","REVIEW_REQUIRED"],["0.01","Released"],["5700.00","Released"]] as const)
  test(`historical classification: ${String(total)}`,()=>assert.equal(historicalClassification(total),expected));
test("historical records retain exact source labels and unsplit names with missing business fields",()=>{
  const result=historicalRecordSchema.parse({origin:"HISTORICAL_REGISTRY",values:{},originalFullName:"Fictional unsplit name",
    provenance:{sourceFile:" Source.xlsx ",sourceSheet:" DIDNT WORK ",sourceRow:3,sourceArtifactSha256:"a".repeat(64),importRunId:id}});
  assert.equal(result.values.tupadId,"");assert.equal(result.values.daysWorked,"");assert.equal(result.originalFullName,"Fictional unsplit name");
  assert.equal(result.provenance.sourceSheet," DIDNT WORK ");
  assert.equal(historicalRecordSchema.safeParse({...result,values:{...result.values,status:"Released"}}).success,false);
});
test("pagination/sorting bounds reject arbitrary SQL identifiers and excessive requests",()=>{
  assert.deepEqual(listSchema.parse({}),{page:1,pageSize:10,search:"",sort:"createdAt",direction:"desc"});
  for(const input of [{page:0},{page:10001},{pageSize:1000},{search:"x".repeat(121)},{sort:"birthdate"},{sort:"id; DROP TABLE app.profiles"},{direction:"desc nulls first"}])assert.equal(listSchema.safeParse(input).success,false);
});
for(const [code,expected] of [["23505","duplicate"],["40001","conflict"],["40P01","conflict"],["23514","validation"],["42501","unavailable"],["P0001","unavailable"],["SENSITIVE_UNKNOWN_CODE","unavailable"]] as const)
  test(`database diagnostics sanitize ${code}`,()=>assert.equal(sanitizeTupadFailure({message:"SYNTHETIC_PRIVATE_CANARY",query:"private query",cause:{code,detail:"private values"}}),expected));
test("error sanitizer handles cycles and never returns raw diagnostic content",()=>{
  const error:{cause?:unknown;message:string}={message:"CANARY"};error.cause=error;
  assert.equal(sanitizeTupadFailure(error),"unavailable");assert.equal(sanitizeTupadFailure(new Error("CANARY")),"unavailable");
});
test("column matrix excludes immutable update fields, audit reads and future-column defaults",()=>{
  const names=getTableConfig(tupadParticipations).columns.map(column=>column.name);
  assert.deepEqual([...TUPAD_RUNTIME_COLUMNS.insert].sort(),names.sort());
  for(const name of ["id","origin","submission_id","version","created_by","created_at","updated_at","source_file","source_sheet","source_artifact_sha256"])
    assert.equal((TUPAD_RUNTIME_COLUMNS.update as readonly string[]).includes(name),false);
});
test("candidate schema/migration are not auto-enrolled or wired to the existing UI",()=>{
  assert.doesNotMatch(readFileSync("src/db/schema/index.ts","utf8"),/tupad/);
  assert.doesNotMatch(readFileSync("drizzle/meta/_journal.json","utf8"),/tupad/);
  for(const file of ["src/features/tupad/tupad-workspace.tsx","src/app/(workspace)/programs/tupad/page.tsx"])
    assert.doesNotMatch(readFileSync(file,"utf8"),/persistence|createTupadPersistenceService/);
  for(const file of ["service.ts","repository.ts"]){
    const source=readFileSync(`src/features/tupad/persistence/${file}`,"utf8");
    assert.match(source,/import "server-only"/);assert.doesNotMatch(source,/getDatabase\(|process.env|console\.|["']use server["']/);
  }
});
