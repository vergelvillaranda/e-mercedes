/** Local-only contract verification. Never loads hosted environment or imports
 * original workbooks. Synthetic provider objects are NOT Supabase coverage. */
import assert from "node:assert/strict";
import { randomBytes,randomUUID } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import * as foundation from "../../src/db/schema";
import { seedFoundation } from "../../src/db/seed";
import { createT3Disposable } from "./disposable";
import { privateImportMigrationArtifacts } from "../../src/features/tupad/management/private-import-gate";
import { BOUNDED_TUPAD_ROLES as R, inspectPublicExceptionCandidates,publicExceptionDigest,verifyIsolatedBoundedCatalog,assertIsolatedBoundedClient,TUPAD_AUTH_AUDIT_RIGHTS } from "../../src/features/tupad/management/bounded-runtime-gate";
import { createIsolatedContractTupadReader,createIsolatedTupadReadonlyReader } from "../../src/features/tupad/management/read-adapter";
import { tupadReadonlyGrantSql } from "../../src/features/tupad/management/runtime-privileges";
import { tupadPeople,tupadRecords } from "../../src/features/tupad/management/schema";
import { TUPAD_SOURCE_BATCHES } from "../../src/features/tupad/management/model";
import { recordSecurityEvent } from "../../src/lib/auth/audit";
import type { DatabaseConnection } from "../../src/db/connection";

async function main(){
  assert.equal(process.argv.slice(2).join(" "),"--isolated-tupad-t3");
  for(const k of Object.keys(process.env))if(/DATABASE|SUPABASE|^PG/.test(k))delete process.env[k];
  Object.assign(process.env,{NODE_ENV:"test"});
  const fixture=await createT3Disposable(),clients:postgres.Sql[]=[];
  const {maintenance,bootstrap}=fixture;
  const quote=(s:string)=>{assert.match(s,/^[a-z][a-z0-9_]+$/);return '"'+s+'"';};
  let passed=0,current="setup";
  async function scenario(name:string,run:()=>Promise<void>){current=name;await run();passed++;console.info(JSON.stringify({scenario:name,result:"passed"}));}
  const singleton=globalThis as typeof globalThis&{ePesoDatabase?:DatabaseConnection},previous=singleton.ePesoDatabase;
  function connect(role:string,password:string){const client=postgres({host:fixture.socket,database:fixture.database,username:role,password,ssl:false,prepare:false,max:1,connect_timeout:3,idle_timeout:5,debug:false,onnotice(){},connection:{statement_timeout:15000,application_name:"epeso-contract-synthetic"}});clients.push(client);return client;}
  const [readSecret,auditSecret]=[randomBytes(32).toString("hex"),randomBytes(32).toString("hex")];
  try{
    const db=drizzle(maintenance,{schema:foundation,logger:false});
    await maintenance.unsafe("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY)");
    await migrate(db,{migrationsFolder:"drizzle",migrationsSchema:"drizzle",migrationsTable:"__drizzle_migrations"});
    for(const a of privateImportMigrationArtifacts(process.cwd()).slice(2))await maintenance.begin(tx=>tx.unsafe(a.sql));
    await seedFoundation(db);
    const roles=Object.fromEntries((await maintenance`SELECT id,key FROM app.roles`).map(r=>[r.key,r.id]));
    const ids=Object.fromEntries(["SUPER_ADMIN","STAFF","DISABLED","UNASSIGNED"].map(key=>[key,randomUUID()]));
    for(const [key,id]of Object.entries(ids)){
      await maintenance`INSERT INTO auth.users(id) VALUES (${id})`;
      await db.insert(foundation.profiles).values({id,fullName:"Fictional Contract Tester",username:"fictional_contract_"+key.toLowerCase(),roleId:roles[key==="SUPER_ADMIN"?"SUPER_ADMIN":"STAFF"],accountStatus:key==="DISABLED"?"DISABLED":"ACTIVE"});
      if(key!=="UNASSIGNED")await db.insert(foundation.userProgramAssignments).values({userId:id,programKey:"TUPAD"});
    }
    const [person]=await db.insert(tupadPeople).values({firstName:"Fictional",lastName:"Contract",contact:"SYNTHETIC-CONTACT",createdBy:ids.SUPER_ADMIN}).returning({id:tupadPeople.id});
    const [record]=await db.insert(tupadRecords).values({personId:person.id,batchId:TUPAD_SOURCE_BATCHES[0].id,year:2026,category:"Applicants",participationKind:"MANUAL_ENTRY",workflowStatus:"Pending",applicationDecision:"Pending Review",submissionId:randomUUID(),validationDisposition:"valid",createdBy:ids.SUPER_ADMIN,updatedBy:ids.SUPER_ADMIN}).returning({id:tupadRecords.id});
    await bootstrap.unsafe(`CREATE ROLE ${quote(R.group)} NOLOGIN NOINHERIT; CREATE ROLE ${quote(R.login)} LOGIN NOINHERIT PASSWORD '${readSecret}'; CREATE ROLE ${quote(R.audit)} LOGIN NOINHERIT PASSWORD '${auditSecret}'; GRANT ${quote(R.group)} TO ${quote(R.login)} WITH INHERIT TRUE, ADMIN FALSE, SET FALSE`);
    await maintenance.unsafe(tupadReadonlyGrantSql(R.group,fixture.database));
    await maintenance.unsafe(`GRANT CONNECT ON DATABASE ${quote(fixture.database)} TO ${quote(R.login)},${quote(R.audit)}; GRANT USAGE ON SCHEMA app TO ${quote(R.audit)}`);
    for(const [table,rights]of Object.entries(TUPAD_AUTH_AUDIT_RIGHTS))for(const [right,cols]of Object.entries(rights))await maintenance.unsafe(`GRANT ${right.toUpperCase()} (${cols.map(quote).join(',')}) ON ${table.split('.').map(quote).join('.')} TO ${quote(R.audit)}`);
    const provider=connect("postgres","");
    await provider.unsafe("CREATE SCHEMA provider_fixture; CREATE EXTENSION pg_stat_statements WITH SCHEMA provider_fixture; CREATE FUNCTION provider_fixture.synthetic_probe() RETURNS int LANGUAGE sql AS 'SELECT 1'; CREATE TABLE provider_fixture.synthetic_cache(id int); ALTER EXTENSION pg_stat_statements ADD TABLE provider_fixture.synthetic_cache; GRANT SELECT ON provider_fixture.synthetic_cache TO PUBLIC");
    // Review ONLY this known synthetic baseline, never auto-refresh it on drift.
    const manifest=await drizzle(provider,{schema:foundation,logger:false}).transaction(tx=>inspectPublicExceptionCandidates(tx),{accessMode:"read only"});
    assert.ok(manifest.entries.some(e=>e.kind==='native_large_object'));
    assert.ok(manifest.entries.some(e=>e.kind==='relation'&&e.extension==='pg_stat_statements'));
    assert.ok(manifest.entries.every(e=>['pg_catalog','provider_fixture'].includes(e.schema)));
    const approval={manifest,sha256:publicExceptionDigest(manifest)};
    const read=connect(R.login,readSecret),audit=connect(R.audit,auditSecret);
    const target={kind:"disposable" as const,database:fixture.database,role:R.login,socket:fixture.socket};
    const reader=(actor="SUPER_ADMIN")=>createIsolatedContractTupadReader({client:read,target,root:process.cwd(),approval,getVerifiedUser:async()=>({id:ids[actor]??randomUUID()})});
    const pass=async()=>{const result=await reader().list({directory:"Applicants"});assert.ok(result.ok);assert.equal(result.data.total,1);};
    const fail=async()=>assert.deepEqual(await reader().list({directory:"Applicants"}),{ok:false,error:"unavailable"});
    const mutate=async(name:string,change:()=>Promise<unknown>,undo:()=>Promise<unknown>)=>scenario(name,async()=>{await change();try{await fail();}finally{await undo();}await pass();});
    const deniedSql=async(client:postgres.Sql,query:string)=>assert.rejects(client.begin(tx=>tx.unsafe(query)),{code:"42501"});

    await scenario("exact reviewed membership, native fingerprints and inaccessible extension exceptions permit real list/detail reads",async()=>{
      await pass();const detail=await reader().get({id:record.id,directory:"Applicants"});assert.ok(detail.ok);assert.equal(detail.data.contact,"SYNTHETIC-CONTACT");
      const staff=await reader("STAFF").list({directory:"Applicants"});assert.ok(staff.ok);
      for(const actor of ['DISABLED','UNASSIGNED','MISSING'])assert.deepEqual(await reader(actor).list({directory:"Applicants"}),{ok:false,error:"denied"});
      await deniedSql(read,`SET LOCAL ROLE ${quote(R.group)}`);await deniedSql(read,`GRANT ${quote(R.group)} TO ${quote(fixture.runtime)}`);
      await deniedSql(read,"SELECT provider_fixture.synthetic_probe()");await deniedSql(read,"SELECT * FROM provider_fixture.synthetic_cache");
    });
    for(const [option,bad,good]of [['ADMIN','TRUE','FALSE'],['INHERIT','FALSE','TRUE'],['SET','TRUE','FALSE']])await mutate(`membership ${option} drift is denied`,()=>bootstrap.unsafe(`GRANT ${quote(R.group)} TO ${quote(R.login)} WITH ${option} ${bad}`),()=>bootstrap.unsafe(`GRANT ${quote(R.group)} TO ${quote(R.login)} WITH ${option} ${good}`));
    await mutate("unreviewed incoming member is denied",()=>bootstrap.unsafe(`GRANT ${quote(R.group)} TO ${quote(fixture.runtime)}`),()=>bootstrap.unsafe(`REVOKE ${quote(R.group)} FROM ${quote(fixture.runtime)}`));
    await mutate("elevated ancestor is denied even when SET is false",()=>bootstrap.unsafe(`GRANT pg_read_all_data TO ${quote(R.group)} WITH INHERIT TRUE, SET FALSE`),()=>bootstrap.unsafe(`REVOKE pg_read_all_data FROM ${quote(R.group)}`));
    await mutate("BYPASSRLS role flag is denied",()=>bootstrap.unsafe(`ALTER ROLE ${quote(R.login)} BYPASSRLS`),()=>bootstrap.unsafe(`ALTER ROLE ${quote(R.login)} NOBYPASSRLS`));
    await mutate("PUBLIC function ACL fingerprint drift is denied",()=>provider.unsafe(`GRANT EXECUTE ON FUNCTION provider_fixture.synthetic_probe() TO ${quote(R.audit)}`),()=>provider.unsafe(`REVOKE EXECUTE ON FUNCTION provider_fixture.synthetic_probe() FROM ${quote(R.audit)}`));
    await mutate("function definition drift is denied",()=>provider.unsafe("CREATE OR REPLACE FUNCTION provider_fixture.synthetic_probe() RETURNS int LANGUAGE sql AS 'SELECT 2'"),()=>provider.unsafe("CREATE OR REPLACE FUNCTION provider_fixture.synthetic_probe() RETURNS int LANGUAGE sql AS 'SELECT 1'"));
    await mutate("function owner drift is denied",()=>provider.unsafe(`ALTER FUNCTION provider_fixture.synthetic_probe() OWNER TO ${quote(fixture.owner)}`),()=>provider.unsafe("ALTER FUNCTION provider_fixture.synthetic_probe() OWNER TO postgres"));
    await mutate("function signature/name drift is denied",()=>provider.unsafe("ALTER FUNCTION provider_fixture.synthetic_probe() RENAME TO renamed_probe"),()=>provider.unsafe("ALTER FUNCTION provider_fixture.renamed_probe() RENAME TO synthetic_probe"));
    await mutate("schema reachability drift is denied",()=>provider.unsafe(`GRANT USAGE ON SCHEMA provider_fixture TO ${quote(R.group)}`),()=>provider.unsafe(`REVOKE USAGE ON SCHEMA provider_fixture FROM ${quote(R.group)}`));
    await mutate("extension relation definition drift is denied",()=>provider.unsafe("ALTER TABLE provider_fixture.synthetic_cache ADD CONSTRAINT positive_id CHECK(id>0)"),()=>provider.unsafe("ALTER TABLE provider_fixture.synthetic_cache DROP CONSTRAINT positive_id"));
    await mutate("extension relation ACL drift is denied",()=>provider.unsafe(`GRANT SELECT ON provider_fixture.synthetic_cache TO ${quote(R.audit)}`),()=>provider.unsafe(`REVOKE SELECT ON provider_fixture.synthetic_cache FROM ${quote(R.audit)}`));
    const [extension]=await provider`SELECT extversion FROM pg_extension WHERE extname='pg_stat_statements'`;
    await mutate("extension version drift is denied",()=>provider`UPDATE pg_extension SET extversion='synthetic-drift' WHERE extname='pg_stat_statements'`,()=>provider`UPDATE pg_extension SET extversion=${extension.extversion} WHERE extname='pg_stat_statements'`);
    await mutate("unlisted new PUBLIC function is denied",()=>provider.unsafe("CREATE FUNCTION provider_fixture.unreviewed() RETURNS int LANGUAGE sql AS 'SELECT 1'"),()=>provider.unsafe("DROP FUNCTION provider_fixture.unreviewed()"));
    await mutate("PUBLIC TEMP is still denied",()=>maintenance.unsafe(`GRANT TEMPORARY ON DATABASE ${quote(fixture.database)} TO PUBLIC`),()=>maintenance.unsafe(`REVOKE TEMPORARY ON DATABASE ${quote(fixture.database)} FROM PUBLIC`));
    await mutate("unexpected app column and table-wide privileges are denied",()=>maintenance.unsafe(`GRANT SELECT(submission_id), UPDATE(workflow_status) ON app.tupad_records TO ${quote(R.group)}`),()=>maintenance.unsafe(`REVOKE SELECT(submission_id), UPDATE(workflow_status) ON app.tupad_records FROM ${quote(R.group)}`));
    await mutate("extra auth-writer TUPAD permission is denied for both connections",()=>maintenance.unsafe(`GRANT SELECT(id) ON app.tupad_records TO ${quote(R.audit)}`),()=>maintenance.unsafe(`REVOKE SELECT(id) ON app.tupad_records FROM ${quote(R.audit)}`));
    await mutate("unverifiable ownership metadata fails closed",()=>provider.unsafe("REVOKE SELECT ON pg_catalog.pg_largeobject_metadata FROM PUBLIC"),()=>provider.unsafe("GRANT SELECT ON pg_catalog.pg_largeobject_metadata TO PUBLIC"));
    await mutate("runtime-owned schema is detected",()=>provider.unsafe(`CREATE SCHEMA owned_drift AUTHORIZATION ${quote(R.login)}`),()=>provider.unsafe("DROP SCHEMA owned_drift"));
    let oid=0;
    await mutate("runtime-owned large object is detected without relaxing ownership",async()=>{oid=Number((await read`SELECT lo_create(0) AS oid`)[0].oid);},()=>provider`SELECT lo_unlink(${oid})`);
    await scenario("ordinary and audit credentials retain real write denials and actual audit transaction",async()=>{
      const auditTarget={...target,role:R.audit};assertIsolatedBoundedClient(audit,auditTarget,"audit");
      await drizzle(audit,{schema:foundation,logger:false}).transaction(tx=>verifyIsolatedBoundedCatalog(tx,auditTarget,approval,"audit"),{accessMode:"read only"});
      singleton.ePesoDatabase={client:audit,db:drizzle(audit,{schema:foundation,logger:false})};
      await recordSecurityEvent(ids.STAFF,"LOGIN");await recordSecurityEvent(ids.STAFF,"LOGOUT");
      for(const statement of ["UPDATE app.tupad_records SET workflow_status='Pending'","SELECT * FROM app.tupad_records","UPDATE app.profiles SET account_status='ACTIVE'","DELETE FROM app.audit_logs"])await deniedSql(audit,statement);
      for(const statement of ["UPDATE app.profiles SET last_login_at=now()","INSERT INTO app.audit_logs(id) VALUES(gen_random_uuid())","UPDATE app.tupad_records SET workflow_status='Pending'","SELECT * FROM app.tupad_import_review_events","CREATE TEMP TABLE forbidden(id int)"])await deniedSql(read,statement);
      const [count]=await maintenance`SELECT count(*)::int AS n FROM app.audit_logs`;assert.equal(count.n,2);
    });
    await scenario("missing/corrupted manifest never auto-baselines and original strict reader remains closed",async()=>{
      const bad=createIsolatedContractTupadReader({client:read,target,root:process.cwd(),approval:{...approval,sha256:'0'.repeat(64)},getVerifiedUser:async()=>({id:ids.SUPER_ADMIN})});
      assert.deepEqual(await bad.list({directory:"Applicants"}),{ok:false,error:"unavailable"});
      assert.deepEqual(await createIsolatedTupadReadonlyReader({client:read,target,root:process.cwd(),getVerifiedUser:async()=>({id:ids.SUPER_ADMIN})}).list({directory:"Applicants"}),{ok:false,error:"unavailable"});
      assert.equal(manifest.serverVersion,170011);await pass();
    });
    console.info(JSON.stringify({sqlScenariosPassed:passed,sqlScenariosFailed:0,postgresMajor:17,hostedConnections:0,authentication:"mocked identities; real SQL authorization and existing audit helper",hostedManifest:"not created or approved",providerPrerequisites:"unchanged; no hosted activation"}));
  }catch(error){console.error(JSON.stringify({failedScenario:current,code:/^[A-Z0-9_]{1,40}$/.test((error as {code?:string})?.code??'')?(error as {code:string}).code:'SANITIZED_ASSERTION_FAILURE'}));throw new Error('ISOLATED_CONTRACT_FAILED');}
  finally{if(previous)singleton.ePesoDatabase=previous;else delete singleton.ePesoDatabase;await Promise.allSettled(clients.map(c=>c.end({timeout:1})));await fixture.cleanup();console.info(JSON.stringify({cleanup:"only task-created network-disabled resources removed"}));}
}
main().catch(()=>{process.exitCode=1;});
