/** Feasibility only: synthetic role experiments in a fresh, network-disabled
 * cluster. Existing application security gates are exercised, NOT changed. */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import * as foundation from "../../src/db/schema";
import { seedFoundation } from "../../src/db/seed";
import type { DatabaseConnection } from "../../src/db/connection";
import { recordSecurityEvent } from "../../src/lib/auth/audit";
import { createT3Disposable } from "./disposable";
import { privateImportMigrationArtifacts } from "../../src/features/tupad/management/private-import-gate";
import { tupadReadonlyGrantSql, TUPAD_READONLY_RIGHTS } from "../../src/features/tupad/management/runtime-privileges";
import { createIsolatedTupadReadonlyReader } from "../../src/features/tupad/management/read-adapter";
import { managedContext } from "../../src/features/tupad/management/service";
import { createTupadReadRepository } from "../../src/features/tupad/management/read-repository";
import { tupadListQuery } from "../../src/features/tupad/management/read-model";
import { tupadPeople, tupadRecords } from "../../src/features/tupad/management/schema";
import { TUPAD_SOURCE_BATCHES } from "../../src/features/tupad/management/model";
import { FOUNDATION_RIGHTS } from "../../src/db/integration/candidates";

async function main(){
  assert.equal(process.argv.slice(2).join(" "),"--isolated-tupad-t3");
  for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|^PG/.test(key))delete process.env[key];
  Object.assign(process.env,{NODE_ENV:"test"});
  const fixture=await createT3Disposable(),extraClients:postgres.Sql[]=[];
  const {maintenance,bootstrap,runtimeA,runtime}=fixture,suffix=runtime.slice(-10);
  const group="t3_runtime_group_"+suffix,writer="audit_login_"+suffix,delegate="delegate_"+suffix;
  const password=randomBytes(32).toString("hex"),groupPassword=randomBytes(32).toString("hex");
  const quote=(s:string)=>{assert.match(s,/^[a-z][a-z0-9_]+$/);return '"'+s+'"';};
  const singleton=globalThis as typeof globalThis&{ePesoDatabase?:DatabaseConnection};
  const previousSingleton=singleton.ePesoDatabase;
  let passed=0,failed=0;
  async function scenario(name:string,run:()=>Promise<void>){try{await run();passed++;console.info(JSON.stringify({scenario:name,result:"passed"}));}catch(error){failed++;throw error;}}
  const rejectSql=(client:postgres.Sql,sql:string)=>assert.rejects(client.begin(tx=>tx.unsafe(sql)),{code:"42501"});
  function connect(role:string,secret:string){
    const client=postgres({host:fixture.socket,database:fixture.database,username:role,password:secret,ssl:false,prepare:false,
      max:1,connect_timeout:3,idle_timeout:5,debug:false,onnotice(){},connection:{application_name:"epeso-feasibility-synthetic",statement_timeout:10000}});
    extraClients.push(client);return client;
  }
  try{
    const db=drizzle(maintenance,{schema:foundation,logger:false});
    await maintenance.unsafe("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY)");
    await migrate(db,{migrationsFolder:"drizzle",migrationsSchema:"drizzle",migrationsTable:"__drizzle_migrations"});
    const artifacts=privateImportMigrationArtifacts(process.cwd());
    await maintenance.begin(async tx=>{for(const a of artifacts.slice(2))await tx.unsafe(a.sql);
      for(const [i,a]of artifacts.slice(2).entries())await tx`INSERT INTO app.tupad_private_migration_ledger(ordinal,file,sha256) VALUES (${i+1},${a.file},${a.hash})`;});
    await seedFoundation(db);
    const roles=Object.fromEntries((await maintenance`SELECT id,key FROM app.roles`).map(r=>[r.key,r.id]));
    const ids=Object.fromEntries(["SUPER_ADMIN","STAFF","DISABLED","UNASSIGNED"].map(key=>[key,randomUUID()]));
    for(const [key,id]of Object.entries(ids)){
      await maintenance`INSERT INTO auth.users(id) VALUES (${id})`;
      await db.insert(foundation.profiles).values({id,fullName:"Fictional Feasibility Operator",username:"synthetic_feasibility_"+key.toLowerCase(),roleId:roles[key==="SUPER_ADMIN"?"SUPER_ADMIN":"STAFF"],accountStatus:key==="DISABLED"?"DISABLED":"ACTIVE"});
      if(key!=="UNASSIGNED")await db.insert(foundation.userProgramAssignments).values({userId:id,programKey:"TUPAD"});
    }
    const [person]=await db.insert(tupadPeople).values({firstName:"Fictional",lastName:"Private Record",contact:"SYNTHETIC-CONTACT",createdBy:ids.SUPER_ADMIN}).returning({id:tupadPeople.id});
    await db.insert(tupadRecords).values({personId:person.id,batchId:TUPAD_SOURCE_BATCHES[0].id,year:2026,category:"Applicants",participationKind:"MANUAL_ENTRY",workflowStatus:"Pending",applicationDecision:"Pending Review",submissionId:randomUUID(),validationDisposition:"valid",createdBy:ids.SUPER_ADMIN,updatedBy:ids.SUPER_ADMIN});
    await bootstrap.unsafe(`CREATE ROLE ${quote(group)} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '${groupPassword}'; CREATE ROLE ${quote(writer)} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '${password}'; CREATE ROLE ${quote(delegate)} NOLOGIN`);
    await maintenance.unsafe(tupadReadonlyGrantSql(group,fixture.database));
    await bootstrap.unsafe(`GRANT ${quote(group)} TO ${quote(runtime)} WITH ADMIN FALSE, INHERIT TRUE, SET FALSE`);
    const runtimeDb=drizzle(runtimeA,{schema:foundation,logger:false});
    // Actual repository/authorization queries, not an activation-gate bypass:
    // this helper is test-local, never exported or bound to an application page.
    const scopedRead=(actor:string)=>runtimeDb.transaction(async tx=>{await managedContext(tx,ids[actor],{lockProfile:false});return createTupadReadRepository(tx).list(tupadListQuery.parse({directory:"Applicants"}));},{accessMode:"read only"});
    const target={kind:"disposable" as const,database:fixture.database,role:runtime,socket:fixture.socket};
    const guarded=()=>createIsolatedTupadReadonlyReader({client:runtimeA,target,root:process.cwd(),getVerifiedUser:async()=>({id:ids.SUPER_ADMIN})}).list({directory:"Applicants"});

    await scenario("NOLOGIN group refuses authentication; explicit INHERIT TRUE supplies SELECT while SET and ADMIN are denied",async()=>{
      const bad=connect(group,groupPassword);await assert.rejects(bad`SELECT 1`,{code:"28000"});await bad.end({timeout:1});
      await bootstrap.unsafe(`ALTER ROLE ${quote(group)} PASSWORD NULL`);
      const [membership]=await maintenance`SELECT admin_option,inherit_option,set_option FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=${runtime}) AND roleid=(SELECT oid FROM pg_roles WHERE rolname=${group})`;
      assert.deepEqual(membership,{admin_option:false,inherit_option:true,set_option:false});
      assert.equal((await scopedRead("SUPER_ADMIN")).total,1);
      await rejectSql(runtimeA,`SET LOCAL ROLE ${quote(group)}`);
      await rejectSql(runtimeA,`GRANT ${quote(group)} TO ${quote(delegate)}`);
      const [flags]=await maintenance`SELECT rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit AS elevated FROM pg_roles WHERE rolname=${runtime}`;assert.equal(flags.elevated,false);
    });
    await scenario("membership INHERIT, SET and ADMIN independently control real access and delegation",async()=>{
      await bootstrap.unsafe(`GRANT ${quote(group)} TO ${quote(runtime)} WITH INHERIT FALSE`);
      await rejectSql(runtimeA,"SELECT id FROM app.tupad_records");
      await bootstrap.unsafe(`GRANT ${quote(group)} TO ${quote(runtime)} WITH INHERIT TRUE, SET TRUE`);
      await runtimeA.begin(async tx=>{await tx.unsafe(`SET LOCAL ROLE ${quote(group)}`);const [row]=await tx`SELECT current_user AS role,session_user AS login`;assert.equal(row.role,group);assert.equal(row.login,runtime);});
      await bootstrap.unsafe(`GRANT ${quote(group)} TO ${quote(runtime)} WITH SET FALSE, ADMIN TRUE`);
      await runtimeA.unsafe(`GRANT ${quote(group)} TO ${quote(delegate)} WITH ADMIN FALSE, INHERIT FALSE, SET FALSE`);
      await bootstrap.unsafe(`REVOKE ${quote(group)} FROM ${quote(delegate)}; GRANT ${quote(group)} TO ${quote(runtime)} WITH ADMIN FALSE`);
    });
    await scenario("unchanged strict gate rejects the new membership; no security exception is silently introduced",async()=>{
      await assert.doesNotReject(maintenance.unsafe(tupadReadonlyGrantSql(runtime,fixture.database)));
      assert.deepEqual(await guarded(),{ok:false,error:"unavailable"});
      await bootstrap.unsafe(`REVOKE ${quote(group)} FROM ${quote(runtime)}`);
      assert.equal((await guarded()).ok,true);
      await bootstrap.unsafe(`GRANT ${quote(group)} TO ${quote(runtime)} WITH ADMIN FALSE, INHERIT TRUE, SET FALSE`);
      for(const [table,rights]of Object.entries(TUPAD_READONLY_RIGHTS))await maintenance.unsafe(`REVOKE SELECT (${rights.select!.map(quote).join(',')}) ON ${table.split('.').map(quote).join('.')} FROM ${quote(runtime)}`);
      await maintenance.unsafe(`REVOKE USAGE ON SCHEMA app FROM ${quote(runtime)}`);
    });
    await scenario("group cannot have elevated ancestors: nested read-all privilege defeats column isolation despite login NOINHERIT",async()=>{
      assert.equal((await maintenance`SELECT has_table_privilege(${runtime},'app.audit_logs','SELECT') AS allowed`)[0].allowed,false);
      await bootstrap.unsafe(`GRANT pg_read_all_data TO ${quote(group)} WITH ADMIN FALSE, INHERIT TRUE, SET FALSE`);
      try{assert.equal((await maintenance`SELECT has_table_privilege(${runtime},'app.audit_logs','SELECT') AS allowed`)[0].allowed,true);}
      finally{await bootstrap.unsafe(`REVOKE pg_read_all_data FROM ${quote(group)}`);}
      await rejectSql(runtimeA,`SET LOCAL ROLE ${quote(fixture.owner)}`);
      await rejectSql(runtimeA,"CREATE ROLE forbidden_elevation");
    });
    await scenario("private schemas/columns and server RBAC protect normal requests, not stolen shared reader credentials",async()=>{
      assert.equal((await scopedRead("STAFF")).total,1);
      for(const actor of ["DISABLED","UNASSIGNED"])await assert.rejects(scopedRead(actor));
      await rejectSql(runtimeA,"SELECT * FROM auth.users");await rejectSql(runtimeA,"SELECT * FROM app.tupad_private_import_rows");
      for(const role of ["anon","authenticated","service_role","authenticator"])assert.equal((await maintenance`SELECT has_schema_privilege(${role},'app','USAGE') AS allowed`)[0].allowed,false);
      // DB identity is shared by the server, not by employee session. Its holder
      // can query its permitted columns without invoking application RBAC.
      assert.equal((await runtimeA`SELECT count(contact)::int AS n FROM app.tupad_people`)[0].n,1);
    });
    await scenario("PUBLIC ACL exposure differs from usable schema access; owner cannot remove provider-owned grants",async()=>{
      // bootstrap's existing connection targets the separate postgres database;
      // provider objects must be created by its role in THIS fixture database.
      const providerOwner=connect("postgres","");
      await providerOwner.unsafe("CREATE SCHEMA provider_fixture; CREATE TABLE provider_fixture.synthetic_cache(id int); INSERT INTO provider_fixture.synthetic_cache VALUES (1); GRANT SELECT ON provider_fixture.synthetic_cache TO PUBLIC; CREATE FUNCTION provider_fixture.synthetic_api() RETURNS int LANGUAGE sql AS 'SELECT 1'; GRANT EXECUTE ON FUNCTION provider_fixture.synthetic_api() TO PUBLIC");
      // Permit this fixture's maintenance user to resolve function names for
      // inspection, without transferring ownership or grant authority.
      await providerOwner.unsafe(`GRANT USAGE ON SCHEMA provider_fixture TO ${quote(fixture.owner)}`);
      assert.equal((await maintenance`SELECT has_function_privilege(${runtime},'provider_fixture.synthetic_api()','EXECUTE') AS allowed`)[0].allowed,true);
      await rejectSql(runtimeA,"SELECT provider_fixture.synthetic_api()");
      await rejectSql(runtimeA,"SELECT id FROM provider_fixture.synthetic_cache");
      // A successful command/no exception does NOT prove an owner-mismatched
      // REVOKE took effect. Suppressed notices are checked through effective ACL.
      try{await maintenance.unsafe("REVOKE EXECUTE ON FUNCTION provider_fixture.synthetic_api() FROM PUBLIC");}
      catch(error){assert.equal((error as {code?:string}).code,"42501");}
      assert.equal((await maintenance`SELECT has_function_privilege(${runtime},'provider_fixture.synthetic_api()','EXECUTE') AS allowed`)[0].allowed,true);
      await providerOwner.unsafe("GRANT USAGE ON SCHEMA provider_fixture TO PUBLIC");
      assert.equal((await runtimeA`SELECT provider_fixture.synthetic_api() AS n`)[0].n,1);
      assert.equal((await runtimeA`SELECT count(*)::int AS n FROM provider_fixture.synthetic_cache`)[0].n,1);
      await providerOwner.unsafe("REVOKE USAGE ON SCHEMA provider_fixture FROM PUBLIC");
    });
    await scenario("PUBLIC TEMP and native large objects survive read-only table grants; no personal data or permanent writes used",async()=>{
      await maintenance.unsafe(`GRANT TEMPORARY ON DATABASE ${quote(fixture.database)} TO PUBLIC; REVOKE TEMPORARY ON DATABASE ${quote(fixture.database)} FROM ${quote(runtime)}`);
      try{await runtimeA.begin(async tx=>{await tx.unsafe("CREATE TEMP TABLE synthetic_temp(id int)");});}
      finally{await runtimeA.unsafe("DROP TABLE IF EXISTS pg_temp.synthetic_temp");await maintenance.unsafe(`REVOKE TEMPORARY ON DATABASE ${quote(fixture.database)} FROM PUBLIC`);}
      let oid=0;
      const rollbackSentinel=new Error("SYNTHETIC_ROLLBACK");
      await assert.rejects(runtimeA.begin(async tx=>{oid=Number((await tx`SELECT lo_create(0) AS oid`)[0].oid);assert.ok(oid>0);throw rollbackSentinel;}),rollbackSentinel);
      assert.equal((await maintenance`SELECT count(*)::int AS n FROM pg_largeobject_metadata WHERE oid=${oid}`)[0].n,0);
    });

    // Separate auth/audit credential, no group memberships and no TUPAD grants.
    await maintenance.unsafe(`GRANT CONNECT ON DATABASE ${quote(fixture.database)} TO ${quote(writer)}; GRANT USAGE ON SCHEMA app TO ${quote(writer)}; GRANT SELECT(id,account_status), UPDATE(last_login_at) ON app.profiles TO ${quote(writer)}; GRANT INSERT (${FOUNDATION_RIGHTS.audit_logs.insert!.map(quote).join(',')}) ON app.audit_logs TO ${quote(writer)}`);
    const auditClient=connect(writer,password),auditDb=drizzle(auditClient,{schema:foundation,logger:false});
    singleton.ePesoDatabase={client:auditClient,db:auditDb};
    const auditCount=async()=>Number((await maintenance`SELECT count(*)::int AS n FROM app.audit_logs`)[0].n);
    await scenario("actual existing auth helper executes LOGIN/LOGOUT atomically through minimal audit-writer credential",async()=>{
      const before=await auditCount();await recordSecurityEvent(ids.STAFF,"LOGIN");await recordSecurityEvent(ids.STAFF,"LOGOUT");
      assert.equal(await auditCount(),before+2);
      assert.ok((await maintenance`SELECT last_login_at FROM app.profiles WHERE id=${ids.STAFF}`)[0].last_login_at);
      await assert.rejects(recordSecurityEvent(ids.DISABLED,"LOGIN"));assert.equal(await auditCount(),before+2);
      await recordSecurityEvent(ids.DISABLED,"LOGOUT");assert.equal(await auditCount(),before+3);
      await assert.rejects(recordSecurityEvent(randomUUID(),"LOGIN"));
    });
    await scenario("auth-writer cannot access TUPAD or modify roles/status/audit history; read credential cannot write auth events",async()=>{
      for(const statement of ["SELECT id FROM app.tupad_records","UPDATE app.tupad_records SET workflow_status='Pending'","INSERT INTO app.tupad_people(first_name) VALUES ('Fictional')","UPDATE app.profiles SET role_id=gen_random_uuid()","UPDATE app.profiles SET account_status='ACTIVE'","SELECT * FROM app.audit_logs","DELETE FROM app.audit_logs","SELECT * FROM auth.users"] )await rejectSql(auditClient,statement);
      await rejectSql(runtimeA,"UPDATE app.profiles SET last_login_at=now()");
      await rejectSql(runtimeA,"INSERT INTO app.audit_logs(actor_kind) VALUES ('SYSTEM')");
      assert.equal((await maintenance`SELECT count(*)::int AS n FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=${writer})`)[0].n,0);
    });
    await scenario("actual auth transaction rolls back last_login_at when audit INSERT fails",async()=>{
      await maintenance`UPDATE app.profiles SET last_login_at=NULL WHERE id=${ids.STAFF}`;const before=await auditCount();
      await maintenance.unsafe(`REVOKE INSERT (${FOUNDATION_RIGHTS.audit_logs.insert!.map(quote).join(',')}) ON app.audit_logs FROM ${quote(writer)}`);
      try{await assert.rejects(recordSecurityEvent(ids.STAFF,"LOGIN"));assert.equal(await auditCount(),before);assert.equal((await maintenance`SELECT last_login_at FROM app.profiles WHERE id=${ids.STAFF}`)[0].last_login_at,null);}
      finally{await maintenance.unsafe(`GRANT INSERT (${FOUNDATION_RIGHTS.audit_logs.insert!.map(quote).join(',')}) ON app.audit_logs TO ${quote(writer)}`);}
    });
    console.info(JSON.stringify({sqlScenariosPassed:passed,sqlScenariosFailed:failed,hostedConnections:0,authentication:"synthetic verified IDs; actual application audit helper and SQL, NOT Supabase sign-in",existingGates:"unchanged; membership still rejected",residuals:"PUBLIC capabilities and shared DB credential bypass of application RBAC demonstrated"}));
  }finally{
    if(previousSingleton)singleton.ePesoDatabase=previousSingleton;else delete singleton.ePesoDatabase;
    await Promise.allSettled(extraClients.map(client=>client.end({timeout:1})));
    await fixture.cleanup();console.info(JSON.stringify({cleanup:"only task-created network-disabled resources removed; hosted and retained resources unchanged"}));
  }
}
main().catch(error=>{console.error(JSON.stringify({result:"FAILED",code:/^[A-Z0-9_]{1,40}$/.test(error?.code??"")?error.code:"SANITIZED_ASSERTION_OR_SETUP_FAILURE"}));process.exitCode=1;});
