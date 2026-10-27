import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { privateImportFixture, syntheticReviews } from "../tupad-management/private-import-fixtures";
import { preparePrivateImport, privateReviewSchema, selectPrivateImport, PrivateImportError } from "../../src/features/tupad/management/private-import-review";
import { PRIVATE_IMPORT_MIGRATIONS, privateImportMigrationArtifacts, validatePrivateImportTls, verifyPrivateImportTarget } from "../../src/features/tupad/management/private-import-gate";
import { createPrivateTupadImporter } from "../../src/features/tupad/management/private-import-executor";

test("source approval rejects mismatched artifacts and mutated/unsealed plans",()=>{
  const {inputs,artifacts,plan}=privateImportFixture();
  assert.throws(()=>preparePrivateImport(inputs,'synthetic',{...artifacts,[inputs[0].file]:'d'.repeat(64)}),PrivateImportError);
  assert.throws(()=>selectPrivateImport({...plan},[]),PrivateImportError);
  plan.rows[0].fields.firstName='Mutated Fictional';assert.throws(()=>selectPrivateImport(plan,[]),PrivateImportError);
});
test("warnings require explicit review; deferrals retain separate exact source rows",()=>{
  const {plan}=privateImportFixture(),reviews=syntheticReviews(plan);
  assert.throws(()=>selectPrivateImport(plan,[]),PrivateImportError);
  assert.throws(()=>selectPrivateImport(plan,reviews.slice(1)),PrivateImportError);
  const selected=selectPrivateImport(plan,reviews);
  assert.equal(selected.imported+selected.deferred,58);assert.equal(selected.deferred,1);
  assert.equal(selected.selection[0].row.workflowStatus,null);
  assert.equal(plan.rows.find(row=>row.year===2024)?.sourceSheet,'2024 ');
});
test("review binds exact source hash, issue set, worksheet and revision",()=>{
  const {plan}=privateImportFixture(),reviews=syntheticReviews(plan);
  for(const changes of [{source_artifact_sha256:'d'.repeat(64)},{issue_digest:'d'.repeat(64)},{source_sheet:'forged'},{disposition:'accept-all'}])assert.throws(()=>selectPrivateImport(plan,[{...reviews[0],...changes},...reviews.slice(1)] as typeof reviews),PrivateImportError);
  assert.throws(()=>selectPrivateImport(plan,[...reviews,reviews[0]]),PrivateImportError);
  const changed={...reviews[0],revision:2,request_id:randomUUID(),disposition:'approve' as const};
  assert.equal(selectPrivateImport(plan,[...reviews,changed]).deferred,0);
});
test("review input rejects forged reviewer/timestamp, missing reason and unknown fields",()=>{
  const input={requestId:randomUUID(),sourceFile:'2026Record300_292.xlsx',sourceSheet:'PAYROLL',sourceRow:18,expectedRevision:0,disposition:'defer',reason:'Requires source verification'};
  assert.ok(privateReviewSchema.safeParse(input).success);
  for(const extra of [{reviewerId:randomUUID()},{reviewedAt:new Date().toISOString()},{reason:''},{reason:'unsafe\nreason'},{sourceRow:0},{expectedRevision:-1}])assert.equal(privateReviewSchema.safeParse({...input,...extra}).success,false);
});
test("full synthetic source accounts for 4483 imported plus deferred without decisions",()=>{
  const {plan}=privateImportFixture(true),selected=selectPrivateImport(plan,syntheticReviews(plan));
  assert.equal(selected.imported+selected.deferred,4483);
  assert.equal(plan.rows.filter(row=>row.category==='Beneficiaries').length,4439);
  assert.equal(plan.rows.filter(row=>row.category==='Applicants').length,44);
  assert.ok(plan.rows.every(row=>row.workflowStatus===null));
  assert.ok(plan.rows.filter(row=>row.participation==='Historical registry').every(row=>row.fields.totalAmount===null));
});
test("six immutable migration artifacts include normalized candidates but not the active journal",()=>{
  const artifacts=privateImportMigrationArtifacts(process.cwd());assert.equal(artifacts.length,6);
  assert.deepEqual(artifacts.map(item=>item.hash),PRIVATE_IMPORT_MIGRATIONS.map(item=>item.hash));
  const journal=JSON.parse(readFileSync('drizzle/meta/_journal.json','utf8'));assert.equal(journal.entries.length,2);
  for(const entry of journal.entries)assert.doesNotMatch(entry.tag,/tupad/);
});
test("hosted configuration preparation requires independent target, CA and verified TLS",()=>{
  const target={host:'example.invalid',port:6543,database:'postgres',username:'private_importer',schema:'app' as const};
  const env={DATABASE_URL:'postgres://private_importer:synthetic-password@example.invalid:6543/postgres?sslmode=verify-full',DATABASE_SSL_CA:'synthetic-test-ca',NODE_ENV:'test'};
  const configuration=validatePrivateImportTls(env,target);assert.notEqual(configuration.ssl,false);
  assert.ok(configuration.ssl&&configuration.ssl.rejectUnauthorized);
  for(const extra of [{DATABASE_SSL_CA:undefined},{DATABASE_MIGRATION_URL:'synthetic-maintenance'},{SUPABASE_SECRET_KEY:'sb_secret_synthetic'},{DATABASE_URL:env.DATABASE_URL.replace('verify-full','require')}])assert.throws(()=>validatePrivateImportTls({...env,...extra},target),PrivateImportError);
  assert.throws(()=>validatePrivateImportTls(env,{...target,host:'other.invalid'}),PrivateImportError);
});
test("hosted/wrong-target clients and actual-source plans cannot reach any connection",async()=>{
  const client=postgres({host:'example.invalid',database:'postgres',username:'synthetic',ssl:{rejectUnauthorized:true},connect_timeout:1});
  const target={kind:'disposable' as const,database:'t3_fixture_0123456789',role:'t3_runtime_0123456789',socket:'/tmp/e-peso-t3.Synthetic/socket'};
  try{
    await assert.rejects(verifyPrivateImportTarget(client,target,process.cwd()),PrivateImportError);
    const {plan}=privateImportFixture();
    const importer=createPrivateTupadImporter({client,target,root:process.cwd(),getVerifiedUser:async()=>{throw Error('identity must not be reached');}});
    assert.deepEqual(await importer.execute({...plan,sourceKind:'operator-original'},{requestId:randomUUID(),confirm:'IMPORT REVIEWED SOURCE ROWS'}),{ok:false,error:'hosted_closed'});
    assert.deepEqual(await importer.execute(plan,{requestId:randomUUID(),confirm:'IMPORT REVIEWED SOURCE ROWS'}),{ok:false,error:'target'});
    assert.deepEqual(await importer.execute(plan,{requestId:randomUUID(),confirm:'IMPORT REVIEWED SOURCE ROWS',actorId:randomUUID()}),{ok:false,error:'validation'});
  }finally{await client.end({timeout:1});}
});
