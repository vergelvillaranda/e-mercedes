import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import * as foundation from "../../src/db/schema";
import { seedFoundation } from "../../src/db/seed";
import { createManagedTupadService } from "../../src/features/tupad/management/service";
import { createTupadReadRepository, getTupadDetailAccess } from "../../src/features/tupad/management/read-repository";
import { tupadListQuery } from "../../src/features/tupad/management/read-model";
import { managedPersonalFields,TUPAD_SOURCE_BATCHES } from "../../src/features/tupad/management/model";
import { verifyTupadRuntimeRole } from "../../src/features/tupad/management/runtime-policy.server";
import { createT3Disposable } from "./disposable";

async function main(){
  // Never load .env or connect to a hosted database from this test.
  for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|^PG/.test(key))delete process.env[key];
  const fixture=await createT3Disposable();
  const admin=postgres({host:fixture.socket,database:fixture.database,username:"postgres",ssl:false,prepare:false,max:1,onnotice(){}});
  let client:ReturnType<typeof postgres>|undefined;
  try{
    const db=drizzle(fixture.maintenance,{schema:foundation,logger:false});
    await fixture.maintenance.unsafe("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY)");
    await migrate(db,{migrationsFolder:"drizzle",migrationsSchema:"drizzle",migrationsTable:"__drizzle_migrations"});
    for(const file of ["src/features/tupad/persistence/migrations/0000_tupad_proposal.sql","src/features/tupad/management/migrations/0001_tupad_management_candidate.sql","src/features/tupad/management/migrations/0002_tupad_application_decisions_candidate.sql"])await fixture.maintenance.begin(tx=>tx.unsafe(readFileSync(file,"utf8")));
    await seedFoundation(db);
    const roles=await fixture.maintenance`SELECT id,key FROM app.roles`,roleIds=new Map(roles.map(role=>[role.key,role.id]));
    const actor=randomUUID(),viewer=randomUUID();
    for(const [id,role] of [[actor,"SUPER_ADMIN"],[viewer,"VIEWER"]]){
      await fixture.maintenance`INSERT INTO auth.users(id) VALUES(${id})`;
      await db.insert(foundation.profiles).values({id,fullName:"Fictional grant-check operator",username:role.toLowerCase()+"_grant_check",roleId:roleIds.get(role)!,accountStatus:"ACTIVE"});
      await db.insert(foundation.userProgramAssignments).values({userId:id,programKey:"TUPAD"});
    }
    // Apply the exact reviewed deployment artifact, only to this fresh cluster.
    await admin.unsafe(readFileSync("scripts/tupad-runtime-grants.sql","utf8"));
    const password=randomBytes(32).toString("hex");
    await admin.unsafe(`ALTER ROLE epeso_tupad_runtime PASSWORD '${password}'`);
    client=postgres({host:fixture.socket,database:fixture.database,username:"epeso_tupad_runtime",password,ssl:false,prepare:false,max:1,onnotice(){}});
    await verifyTupadRuntimeRole(client);
    await assert.rejects(()=>verifyTupadRuntimeRole(admin));
    const runtime=drizzle(client,{schema:foundation,logger:false});
    const service=(id=actor)=>createManagedTupadService({db:runtime,getVerifiedUser:async()=>({id})});
    const values={...Object.fromEntries(managedPersonalFields.map(field=>[field.name,""])),firstName:"Fictional",lastName:"Grant check",tupadId:"FIXTURE-GRANT-CHECK"};
    const created=await service().create({submissionId:randomUUID(),category:"Applicants",year:2026,batchId:TUPAD_SOURCE_BATCHES[0].id,values,duplicateReview:true});
    assert.ok(created.ok);
    const edited=await service().update({id:created.data.id,expectedVersion:created.data.version,values:{...values,contact:"Fictional corrected contact"}});
    assert.ok(edited.ok);
    assert.equal((await service(viewer).update({id:created.data.id,expectedVersion:edited.data.version,values})).ok,false);
    assert.equal((await service().update({id:created.data.id,expectedVersion:1,values})).ok,false);
    let version=edited.data.version;
    for(const action of ["approve","reopen","not_approve","reopen"] as const){
      const result=await service().decide({id:created.data.id,expectedVersion:version,requestId:randomUUID(),action,reason:"Fictional fixture decision"});
      assert.ok(result.ok);version=result.data.version;
    }
    const [stored]=await fixture.maintenance`SELECT category,application_decision,version FROM app.tupad_records WHERE id=${created.data.id}`;
    assert.equal(stored.category,"Applicants");assert.equal(stored.application_decision,"Pending Review");assert.equal(stored.version,version);
    await runtime.transaction(async tx=>{
      const rights=await getTupadDetailAccess(tx);assert.equal(rights.history,true);assert.equal(rights.dependent,true);
      const reader=createTupadReadRepository(tx);
      assert.equal((await reader.list(tupadListQuery.parse({directory:"Applicants"}))).total,1);
      const detail=await reader.get(created.data.id,"Applicants",true,{actor:true,dependent:true,issues:true});
      assert.ok(detail);assert.equal(detail.contact,"Fictional corrected contact");assert.equal(detail.decisionHistory.length,4);
      // The ordinary login bookkeeping and its existing Drizzle audit projection.
      await tx.update(foundation.profiles).set({lastLoginAt:new Date()});
      await tx.insert(foundation.auditLogs).values({actorKind:"USER",actorUserId:actor,action:"LOGIN",entityType:"profiles",entityId:actor,metadata:{source:"isolated_grant_check"}});
    });
    await fixture.maintenance.unsafe("CREATE FUNCTION app.fixture_reject_runtime_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Fixture audit refusal' USING ERRCODE='42501'; END; $$; CREATE TRIGGER fixture_reject_runtime_audit BEFORE INSERT ON app.audit_logs FOR EACH ROW WHEN (NEW.action='UPDATE') EXECUTE FUNCTION app.fixture_reject_runtime_audit()");
    assert.equal((await service().update({id:created.data.id,expectedVersion:version,values:{...values,contact:"Must not persist"}})).ok,false);
    const [unchanged]=await fixture.maintenance`SELECT r.version,p.contact FROM app.tupad_records r JOIN app.tupad_people p ON p.id=r.person_id WHERE r.id=${created.data.id}`;
    assert.equal(unchanged.version,version);assert.equal(unchanged.contact,"Fictional corrected contact");
    const denied=async(statement:string)=>assert.rejects(()=>client!.unsafe(statement),error=>(error as {code?:string}).code==="42501");
    for(const statement of ["SELECT * FROM app.audit_logs","SELECT * FROM auth.users","UPDATE app.profiles SET role_id=role_id","INSERT INTO app.user_program_assignments SELECT * FROM app.user_program_assignments WHERE false","UPDATE app.tupad_records SET source_file=source_file","UPDATE app.tupad_records SET category=category","UPDATE app.tupad_people SET created_by=created_by","UPDATE app.tupad_application_decisions SET reason=reason","DELETE FROM app.tupad_records","TRUNCATE app.tupad_people","CREATE TABLE app.fixture_forbidden(id int)"])await denied(statement);
    await fixture.maintenance.unsafe("ALTER TABLE app.tupad_records ADD COLUMN fixture_future_private text");
    await denied("SELECT fixture_future_private FROM app.tupad_records");
    const [wide]=await client`SELECT has_table_privilege(current_user,'app.tupad_records','SELECT') AS records,has_table_privilege(current_user,'app.profiles','SELECT') AS profiles`;
    assert.equal(wide.records,false);assert.equal(wide.profiles,false);
    console.info(JSON.stringify({exactGrantScript:true,restrictedRole:true,create:true,edit:true,approve:true,reject:true,reopen:true,detailsAndHistory:true,loginBookkeeping:true,versionAndRoleDenial:true,auditRollback:true,forbiddenOperationsDenied:12,hostedAccess:false}));
  }finally{
    if(client)await client.end({timeout:2});await admin.end({timeout:2});await fixture.cleanup();
  }
}
main().catch(()=>{console.error("Restricted-role integration failed; raw SQL, credentials and personal data suppressed.");process.exitCode=1;});
