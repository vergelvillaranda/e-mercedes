import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { tupadActivationPlan, tupadTempResolutionPlan } from "../../src/features/tupad/management/activation-plan";
import { TUPAD_RUNTIME_RIGHTS, tupadRuntimeGrantSql } from "../../src/features/tupad/management/runtime-privileges";
import { tupadListQuery, tupadDetailQuery } from "../../src/features/tupad/management/read-model";
import { createIsolatedTupadReader, prepareTupadReadConfiguration } from "../../src/features/tupad/management/read-adapter";

test("TUPAD dependencies preserve foundation history and all four immutable candidates",()=>{
  const plan=tupadActivationPlan(process.cwd());assert.equal(plan.length,6);
  const seen=new Set<string>();for(const step of plan){assert.ok(step.dependsOn.every(file=>seen.has(file)));seen.add(step.file);}
  assert.match(plan[2].purpose,/status/);assert.match(plan[3].sql,/workflow_status app\.tupad_status/);
  assert.match(plan[4].purpose,/no historical backfill/);
  assert.equal(JSON.parse(readFileSync('drizzle/meta/_journal.json','utf8')).entries.length,2);
});
test("runtime matrix permits normalized reads and existing manual actions, not private import rights",()=>{
  for(const field of ['birthdate','contact','street'])assert.ok(TUPAD_RUNTIME_RIGHTS['app.tupad_people'].select?.includes(field));
  for(const field of ['source_file','source_sheet','source_row']){
    assert.ok(TUPAD_RUNTIME_RIGHTS['app.tupad_records'].select?.includes(field));
    assert.ok(!TUPAD_RUNTIME_RIGHTS['app.tupad_records'].insert?.includes(field));
  }
  for(const table of ['app.tupad_import_runs','app.tupad_import_review_events','app.tupad_private_import_rows','app.tupad_private_migration_ledger','app.tupad_participations','auth.users','drizzle.__drizzle_migrations'])assert.equal(TUPAD_RUNTIME_RIGHTS[table],undefined);
  for(const field of ['source_artifact_sha256','import_run_id','created_by','updated_by'])assert.ok(!TUPAD_RUNTIME_RIGHTS['app.tupad_records'].select?.includes(field));
  assert.equal(TUPAD_RUNTIME_RIGHTS['app.audit_logs'].select,undefined);
  const sql=tupadRuntimeGrantSql('epeso_tupad_runtime_test');assert.doesNotMatch(sql,/ALL|DELETE|TRUNCATE|PASSWORD|PUBLIC|CREATE ROLE|GRANT OPTION|FUTURE/);
  assert.throws(()=>tupadRuntimeGrantSql('postgres'));assert.throws(()=>tupadRuntimeGrantSql('epeso_tupad_runtime_test;DROP'));
});
test("TEMP proposal requires verified dependencies, never revokes CONNECT or permits runtime TEMP",()=>{
  const target={database:'postgres',runtimeRole:'epeso_tupad_runtime_test',verifiedTempDependents:['supabase_auth_admin'],dependencyOwnershipVerified:true};
  const plan=tupadTempResolutionPlan(target);assert.equal(plan.requiresSeparateApproval,true);
  assert.match(plan.sql,/REVOKE TEMPORARY ON DATABASE "postgres" FROM PUBLIC/);
  assert.ok(plan.sql.indexOf('GRANT TEMPORARY')<plan.sql.indexOf('REVOKE TEMPORARY'));
  assert.doesNotMatch(plan.sql,/REVOKE CONNECT|REVOKE ALL|ALTER ROLE/);
  for(const extra of [{dependencyOwnershipVerified:false},{verifiedTempDependents:[target.runtimeRole]},{database:'postgres;DROP'}])assert.throws(()=>tupadTempResolutionPlan({...target,...extra}));
});
test("read queries bound pagination, normalize literal searches and reject forged fields",()=>{
  const result=tupadListQuery.parse({directory:'Beneficiaries',search:'  Fictional   name  '});assert.equal(result.search,'Fictional name');assert.equal(result.pageSize,20);
  for(const extra of [{page:0},{page:10001},{pageSize:1000},{sort:'contact'},{actorId:randomUUID()},{search:'x\ny'},{directory:'all'},{sourceFile:'source.xlsx'}])assert.equal(tupadListQuery.safeParse({directory:'Applicants',...extra}).success,false);
  assert.ok(tupadListQuery.safeParse({directory:'Applicants',decision:'unrecorded',search:'%_\\'}).success);
  assert.equal(tupadDetailQuery.safeParse({id:'bad',directory:'Applicants'}).success,false);
});
test("hosted preparation requires strict TLS, separate secrets and independently approved Auth/SQL targets",()=>{
  const target={host:'example.invalid',port:6543,database:'postgres',username:'epeso_tupad_runtime_test',schema:'app' as const};
  const env={DATABASE_URL:'postgres://epeso_tupad_runtime_test:synthetic-password@example.invalid:6543/postgres?sslmode=verify-full',DATABASE_SSL_CA:'synthetic-ca',NEXT_PUBLIC_SUPABASE_URL:'https://synthetic-project.supabase.co',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+ 'synthetic'.repeat(4),NODE_ENV:'test'};
  assert.ok(prepareTupadReadConfiguration(env,target,env.NEXT_PUBLIC_SUPABASE_URL).database.ssl);
  for(const extra of [{DATABASE_SSL_CA:undefined},{DATABASE_MIGRATION_URL:'synthetic-maintenance'},{SUPABASE_SECRET_KEY:'sb_secret_synthetic'},{NEXT_PUBLIC_SUPABASE_URL:'https://other-project.supabase.co'}])assert.throws(()=>prepareTupadReadConfiguration({...env,...extra},target,env.NEXT_PUBLIC_SUPABASE_URL));
  assert.throws(()=>prepareTupadReadConfiguration(env,{...target,host:'other.invalid'},env.NEXT_PUBLIC_SUPABASE_URL));
});
test("hosted clients cannot reach read SQL and denied responses contain no records or counts",async()=>{
  const client=postgres({host:'example.invalid',database:'postgres',username:'synthetic',ssl:{rejectUnauthorized:true},connect_timeout:1});
  try{
    const target={kind:'disposable' as const,database:'t3_fixture_0123456789',role:'t3_runtime_0123456789',socket:'/tmp/e-peso-t3.Synthetic/socket'};
    const reader=createIsolatedTupadReader({client,target,root:process.cwd(),getVerifiedUser:async()=>({id:randomUUID()})});
    assert.deepEqual(await reader.list({directory:'Beneficiaries'}),{ok:false,error:'unavailable'});
    assert.deepEqual(await reader.get({id:randomUUID(),directory:'Applicants'}),{ok:false,error:'unavailable'});
    const source=readFileSync('src/features/tupad/management/read-adapter.ts','utf8');assert.doesNotMatch(source,/process\.env|getDatabase\(|createDatabaseConnection\(/);
  }finally{await client.end({timeout:1});}
});
