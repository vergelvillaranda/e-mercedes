import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { readFileSync, mkdtempSync, mkdirSync, cpSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";
import { getTableConfig } from "drizzle-orm/pg-core";
import { CANDIDATES, FOUNDATION_RIGHTS, runtimeRights } from "../../src/db/integration/candidates";
import { candidateMigrationPlan, MIGRATION_RECOVERY } from "../../src/db/integration/migration-plan";
import { restrictedRuntimeConfiguration, preparedProviderConfiguration, IntegrationReadinessError } from "../../src/db/integration/configuration";
import { assertRuntimeCatalog, verifyIsolatedRuntime, type RuntimeCatalogSnapshot } from "../../src/db/integration/runtime-gate";
import { isolatedSpesBinding } from "../../src/db/integration/spes-binding";
import { tupadParticipations } from "../../src/features/tupad/persistence/schema";
import { spesApplications } from "../../src/features/spes/persistence/schema";
import { livelihoodApplications } from "../../src/features/livelihood/persistence/schema";
import { ofwApplications } from "../../src/features/ofw/persistence/schema";
import { tesdaApplications } from "../../src/features/tesda/persistence/schema";
import { jobSeekers } from "../../src/features/job-seekers/persistence/schema";
import { jobReferrals } from "../../src/features/job-referrals/persistence/schema";
import { cdspActivities } from "../../src/features/cdsp/persistence/schema";
import { gipInternships } from "../../src/features/gip/persistence/schema";
import { artaRecords } from "../../src/features/arta/persistence/schema";
const tables=[tupadParticipations,spesApplications,livelihoodApplications,ofwApplications,tesdaApplications,jobSeekers,jobReferrals,cdspActivities,gipInternships,artaRecords];
const target={host:"pooler.example.invalid",port:6543,database:"synthetic",username:"runtime.synthetic",schema:"app" as const};
const env={DATABASE_URL:"postgresql://runtime.synthetic:synthetic-only@pooler.example.invalid:6543/synthetic",DATABASE_SSL_CA:"SYNTHETIC_CA"};
const approval={database:"sp_fixture_0123456789",role:"sp_runtime_0123456789"};
export function safeCatalog():RuntimeCatalogSnapshot {
  const rights=runtimeRights(["spes"]);
  return {safeRole:true,noMemberships:true,noOwnership:true,noDatabaseCreate:true,noOtherDatabaseCreate:true,noSchemaCreate:true,appUsage:true,noPrivateUsage:true,noAccessibleUserFunctions:true,noSequences:true,privateApiBoundary:true,
    tableWide:Object.keys(rights).map(table=>({schema:"app",table,allowed:false})),
    columns:Object.entries(rights).flatMap(([table,matrix])=>[...new Set(Object.values(matrix).flat())].flatMap(column=>["SELECT","INSERT","UPDATE","REFERENCES"].map(privilege=>({schema:"app",table,column,privilege,allowed:(matrix[privilege.toLowerCase() as "select"]??[]).includes(column),grantable:false}))))};
}
test("all ten candidate sources are pinned and deterministic; active journal is untouched",()=>{
  const journal=readFileSync("drizzle/meta/_journal.json"),first=candidateMigrationPlan(process.cwd());assert.equal(first.length,10);assert.deepEqual(first,candidateMigrationPlan(process.cwd()));
  assert.ok(first.findIndex(row=>row.module==="job-seekers")<first.findIndex(row=>row.module==="job-referrals"));
  for(const item of first){assert.equal(createHash("sha256").update(item.sql).digest("hex"),item.sha256);assert.match(item.sql,new RegExp(`CREATE TABLE app\\.${item.table} `));assert.ok(Object.isFrozen(item));}
  assert.deepEqual(readFileSync("drizzle/meta/_journal.json"),journal);assert.match(MIGRATION_RECOVERY.rollback,/No automatic DROP/);assert.match(MIGRATION_RECOVERY.repeat,/full schema verification/);
});
test("edited or missing candidate sources stop with sanitized diagnostics",()=>{
  const temporary=mkdtempSync(path.join(os.tmpdir(),"epeso-readiness-plan-"));
  try{
    mkdirSync(path.join(temporary,"src/features"),{recursive:true});
    for(const item of CANDIDATES)cpSync(`src/features/${item.module}/persistence/migrations`,path.join(temporary,`src/features/${item.module}/persistence/migrations`),{recursive:true});
    assert.equal(candidateMigrationPlan(temporary).length,10);
    writeFileSync(path.join(temporary,"src/features/tupad/persistence/migrations/0000_tupad_proposal.sql"),"SYNTHETIC_PRIVATE_MIGRATION_DIAGNOSTIC");
    assert.throws(()=>candidateMigrationPlan(temporary),{message:"CANDIDATE_MIGRATION_REVIEW_REQUIRED"});
  }finally{rmSync(temporary,{recursive:true,force:true});}
});
for(const [index,item] of CANDIDATES.entries())test(`${item.module} schema preserves UUID identity, exact columns, actor FKs, indexes and version`,()=>{
  const config=getTableConfig(tables[index]);assert.equal(config.name,item.table);assert.equal(config.schema,"app");
  assert.equal(config.columns.find(column=>column.name==="id")?.getSQLType(),"uuid");assert.ok(config.columns.find(column=>column.name==="id")?.primary);
  assert.ok(config.columns.some(column=>column.name==="version"));assert.ok(config.indexes.length>=2);assert.ok(config.foreignKeys.length>=2);
  for(const key of ["created_by","updated_by"]){const fk=config.foreignKeys.find(foreign=>foreign.reference().columns.some(column=>column.name===key));assert.ok(fk);assert.equal(getTableConfig(fk.reference().foreignTable).name,"profiles");}
  const columns=config.columns.map(column=>column.name);
  if(item.module==="cdsp")assert.ok(item.columns.insert.every(column=>columns.includes(column)));
  else assert.deepEqual([...item.columns.insert].sort(),[...columns].sort());
  assert.ok(config.uniqueConstraints.some(unique=>unique.columns.some(column=>column.name==="submission_id")));
  for(const column of config.columns){if(column.getSQLType()==="numeric")assert.equal(column.dataType,"string");if(column.getSQLType()==="date")assert.equal(column.dataType,"string");}
});
test("referral link remains optional UUID FK; TUPAD identity is participation, not name uniqueness",()=>{
  assert.equal(jobReferrals.jobSeekerId.notNull,false);assert.equal(jobReferrals.jobSeekerId.getSQLType(),"uuid");
  assert.ok(getTableConfig(jobReferrals).foreignKeys.some(fk=>getTableConfig(fk.reference().foreignTable).name==="job_seekers"));
  assert.equal(tupadParticipations.tupadId.isUnique,false);assert.equal(tupadParticipations.fullName.isUnique,false);
  assert.deepEqual(runtimeRights(["job-referrals"]).job_seekers,{select:["id"]});
  assert.deepEqual(runtimeRights(["job-referrals","job-seekers"]).job_seekers,CANDIDATES[5].columns);
});
test("runtime configuration requires independent matching target, strict TLS and no privileged credentials",()=>{
  const value=restrictedRuntimeConfiguration(env,target);assert.equal(value.ssl&&value.ssl.rejectUnauthorized,true);assert.equal(value.ssl&&value.ssl.ca,"SYNTHETIC_CA");
  for(const key of ["DATABASE_MIGRATION_URL","SUPABASE_SECRET_KEY","SUPABASE_SERVICE_ROLE_KEY","SUPABASE_SERVICE_KEY"])
    assert.throws(()=>restrictedRuntimeConfiguration({...env,[key]:"SYNTHETIC_PRIVATE_VALUE"},target),{message:"INTEGRATION_RUNTIME_NOT_READY"});
  for(const replacement of [{host:"other.invalid"},{port:5432},{database:"other"},{username:"postgres"},{schema:"public"}])assert.throws(()=>restrictedRuntimeConfiguration(env,{...target,...replacement} as typeof target),IntegrationReadinessError);
  for(const DATABASE_URL of ["invalid",env.DATABASE_URL+"?sslmode=require",env.DATABASE_URL.replace("synthetic-only@","@"),env.DATABASE_URL.replace("pooler.example.invalid:6543","127.0.0.1:6543")+"?sslmode=disable"])
    assert.throws(()=>restrictedRuntimeConfiguration({...env,DATABASE_URL},target),{message:"INTEGRATION_RUNTIME_NOT_READY"});
  assert.throws(()=>restrictedRuntimeConfiguration({DATABASE_MIGRATION_URL:env.DATABASE_URL},target),IntegrationReadinessError);
});
test("runtime matrix denies empty, duplicate or invented module scopes and excessive foundation grants",()=>{
  for(const modules of [[],["spes","spes"],["unknown"]])assert.throws(()=>runtimeRights(modules as ["spes"]));
  assert.equal(FOUNDATION_RIGHTS.audit_logs.select,undefined);assert.deepEqual(FOUNDATION_RIGHTS.profiles.update,["last_login_at"]);assert.deepEqual(FOUNDATION_RIGHTS.positions,{});
  assertRuntimeCatalog(safeCatalog(),["spes"]);
});
test("provider readiness validates public key type and independent Auth project without network requests",()=>{
  const publicEnv={...env,NEXT_PUBLIC_SUPABASE_URL:"https://auth.example.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"sb_publishable_synthetic_only_12345678901234567890"};
  assert.equal(preparedProviderConfiguration(publicEnv,target,"https://auth.example.invalid").supabase.url,"https://auth.example.invalid");
  for(const changes of [{NEXT_PUBLIC_SUPABASE_URL:"https://other.example.invalid"},{NEXT_PUBLIC_SUPABASE_URL:"https://auth.example.invalid/auth/v1"},{NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"sb_secret_synthetic_only_12345678901234567890"},{UNEXPECTED_ADMIN_KEY:"sb_secret_synthetic_only_12345678901234567890"}])
    assert.throws(()=>preparedProviderConfiguration({...publicEnv,...changes},target,"https://auth.example.invalid"),{message:"INTEGRATION_RUNTIME_NOT_READY"});
});
for(const flag of ["safeRole","noMemberships","noOwnership","noDatabaseCreate","noOtherDatabaseCreate","noSchemaCreate","appUsage","noPrivateUsage","noAccessibleUserFunctions","noSequences","privateApiBoundary"] as const)
  test(`catalog gate fails closed on ${flag}, including inherited/PUBLIC capabilities`,()=>{const snapshot=safeCatalog();snapshot[flag]=false;assert.throws(()=>assertRuntimeCatalog(snapshot,["spes"]),IntegrationReadinessError);});
test("catalog gate refuses missing required columns, grant options, broad rights and unrelated table access",()=>{
  const missing=safeCatalog();missing.columns=[];assert.throws(()=>assertRuntimeCatalog(missing,["spes"]),IntegrationReadinessError);
  const grantable=safeCatalog();grantable.columns[0].grantable=true;assert.throws(()=>assertRuntimeCatalog(grantable,["spes"]),IntegrationReadinessError);
  const broad=safeCatalog();broad.tableWide[0].allowed=true;assert.throws(()=>assertRuntimeCatalog(broad,["spes"]),IntegrationReadinessError);
  const unrelated=safeCatalog();unrelated.columns.push({schema:"auth",table:"users",column:"id",privilege:"SELECT",allowed:true,grantable:false});assert.throws(()=>assertRuntimeCatalog(unrelated,["spes"]),IntegrationReadinessError);
  const forged=safeCatalog();forged.columns.push({...forged.columns[0]});assert.throws(()=>assertRuntimeCatalog(forged,["spes"]),IntegrationReadinessError);
});
test("wrong-target client is rejected without opening a socket or falling back to any environment URL",async()=>{
  const client=postgres({host:"127.0.0.1",port:1,database:"synthetic",username:"synthetic",password:"synthetic-only",prepare:false});
  try{await assert.rejects(verifyIsolatedRuntime(client,approval,["spes"]),IntegrationReadinessError);
    const binding=isolatedSpesBinding(client,approval,async()=>({id:"00000000-0000-4000-8000-000000000001"}));
    assert.deepEqual(await binding.list({}),{ok:false,error:"unavailable"});
    const anonymous=isolatedSpesBinding(client,approval,async()=>({id:"invalid"}));assert.deepEqual(await anonymous.list({}),{ok:false,error:"denied"});
  }finally{await client.end();}
});
test("production action bindings, active schema and migration configuration remain unbound",()=>{
  for(const item of CANDIDATES){
    const source=readFileSync(`src/features/${item.module}/persistence/action-runtime.ts`,"utf8").replace(/\/\*[\s\S]*?\*\//g,"");
    if(item.module==="cdsp"){assert.match(source,/process\.env\.CDSP_DATABASE_URL/);assert.doesNotMatch(source,/DATABASE_MIGRATION_URL|getDatabase\(|createDatabaseConnection\(/);}
    else {assert.match(source,/throw new \w+PersistenceError\("unavailable"\)/);assert.doesNotMatch(source,/process\.env|getDatabase\(|createDatabaseConnection\(/);}
  }
  const schema=readFileSync("src/db/schema/index.ts","utf8");assert.doesNotMatch(schema,/features\/|integration/);
  const source=readFileSync("src/db/integration/spes-binding.ts","utf8");assert.doesNotMatch(source,/process\.env|createDatabaseConnection|getDatabase\(|auth\.admin|console\./);
  assert.ok(source.indexOf("await verifyIsolatedRuntime")<source.indexOf("db:drizzle"));
});
