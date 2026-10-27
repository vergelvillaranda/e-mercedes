import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TUPAD_READONLY_RIGHTS, tupadReadonlyGrantSql } from "../../src/features/tupad/management/runtime-privileges";
import { prepareTupadReadonlyActivation, tupadReadonlyProvisioningProposal, type TupadReadonlyTarget } from "../../src/features/tupad/management/readonly-preparation";
import { tupadTempResolutionPlan } from "../../src/features/tupad/management/activation-plan";

const target:TupadReadonlyTarget={projectRef:"dmxsxayvyvivxvvxvodx",systemIdentifier:"7690937582311211359",host:"aws-0-ap-northeast-1.pooler.supabase.com",port:5432,database:"postgres",schema:"app",runtimeRole:"epeso_tupad_readonly_test",username:"epeso_tupad_readonly_test.dmxsxayvyvivxvvxvodx"};
const env={TUPAD_PERSISTENCE_MODE:"readonly",DATABASE_URL:`postgres://${target.username}:synthetic-password@${target.host}:5432/postgres?sslmode=verify-full`,DATABASE_SSL_CA:"synthetic-ca",NEXT_PUBLIC_SUPABASE_URL:`https://${target.projectRef}.supabase.co`,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"sb_publishable_"+"synthetic".repeat(4),NODE_ENV:"test"};

test("SELECT-only matrix is limited to nine existing authorization/list/detail tables",()=>{
  assert.equal(Object.keys(TUPAD_READONLY_RIGHTS).length,9);
  for(const rights of Object.values(TUPAD_READONLY_RIGHTS)){assert.deepEqual(Object.keys(rights),["select"]);assert.ok(rights.select?.length);}
  for(const table of ["app.audit_logs","app.positions","app.tupad_import_runs","app.tupad_creator_authorizations","app.tupad_reviewer_authorizations","app.tupad_private_import_rows","app.tupad_import_review_events","auth.users","drizzle.__drizzle_migrations"])assert.equal(TUPAD_READONLY_RIGHTS[table],undefined);
  for(const column of ["submission_id","source_artifact_sha256","created_by","updated_by","import_run_id"])assert.ok(!TUPAD_READONLY_RIGHTS["app.tupad_records"].select?.includes(column));
  const grant=tupadReadonlyGrantSql(target.runtimeRole,"postgres");
  assert.equal((grant.match(/GRANT SELECT/g)||[]).length,9);
  assert.doesNotMatch(grant,/INSERT|UPDATE|DELETE|TRUNCATE|REFERENCES|EXECUTE|SEQUENCE|TYPE|GRANT OPTION|PUBLIC/);
  assert.throws(()=>tupadReadonlyGrantSql("postgres","postgres"));assert.throws(()=>tupadReadonlyGrantSql(target.runtimeRole,"postgres;DROP"));
});
test("default disabled and explicit read-only preparation cannot activate a page or connection",()=>{
  assert.deepEqual(prepareTupadReadonlyActivation({},target),{state:"disabled"});
  assert.deepEqual(prepareTupadReadonlyActivation({...env,TUPAD_PERSISTENCE_MODE:"disabled"},target),{state:"disabled"});
  const result=prepareTupadReadonlyActivation(env,target);assert.equal(result.state,"catalog_verification_required");
  assert.equal(result.activationAuthorized,false);
  for(const mode of ["enabled","write","true",""])assert.throws(()=>prepareTupadReadonlyActivation({...env,TUPAD_PERSISTENCE_MODE:mode},target));
  for(const file of ["src/app/(workspace)/programs/tupad/beneficiaries/page.tsx","src/app/(workspace)/programs/tupad/applicants/page.tsx"]){const source=readFileSync(file,"utf8");assert.match(source,/requirePageAccess/);assert.doesNotMatch(source,/prepareTupadReadonlyActivation|createIsolatedTupadReadonlyReader/);}
});
test("maintenance fallback, wrong target, secrets and missing TLS fail closed offline",()=>{
  for(const extra of [{DATABASE_URL:env.DATABASE_URL.replace(target.username,"postgres.dmxsxayvyvivxvvxvodx")},{DATABASE_SSL_CA:undefined},{DATABASE_MIGRATION_URL:"synthetic-maintenance"},{SUPABASE_SERVICE_ROLE_KEY:"synthetic-privileged"},{NEXT_PUBLIC_SUPABASE_URL:"https://other.supabase.co"}])assert.throws(()=>prepareTupadReadonlyActivation({...env,...extra},target));
  for(const extra of [{systemIdentifier:"7690937582311211358"},{runtimeRole:"postgres"},{runtimeRole:"epeso_tupad_readonly_other"},{host:"other.invalid"},{schema:"public"},{port:5433}])assert.throws(()=>prepareTupadReadonlyActivation(env,{...target,...extra} as TupadReadonlyTarget));
});
test("proposal is NOLOGIN, no credentials or global changes; provider and Auth-writer gaps stay explicit",()=>{
  const plan=tupadReadonlyProvisioningProposal(process.cwd(),target.runtimeRole);
  assert.equal(plan.executionAuthorized,false);assert.equal(plan.migrations.length,6);
  assert.match(plan.prepareSql,/NOLOGIN PASSWORD NULL NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT/);
  assert.doesNotMatch(plan.prepareSql,/TO PUBLIC|FROM PUBLIC|GRANT .*INSERT|LOGIN PASSWORD '/);
  assert.ok(plan.requiredChecks.some(check=>check.includes("auth-writer")));assert.ok(plan.requiredChecks.some(check=>check.includes("pg_net")));
  assert.match(plan.disableSql,/NOLOGIN PASSWORD NULL/);
  assert.throws(()=>tupadReadonlyProvisioningProposal(process.cwd(),"postgres"));
});
test("PUBLIC TEMP plan remains dependency gated and preserves provider CONNECT",()=>{
  const input={database:"postgres",runtimeRole:target.runtimeRole,verifiedTempDependents:["supabase_auth_admin","authenticator"],dependencyOwnershipVerified:true};
  const plan=tupadTempResolutionPlan(input);
  assert.ok(plan.sql.indexOf('GRANT TEMPORARY')<plan.sql.indexOf('REVOKE TEMPORARY'));
  assert.doesNotMatch(plan.sql,/REVOKE CONNECT|GRANT .*TO "epeso_tupad_readonly/);
  assert.throws(()=>tupadTempResolutionPlan({...input,dependencyOwnershipVerified:false}));
  assert.throws(()=>tupadTempResolutionPlan({...input,verifiedTempDependents:[target.runtimeRole]}));
});
