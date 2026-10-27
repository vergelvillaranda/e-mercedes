/** Operation 2 preparation only: fresh network-disabled PG, synthetic users and
 * records, mock verified Auth identity, unchanged hosted/application settings. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import * as foundation from "../../src/db/schema";
import { seedFoundation } from "../../src/db/seed";
import { createT3Disposable } from "./disposable";
import { privateImportMigrationArtifacts } from "../../src/features/tupad/management/private-import-gate";
import { TUPAD_READONLY_RIGHTS, tupadReadonlyGrantSql } from "../../src/features/tupad/management/runtime-privileges";
import { createIsolatedTupadReadonlyReader } from "../../src/features/tupad/management/read-adapter";
import { tupadTempResolutionPlan } from "../../src/features/tupad/management/activation-plan";
import { tupadPeople, tupadRecords } from "../../src/features/tupad/management/schema";
import { TUPAD_SOURCE_BATCHES } from "../../src/features/tupad/management/model";

async function main(){
  assert.equal(process.argv.slice(2).join(" "),"--isolated-tupad-t3");
  for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|^PG/.test(key))delete process.env[key];
  const fixture=await createT3Disposable();
  const {maintenance,runtimeA,runtime,bootstrap,owner}=fixture;
  const quote=(name:string)=>{assert.match(name,/^[a-z][a-z0-9_]+$/);return '"'+name+'"';};
  let passed=0;
  async function scenario(name:string,run:()=>Promise<void>){await run();passed++;console.info(JSON.stringify({scenario:name,result:"passed"}));}
  const deny=async(promise:Promise<unknown>,category="unavailable")=>assert.deepEqual(await promise,{ok:false,error:category});
  try{
    const db=drizzle(maintenance,{schema:foundation,logger:false});
    await maintenance.unsafe("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY)");
    await migrate(db,{migrationsFolder:"drizzle",migrationsSchema:"drizzle",migrationsTable:"__drizzle_migrations"});
    const artifacts=privateImportMigrationArtifacts(process.cwd());
    await maintenance.begin(async tx=>{for(const artifact of artifacts.slice(2))await tx.unsafe(artifact.sql);
      for(const [i,artifact]of artifacts.slice(2).entries())await tx`INSERT INTO app.tupad_private_migration_ledger(ordinal,file,sha256) VALUES (${i+1},${artifact.file},${artifact.hash})`;});
    await seedFoundation(db);
    const roles=Object.fromEntries((await maintenance`SELECT id,key FROM app.roles`).map(row=>[row.key,row.id]));
    const ids=Object.fromEntries(["SUPER_ADMIN","STAFF","DISABLED","UNASSIGNED"].map(key=>[key,randomUUID()]));
    for(const [key,id]of Object.entries(ids)){
      await maintenance`INSERT INTO auth.users(id) VALUES (${id})`;
      await db.insert(foundation.profiles).values({id,username:"fictional_readonly_"+key.toLowerCase(),fullName:"Fictional Readonly Operator",roleId:roles[key==="SUPER_ADMIN"?"SUPER_ADMIN":"STAFF"],accountStatus:key==="DISABLED"?"DISABLED":"ACTIVE"});
      await db.insert(foundation.userProgramAssignments).values({userId:id,programKey:key==="UNASSIGNED"?"SPES":"TUPAD"});
    }
    const records:{id:string}[]=[];
    for(const category of ["Beneficiaries","Applicants"] as const){
      const [person]=await db.insert(tupadPeople).values({firstName:"Fictional",lastName:category,contact:"SYNTHETIC-CONTACT",birthdate:"1990-01-15",barangay:"Fictional Barangay",createdBy:ids.SUPER_ADMIN}).returning({id:tupadPeople.id});
      const [record]=await db.insert(tupadRecords).values({personId:person.id,batchId:TUPAD_SOURCE_BATCHES[0].id,year:2026,category,participationKind:"MANUAL_ENTRY",workflowStatus:"Pending",applicationDecision:category==="Applicants"?"Pending Review":null,submissionId:randomUUID(),tupadId:"SYNTHETIC-"+category,totalAmount:"0.01",validationDisposition:"valid",createdBy:ids.SUPER_ADMIN,updatedBy:ids.SUPER_ADMIN}).returning({id:tupadRecords.id});records.push(record);
    }
    await maintenance.unsafe(tupadReadonlyGrantSql(runtime,fixture.database));
    const target={kind:"disposable" as const,database:fixture.database,role:runtime,socket:fixture.socket};
    const reader=(actor="SUPER_ADMIN",client=runtimeA)=>createIsolatedTupadReadonlyReader({client,target,root:process.cwd(),getVerifiedUser:async()=>({id:ids[actor]??randomUUID()})});
    const counts=async()=>JSON.stringify((await maintenance`SELECT (SELECT count(*) FROM app.tupad_people)::int AS people,(SELECT count(*) FROM app.tupad_records)::int AS records,(SELECT count(*) FROM app.audit_logs)::int AS audit`)[0]);

    await scenario("exact SELECT-only grants permit authorized list/detail without enum or sequence rights",async()=>{
      const before=await counts(),list=await reader().list({directory:"Beneficiaries",search:"fictional"});
      assert.ok(list.ok);assert.equal(list.data.total,1);assert.ok(!("contact" in list.data.rows[0]));
      const detail=await reader().get({id:records[1].id,directory:"Applicants"});assert.ok(detail.ok);
      assert.equal(detail.data.totalAmount,"0.01");assert.equal(detail.data.birthdate,"1990-01-15");assert.equal(detail.data.sourceFile,null);assert.equal(detail.data.paymentStatus,null);
      assert.equal(await counts(),before);
      assert.deepEqual((await maintenance`SELECT has_type_privilege(${runtime},'app.tupad_status','USAGE') AS enum_usage,has_database_privilege(${runtime},current_database(),'CREATE,TEMP') AS ddl`)[0],{enum_usage:false,ddl:false});
    });
    await scenario("runtime has no writes, audit/Auth/import access, ownership, DDL or TEMP",async()=>{
      for(const query of ["INSERT INTO app.tupad_people(first_name,created_by) VALUES ('Synthetic',gen_random_uuid())","UPDATE app.tupad_records SET workflow_status='Pending'","DELETE FROM app.tupad_records","TRUNCATE app.tupad_records","UPDATE app.profiles SET last_login_at=now()","INSERT INTO app.audit_logs(id) VALUES (gen_random_uuid())","SELECT * FROM auth.users","SELECT * FROM app.tupad_private_import_rows","SELECT * FROM drizzle.__drizzle_migrations","CREATE TABLE app.forbidden(id int)","CREATE TEMP TABLE forbidden(id int)","SELECT submission_id FROM app.tupad_records"]){
        await assert.rejects(runtimeA.begin(tx=>tx.unsafe(query)),{code:"42501"});
      }
      assert.deepEqual((await maintenance`SELECT pg_get_userbyid(nspowner) AS owner FROM pg_namespace WHERE nspname='app'`)[0],{owner});
    });
    await scenario("ACTIVE account, actual grants and TUPAD assignments enforce denied responses without counts",async()=>{
      const staff=await reader("STAFF").list({directory:"Applicants"});assert.ok(staff.ok);
      for(const actor of ["DISABLED","UNASSIGNED","MISSING"])await deny(reader(actor).list({directory:"Applicants"}),"denied");
      const [permission]=await maintenance`SELECT id FROM app.permissions WHERE key='tupad.view'`;
      await maintenance`DELETE FROM app.role_permissions WHERE role_id=${roles.STAFF} AND permission_id=${permission.id}`;
      try{await deny(reader("STAFF").get({id:records[0].id,directory:"Beneficiaries"}),"denied");}
      finally{await maintenance`INSERT INTO app.role_permissions(role_id,permission_id) VALUES (${roles.STAFF},${permission.id})`;}
    });
    await scenario("PUBLIC column and table grants fail the exact effective catalog",async()=>{
      for(const [grant,revoke]of [
        ["GRANT SELECT(submission_id) ON app.tupad_records TO PUBLIC","REVOKE SELECT(submission_id) ON app.tupad_records FROM PUBLIC"],
        ["GRANT SELECT ON app.tupad_import_runs TO PUBLIC","REVOKE SELECT ON app.tupad_import_runs FROM PUBLIC"],
      ]){await maintenance.unsafe(grant);try{await deny(reader().list({directory:"Beneficiaries"}));}finally{await maintenance.unsafe(revoke);}}
    });
    await scenario("NOINHERIT and direct TEMP revoke cannot subtract PUBLIC TEMP; per-role read-only defaults are not a boundary",async()=>{
      await maintenance.unsafe(`GRANT TEMPORARY ON DATABASE ${quote(fixture.database)} TO PUBLIC; REVOKE TEMPORARY ON DATABASE ${quote(fixture.database)} FROM ${quote(runtime)}`);
      try{
        assert.equal((await maintenance`SELECT has_database_privilege(${runtime},current_database(),'TEMP') AS inherited`)[0].inherited,true);
        await runtimeA.begin(async tx=>{await tx.unsafe("SET LOCAL default_transaction_read_only='off'; CREATE TEMP TABLE synthetic_public_temp(id int)");});
        await deny(reader().list({directory:"Applicants"}));
      }finally{await maintenance.unsafe(`REVOKE TEMPORARY ON DATABASE ${quote(fixture.database)} FROM PUBLIC`);await runtimeA.unsafe("DROP TABLE IF EXISTS pg_temp.synthetic_public_temp");}
    });
    await scenario("any membership or DDL on another connectable database blocks read-only runtime",async()=>{
      const parent="readonly_parent_"+runtime.slice(-10);
      await bootstrap.unsafe(`CREATE ROLE ${quote(parent)} NOLOGIN; GRANT ${quote(parent)} TO ${quote(runtime)}`);
      try{await deny(reader().list({directory:"Applicants"}));}finally{await bootstrap.unsafe(`REVOKE ${quote(parent)} FROM ${quote(runtime)}`);}
      await bootstrap.unsafe(`GRANT CONNECT,TEMPORARY ON DATABASE postgres TO ${quote(runtime)}`);
      try{await deny(reader().list({directory:"Applicants"}));}finally{await bootstrap.unsafe(`REVOKE CONNECT,TEMPORARY ON DATABASE postgres FROM ${quote(runtime)}`);}
    });
    await scenario("dependency-approved TEMP-only proposal preserves provider rights/CONNECT; rollback closes runtime gate",async()=>{
      const service="readonly_service_"+runtime.slice(-10);
      await bootstrap.unsafe(`CREATE ROLE ${quote(service)} NOLOGIN`);
      await maintenance.unsafe(`GRANT CONNECT,TEMPORARY ON DATABASE ${quote(fixture.database)} TO PUBLIC`);
      const proposal=tupadTempResolutionPlan({database:fixture.database,runtimeRole:runtime,verifiedTempDependents:[service,"authenticator"],dependencyOwnershipVerified:true});
      await maintenance.begin(tx=>tx.unsafe(proposal.sql));
      const [effective]=await maintenance`SELECT has_database_privilege(${runtime},current_database(),'TEMP') AS runtime_temp,has_database_privilege(${runtime},current_database(),'CONNECT') AS runtime_connect,has_database_privilege(${service},current_database(),'TEMP') AS service_temp,has_database_privilege('authenticator',current_database(),'TEMP') AS api_temp`;
      assert.deepEqual(effective,{runtime_temp:false,runtime_connect:true,service_temp:true,api_temp:true});
      assert.ok((await reader().list({directory:"Beneficiaries"})).ok);
      // Restore precisely this synthetic scenario's reviewed ACL, not DROP OWNED.
      await maintenance.unsafe(`GRANT TEMPORARY ON DATABASE ${quote(fixture.database)} TO PUBLIC; REVOKE TEMPORARY ON DATABASE ${quote(fixture.database)} FROM ${quote(service)},authenticator`);
      await deny(reader().list({directory:"Beneficiaries"}));
      await maintenance.unsafe(`REVOKE CONNECT,TEMPORARY ON DATABASE ${quote(fixture.database)} FROM PUBLIC`);
    });
    await scenario("PUBLIC function access, missing required columns and privileged fallback all fail closed",async()=>{
      await maintenance.unsafe("CREATE FUNCTION app.synthetic_provider_function() RETURNS int LANGUAGE sql AS 'SELECT 1'; GRANT EXECUTE ON FUNCTION app.synthetic_provider_function() TO PUBLIC");
      try{await deny(reader().list({directory:"Applicants"}));}finally{await maintenance.unsafe("DROP FUNCTION app.synthetic_provider_function()");}
      await maintenance.unsafe(`REVOKE SELECT(contact) ON app.tupad_people FROM ${quote(runtime)}`);
      try{await deny(reader().list({directory:"Applicants"}));}finally{await maintenance.unsafe(`GRANT SELECT(contact) ON app.tupad_people TO ${quote(runtime)}`);}
      await deny(reader("SUPER_ADMIN",maintenance).list({directory:"Applicants"}));
      assert.ok((await reader().list({directory:"Applicants"})).ok);
      assert.equal(Object.keys(TUPAD_READONLY_RIGHTS).length,9);
    });
    console.info(JSON.stringify({sqlScenariosPassed:passed,sqlScenariosFailed:0,hostedConnections:0,auth:"mocked verified identities; real SQL profiles/RBAC",runtime:"SELECT-only",providerCompatibility:"simulated; hosted approval still required"}));
  }finally{await fixture.cleanup();console.info(JSON.stringify({cleanup:"task-created network-disabled container, volume, image copy and temporary files removed; retained resources unchanged"}));}
}
main().catch(error=>{console.error(JSON.stringify({result:"FAILED",code:/^[A-Z0-9_]{1,40}$/.test(error?.code??"")?error.code:"SANITIZED_ASSERTION_OR_SETUP_FAILURE",automaticHostedFallback:false}));process.exitCode=1;});
