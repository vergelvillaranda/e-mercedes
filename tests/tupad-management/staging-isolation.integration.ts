import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { createT3Disposable } from "./disposable";
import { stagingSchemaSetupSql } from "../../scripts/lib/staging-schema";

let stage="START";
async function main(){
 for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|^PG/.test(key))delete process.env[key];
 process.env.APP_DATABASE_SCHEMA="app_staging";process.env.TUPAD_LIFECYCLE_ENABLED="true";delete process.env.VERCEL_ENV;
 const f=await createT3Disposable();let client:ReturnType<typeof postgres>|undefined;let checks=0;
 const root=postgres({host:f.socket,database:f.database,username:"postgres",ssl:false,prepare:false,max:1,onnotice(){}});
 const check=(x:unknown)=>{assert.ok(x);checks++;};
 try{
  await f.maintenance.unsafe('CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY);CREATE SCHEMA drizzle');
  for(const file of ['drizzle/0000_database_foundation.sql','drizzle/0001_foundation_guards.sql','src/features/tupad/persistence/migrations/0000_tupad_proposal.sql','src/features/tupad/management/migrations/0001_tupad_management_candidate.sql','src/features/tupad/management/migrations/0002_tupad_application_decisions_candidate.sql'])await f.maintenance.begin(tx=>tx.unsafe(readFileSync(file,'utf8')));
  await root.unsafe(readFileSync('scripts/tupad-runtime-grants.sql','utf8'));
  const ids={admin:randomUUID(),viewer:randomUUID()};for(const id of Object.values(ids))await f.maintenance`INSERT INTO auth.users(id) VALUES(${id})`;
  const [r]=await f.maintenance`INSERT INTO app.roles(key,name,is_system) VALUES('ADMIN','Synthetic production role',true) RETURNING id`;
  await f.maintenance`INSERT INTO app.profiles(id,full_name,username,role_id,account_status) VALUES(${ids.admin},'Synthetic protected production profile','protected_fixture',${r.id},'ACTIVE')`;
  const [person]=await f.maintenance`INSERT INTO app.tupad_people(first_name,last_name,created_by) VALUES('Synthetic','Protected row',${ids.admin}) RETURNING id`;
  await f.maintenance`INSERT INTO app.tupad_records(person_id,batch_id,year,category,participation_kind,submission_id,workflow_status,application_decision,validation_disposition,created_by,updated_by) VALUES(${person.id},'a3000000-0000-4000-8000-000000000001',2026,'Applicants','MANUAL_ENTRY',${randomUUID()},'Pending','Pending Review','valid',${ids.admin},${ids.admin})`;
  const fingerprint=async()=>{
   const out=[];for(const table of ['profiles','roles','tupad_people','tupad_records','tupad_batches','tupad_application_decisions','tupad_creator_authorizations','tupad_reviewer_authorizations']){
    const [row]=await f.maintenance.unsafe(`SELECT count(*)::text AS rows,md5(coalesce(string_agg(md5(row_to_json(t)::text),'' ORDER BY md5(row_to_json(t)::text)),'')) AS digest FROM app.${table} t`);out.push([table,row.rows,row.digest]);
   }return JSON.stringify(out);
  };
  const before=await fingerprint();
  stage="STAGING_DDL";await root.begin(tx=>tx.unsafe(stagingSchemaSetupSql()));
  const password=randomBytes(32).toString('hex');await root.unsafe(`ALTER ROLE epeso_tupad_staging_runtime PASSWORD '${password}'`);
  client=postgres({host:f.socket,database:f.database,username:'epeso_tupad_staging_runtime',password,ssl:false,prepare:false,max:1,onnotice(){}});
  stage="IMPORTS";const foundation=await import('../../src/db/schema');const {seedFoundation}=await import('../../src/db/seed');const {createManagedTupadService}=await import('../../src/features/tupad/management/service');const {createTupadLifecycleService}=await import('../../src/features/tupad/management/lifecycle.server');const {verifyTupadRuntimeRole}=await import('../../src/features/tupad/management/runtime-policy.server');const {TUPAD_SOURCE_BATCHES,managedPersonalFields}=await import('../../src/features/tupad/management/model');const {createTupadReadRepository}=await import('../../src/features/tupad/management/read-repository');const {tupadListQuery}=await import('../../src/features/tupad/management/read-model');
  stage="FOUNDATION_SEED";const owner=drizzle(root,{schema:foundation,logger:false});await seedFoundation(owner);
  const roles=await root`SELECT id,key FROM app_staging.roles`;
  for(const [key,role]of [['admin','ADMIN'],['viewer','VIEWER']]as const){await owner.insert(foundation.profiles).values({id:ids[key],fullName:'Synthetic staging '+key,username:'staging_'+key,roleId:roles.find(r=>r.key===role)!.id,accountStatus:'ACTIVE'});}
  await owner.insert(foundation.userProgramAssignments).values({userId:ids.admin,programKey:'TUPAD'});
  stage="RUNTIME_ROLE";await verifyTupadRuntimeRole(client);check(true);
  const db=drizzle(client,{schema:foundation,logger:false}),service=createManagedTupadService({db,getVerifiedUser:async()=>({id:ids.admin})});
  const values={...Object.fromEntries(managedPersonalFields.map(f=>[f.name,''])),firstName:'Synthetic',lastName:'Staging applicant',tupadId:'SYNTHETIC-STAGING-001'};
  stage="CREATE_TEST";const created=await service.create({submissionId:randomUUID(),category:'Applicants',year:2026,batchId:TUPAD_SOURCE_BATCHES[0].id,values,duplicateReview:true});assert.ok(created.ok);check(true);
  const list=()=>db.transaction(tx=>createTupadReadRepository(tx).list(tupadListQuery.parse({directory:'Applicants'})));
  check((await list()).total===1);
  const lifecycle=createTupadLifecycleService(db,async()=>({id:ids.admin}));
  const deleted=await lifecycle('archive',{id:created.data.id,expectedVersion:1});assert.ok(deleted.ok);check((await list()).total===0);
  const restored=await lifecycle('restore',{id:created.data.id,expectedVersion:deleted.data.version});check(restored.ok);check((await list()).total===1);
  const qa=createTupadLifecycleService(db,async()=>({id:ids.viewer}));check(!(await qa('archive',{id:created.data.id,expectedVersion:3})).ok);
  for(const statement of ['SELECT * FROM app.tupad_records','SELECT * FROM app.profiles','UPDATE app.tupad_records SET tupad_id=tupad_id','DELETE FROM app_staging.tupad_records','SELECT * FROM app_staging.tupad_process_expired_applicants(1)']){await assert.rejects(()=>client!.unsafe(statement));checks++;}
  const [events]=await root`SELECT count(*)::int AS total FROM app_staging.tupad_activity_events`;check(events.total===3);
  check(await fingerprint()===before);
  const [external]=await root`SELECT count(*)::int AS allowed FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','authenticator','epeso_tupad_runtime') AND has_schema_privilege(rolname,'app_staging','USAGE')`;
  check(external.allowed===0);
  console.info(JSON.stringify({isolatedSharedDatabase:true,checks,syntheticCreateDeleteRestore:true,productionNamespaceUnchanged:true,stagingRoleCannotAccessProduction:true,permanentDeletionDisabled:true,hostedAccess:false}));
 }finally{if(client)await client.end({timeout:2});await root.end({timeout:2});await f.cleanup();}
}
main().catch(error=>{console.error(JSON.stringify({test:'staging isolation',failed:true,stage,causeCode:typeof error?.cause?.code==='string'&&/^[A-Z0-9_]{1,30}$/.test(error.cause.code)?error.cause.code:undefined,error:error instanceof assert.AssertionError?error.message.slice(0,500):'Fixture failed; sensitive details withheld',code:typeof error?.code==='string'&&/^[A-Z0-9_]{1,30}$/.test(error.code)?error.code:undefined}));process.exitCode=1;});
