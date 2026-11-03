import { randomUUID, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { getTableConfig } from "drizzle-orm/pg-core";
import * as foundation from "../../src/db/schema";
import { seedFoundation } from "../../src/db/seed";
import { createManagedTupadService } from "../../src/features/tupad/management/service";
import { TUPAD_MANAGED_RUNTIME_COLUMNS as rights } from "../../src/features/tupad/management/repository";
import { tupadPeople, tupadRecords } from "../../src/features/tupad/management/schema";
import { managedPersonalFields, TUPAD_SOURCE_BATCHES } from "../../src/features/tupad/management/model";
import { applySyntheticTupadMigration, preparePrivateTupadMigration } from "../../src/features/tupad/management/private-migration";
import { historicalWorkbook, payrollWorkbook } from "../tupad-import/fixtures";
import { createT3Disposable } from "./disposable";
import { runT3NextActions } from "./next-browser";

let assertions=0,passed=0,failed=0;
function check(value:unknown):asserts value{assertions++;if(!value)throw new Error("ASSERTION_FAILED");}
function errorCode(error:unknown):string{for(let n=0;n<8&&error&&typeof error==="object";n++){const e=error as {code?:string;cause?:unknown};if(/^[A-Z0-9]{5}$/.test(e.code??""))return e.code!;error=e.cause;}return "SANITIZED_FAILURE";}
async function scenario(name:string,run:()=>Promise<void>){try{await run();passed++;process.stdout.write(JSON.stringify({scenario:name,result:"passed"})+"\n");}catch(error){failed++;process.stdout.write(JSON.stringify({scenario:name,result:"failed",code:errorCode(error)})+"\n");}}
async function main(){
  for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|^PG/.test(key))delete process.env[key];
  const fixture=await createT3Disposable();
  process.stdout.write(JSON.stringify({isolation:"verified fresh cluster",network:"none",transport:"private Unix socket",hostedAccess:false,retainedPodmanState:"untouched"})+"\n");
  const {maintenance,runtimeA,runtimeB,owner,runtime}=fixture;
  try{
    const db=drizzle(maintenance,{schema:foundation,logger:false});
    await maintenance.unsafe("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY)");
    await migrate(db,{migrationsFolder:"drizzle",migrationsSchema:"drizzle",migrationsTable:"__drizzle_migrations"});
    for(const file of ["src/features/tupad/persistence/migrations/0000_tupad_proposal.sql","src/features/tupad/management/migrations/0001_tupad_management_candidate.sql","src/features/tupad/management/migrations/0002_tupad_application_decisions_candidate.sql"])await maintenance.begin(tx=>tx.unsafe(readFileSync(file,"utf8")));
    const seed=await seedFoundation(db);check(seed.rolesCreated===5&&seed.grantsCreated===219);
    const roleRows=await maintenance`SELECT id,key FROM app.roles`,roleIds=Object.fromEntries(roleRows.map(row=>[row.key,row.id]));
    const ids=Object.fromEntries(["SUPER_ADMIN","ADMIN","STAFF","MANAGER","ENCODER","VIEWER","DISABLED","UNASSIGNED"].map(key=>[key,randomUUID()]));
    for(const [key,id]of Object.entries(ids)){
      await maintenance`INSERT INTO auth.users(id) VALUES (${id})`;
      await db.insert(foundation.profiles).values({id,fullName:"Fictional T3 operator",username:"fixture_"+key.toLowerCase(),roleId:roleIds[["MANAGER","DISABLED","UNASSIGNED"].includes(key)?"STAFF":key],accountStatus:key==="DISABLED"?"DISABLED":"ACTIVE"});
      if(key!=="UNASSIGNED")await db.insert(foundation.userProgramAssignments).values({userId:id,programKey:"TUPAD"});
    }
    await maintenance`INSERT INTO app.tupad_creator_authorizations(user_id,granted_by) VALUES (${ids.MANAGER},${ids.SUPER_ADMIN}),(${ids.DISABLED},${ids.SUPER_ADMIN})`;
    await maintenance`INSERT INTO app.tupad_reviewer_authorizations(user_id,capability,granted_by) VALUES (${ids.MANAGER},'decide',${ids.SUPER_ADMIN}),(${ids.DISABLED},'decide',${ids.SUPER_ADMIN})`;
    await maintenance.unsafe(`GRANT USAGE ON SCHEMA app TO ${runtime}; GRANT USAGE ON TYPE app.tupad_status TO ${runtime}`);
    for(const table of ["profiles","roles","role_permissions","permissions","user_program_assignments"])await maintenance.unsafe(`GRANT SELECT ON app.${table} TO ${runtime}`);
    await maintenance.unsafe(`GRANT UPDATE(last_login_at) ON app.profiles TO ${runtime}; GRANT SELECT ON app.tupad_batches,app.tupad_creator_authorizations,app.tupad_reviewer_authorizations TO ${runtime}`);
    const grant=async(table:string,permission:string,columns:readonly string[])=>maintenance.unsafe(`GRANT ${permission} (${columns.join(",")}) ON app.${table} TO ${runtime}`);
    await grant("tupad_people","INSERT",rights.peopleInsert);await grant("tupad_people","SELECT",rights.peopleSelect);
    await grant("tupad_records","INSERT",rights.recordInsert);await grant("tupad_records","SELECT",rights.recordSelect);await grant("tupad_records","UPDATE",rights.recordUpdate);
    await grant("audit_logs","INSERT",getTableConfig(foundation.auditLogs).columns.map(column=>column.name));
    await grant("tupad_application_decisions","SELECT",["request_id"]);
    await grant("tupad_application_decisions","INSERT",["request_id","record_id","from_decision","to_decision","reason","actor_id","record_version"]);
    const runtimeDb=drizzle(runtimeA,{schema:foundation,logger:false}),runtimeDbB=drizzle(runtimeB,{schema:foundation,logger:false});
    const service=(key:string,database=runtimeDb)=>createManagedTupadService({db:database,getVerifiedUser:async()=>({id:ids[key]})});
    const input=(category:"Beneficiaries"|"Applicants"="Applicants",extra:Record<string,string>={})=>({submissionId:randomUUID(),category,year:2026,batchId:TUPAD_SOURCE_BATCHES[0].id,duplicateReview:true,values:{...Object.fromEntries(managedPersonalFields.map(field=>[field.name,""])),tupadId:randomUUID(),firstName:"Fictional",lastName:"T3 Person",...extra}});
    const success=<T>(value:{ok:true;data:T}|{ok:false;error:string})=>{check(value.ok);return value.data;};
    const denial=(value:{ok:boolean;error?:string},error="denied")=>check(!value.ok&&value.error===error);
    const counts=async()=>{const [r]=await maintenance`SELECT (SELECT count(*)::int FROM app.tupad_people) AS people,(SELECT count(*)::int FROM app.tupad_records) AS records,(SELECT count(*)::int FROM app.audit_logs) AS audits,(SELECT count(*)::int FROM app.tupad_import_runs) AS runs`;return JSON.stringify(r);};
    const rejected=async(statement:string,code="42501")=>{let caught="";try{await runtimeA.begin(tx=>tx.unsafe(statement));}catch(e){caught=errorCode(e);}check(caught===code);};
    let record:{id:string;version:number};
    await scenario("candidate migration structure and maintenance ownership",async()=>{
      for(const table of [tupadPeople,tupadRecords]){const config=getTableConfig(table);const columns=await maintenance`SELECT column_name FROM information_schema.columns WHERE table_schema='app' AND table_name=${config.name} ORDER BY ordinal_position`;check(JSON.stringify(columns.map(row=>row.column_name).sort())===JSON.stringify(config.columns.map(column=>column.name).sort()));}
      const owners=await maintenance`SELECT tableowner FROM pg_tables WHERE schemaname='app'`;check(owners.every(row=>row.tableowner===owner));
      const migrations=await maintenance`SELECT hash FROM drizzle.__drizzle_migrations ORDER BY created_at`;check(migrations.length===2);
      const batches=await maintenance`SELECT id,year,label,official_batch_number FROM app.tupad_batches ORDER BY id`;check(batches.length===4&&batches.every(batch=>batch.official_batch_number===null));
    });
    await scenario("runtime DDL, TEMP, membership and sensitive-column denial",async()=>{
      const [role]=await maintenance`SELECT NOT(rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit) AS safe FROM pg_roles WHERE rolname=${runtime}`;check(role.safe);
      const [members]=await maintenance`SELECT count(*)::int AS n FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=${runtime})`;check(members.n===0);
      const [privileges]=await maintenance`SELECT has_database_privilege(${runtime},current_database(),'CREATE') AS ddl,has_database_privilege(${runtime},current_database(),'TEMP') AS temp`;check(!privileges.ddl&&!privileges.temp);
      for(const statement of ["CREATE TABLE app.t3_forbidden(id int)","CREATE TEMP TABLE t3_forbidden(id int)","DELETE FROM app.tupad_records","TRUNCATE app.tupad_records","INSERT INTO app.tupad_creator_authorizations(user_id,granted_by) VALUES (gen_random_uuid(),gen_random_uuid())","SELECT * FROM auth.users","SELECT * FROM app.audit_logs","SELECT source_artifact_sha256 FROM app.tupad_records","UPDATE app.tupad_records SET version=900"] )await rejected(statement);
      for(const role of ["anon","authenticated","service_role","authenticator"]){const [p]=await maintenance`SELECT has_table_privilege(${role},'app.tupad_records','SELECT') AS read`;check(!p.read);}
    });
    await scenario("SUPER_ADMIN and explicit STAFF manager register Pending Review applicants only",async()=>{
      denial(await service("SUPER_ADMIN").create(input("Beneficiaries")),"validation");
      record=success(await service("SUPER_ADMIN").create(input("Applicants",{totalAmount:"0.01",dailyWage:"570.25"})));
      const applicant=success(await service("MANAGER").create(input("Applicants")));
      const [stored]=await maintenance`SELECT category,participation_kind,workflow_status,payment_status,registration_state,source_file FROM app.tupad_records WHERE id=${applicant.id}`;
      check(stored.category==="Applicants"&&stored.participation_kind==="MANUAL_ENTRY"&&stored.workflow_status==="Pending"&&stored.payment_status===null&&stored.registration_state===null&&stored.source_file===null);
      const [money]=await maintenance`SELECT total_amount::text AS total,daily_wage::text AS wage FROM app.tupad_records WHERE id=${record.id}`;check(money.total==="0.01"&&money.wage==="570.25");
    });
    await scenario("ordinary STAFF, ENCODER, VIEWER, disabled and unassigned denied atomically",async()=>{
      const before=await counts();for(const key of ["STAFF","ENCODER","VIEWER","DISABLED","UNASSIGNED"])denial(await service(key).create(input()));check(await counts()===before);
    });
    await scenario("ADMIN retains actual grants and revoked SUPER_ADMIN grant is enforced",async()=>{
      success(await service("ADMIN").create(input()));
      const [permission]=await maintenance`SELECT id FROM app.permissions WHERE key='tupad.create'`;
      await maintenance`DELETE FROM app.role_permissions WHERE role_id=${roleIds.SUPER_ADMIN} AND permission_id=${permission.id}`;
      denial(await service("SUPER_ADMIN").create(input()));
      await maintenance`INSERT INTO app.role_permissions(role_id,permission_id) VALUES (${roleIds.SUPER_ADMIN},${permission.id})`;
    });
    await scenario("strict validation rejects forged identity, provenance, status and batch mismatch",async()=>{
      const before=await counts();for(const bad of [{...input(),actorId:ids.STAFF},{...input(),sourceFile:"FORGED.xlsx"},{...input(),year:2025},{...input(),batchId:randomUUID()},{...input(),paymentStatus:"Paid"},{...input(),values:{...input().values,birthdate:"2025-02-29"}},{...input(),values:{...input().values,totalAmount:"-1"}}])denial(await service("SUPER_ADMIN").create(bad),"validation");check(await counts()===before);
    });
    await scenario("duplicate review and legitimate repeated identifiers never merge persons",async()=>{
      const repeated=input("Applicants",{tupadId:"SYNTHETIC-REPEAT",firstName:"Fictional Repeated"});success(await service("MANAGER").create(repeated));
      const again={...repeated,submissionId:randomUUID(),batchId:TUPAD_SOURCE_BATCHES[1].id,duplicateReview:false};denial(await service("MANAGER").create(again),"review_required");
      success(await service("MANAGER").create({...again,duplicateReview:true}));
      const [n]=await maintenance`SELECT count(*)::int AS n,count(DISTINCT person_id)::int AS p FROM app.tupad_records WHERE tupad_id='SYNTHETIC-REPEAT'`;check(n.n===2&&n.p===2);
    });
    await scenario("concurrent duplicate submission creates exactly one record and audit",async()=>{
      const values=input("Applicants",{firstName:"Fictional Concurrent"}),before=JSON.parse(await counts());
      const outcomes=await Promise.all([service("MANAGER").create(values),service("MANAGER",runtimeDbB).create(values)]);check(outcomes.filter(r=>r.ok).length===1);check(outcomes.filter(r=>!r.ok).every(r=>!r.ok&&["duplicate","conflict"].includes(r.error)));
      const after=JSON.parse(await counts());check(after.records===before.records+1&&after.people===before.people+1&&after.audits===before.audits+1);
    });
    await scenario("expected-version update rejects stale concurrent correction",async()=>{
      const updated=success(await service("MANAGER").edit({id:record.id,expectedVersion:1,workflowStatus:"Approved"}));check(updated.version===2);
      denial(await service("MANAGER").edit({id:record.id,expectedVersion:1,workflowStatus:"Released"}),"conflict");
    });
    await scenario("audit failure rolls back person and participation without raw error disclosure",async()=>{
      const before=await counts();await maintenance.unsafe(`REVOKE INSERT (id) ON app.audit_logs FROM ${runtime}`);
      const result=await service("MANAGER").create(input());check(!result.ok&&result.error==="unavailable"&&JSON.stringify(result)==='{"ok":false,"error":"unavailable"}');check(await counts()===before);
      await grant("audit_logs","INSERT",getTableConfig(foundation.auditLogs).columns.map(column=>column.name));
    });
    await scenario("decisions preserve source classification, work and money; distinct capability denies reopen",async()=>{
      const created=success(await service("MANAGER").create(input()));
      const decision={id:created.id,expectedVersion:1,requestId:randomUUID(),action:"approve",reason:"Synthetic approval"};
      const before=await counts();
      for(const actor of ["STAFF","ADMIN","ENCODER","VIEWER","DISABLED","UNASSIGNED"])denial(await service(actor).decide(decision));
      check(await counts()===before);
      const approved=success(await service("MANAGER").decide(decision));check(approved.version===2);
      const [stored]=await maintenance`SELECT person_id,batch_id,category,participation_kind,application_decision,workflow_status,payment_status,source_file,days_worked,total_amount FROM app.tupad_records WHERE id=${created.id}`;
      check(stored.category==="Applicants"&&stored.application_decision==="Approved"&&stored.workflow_status==="Pending"&&stored.payment_status===null&&stored.days_worked===null&&stored.total_amount===null&&stored.source_file===null);
      denial(await service("MANAGER").decide({...decision,requestId:randomUUID(),expectedVersion:2,action:"reopen",reason:"Synthetic review"}));
      denial(await service("SUPER_ADMIN").decide(decision),"duplicate");
      denial(await service("SUPER_ADMIN").decide({...decision,requestId:randomUUID()}),"conflict");
      for(const extra of [{actorId:ids.STAFF},{sourceFile:"forged"},{applicationDecision:"Approved"},{paymentStatus:"Released"}])denial(await service("SUPER_ADMIN").decide({...decision,...extra}),"validation");
      for(const action of ["not_approve","reopen"])denial(await service("SUPER_ADMIN").decide({...decision,action,reason:""}),"validation");
      const reopened=success(await service("SUPER_ADMIN").decide({...decision,requestId:randomUUID(),expectedVersion:2,action:"reopen",reason:"Synthetic reconsideration"}));check(reopened.version===3);
      const notApproved=success(await service("MANAGER").decide({...decision,requestId:randomUUID(),expectedVersion:3,action:"not_approve",reason:"Synthetic missing requirements"}));check(notApproved.version===4);
      const history=await maintenance`SELECT from_decision,to_decision,actor_id,created_at FROM app.tupad_application_decisions WHERE record_id=${created.id} ORDER BY record_version`;
      check(history.length===3&&history[0].to_decision==="Approved"&&history[1].to_decision==="Pending Review"&&history[2].to_decision==="Not Approved"&&history.every(row=>row.actor_id&&row.created_at));
      for(const statement of ["UPDATE app.tupad_application_decisions SET reason='forged'","DELETE FROM app.tupad_application_decisions","TRUNCATE app.tupad_application_decisions","INSERT INTO app.tupad_reviewer_authorizations(user_id,capability,granted_by) VALUES(gen_random_uuid(),'reopen',gen_random_uuid())"])await rejected(statement);
      // Maintenance ownership must not bypass history's UPDATE/DELETE/TRUNCATE
      // triggers. These failed statements execute only inside disposable txs.
      for(const statement of ["UPDATE app.tupad_application_decisions SET reason='forged'","DELETE FROM app.tupad_application_decisions","TRUNCATE app.tupad_application_decisions"]){let code="";try{await maintenance.begin(tx=>tx.unsafe(statement));}catch(error){code=errorCode(error);}check(code==="42501");}
    });
    await scenario("an individual reopen-only designation grants neither registration nor approval",async()=>{
      const created=success(await service("SUPER_ADMIN").create(input()));
      await maintenance`INSERT INTO app.tupad_reviewer_authorizations(user_id,capability,granted_by) VALUES (${ids.STAFF},'reopen',${ids.SUPER_ADMIN})`;
      const decision={id:created.id,expectedVersion:1,requestId:randomUUID(),action:"approve",reason:""};
      denial(await service("STAFF").create(input()));denial(await service("STAFF").decide(decision));
      success(await service("SUPER_ADMIN").decide(decision));
      success(await service("STAFF").decide({...decision,requestId:randomUUID(),expectedVersion:2,action:"reopen",reason:"Synthetic authorized reconsideration"}));
      await maintenance`DELETE FROM app.tupad_reviewer_authorizations WHERE user_id=${ids.STAFF}`;
    });
    await scenario("concurrent decisions allow exactly one, and audit failure rolls back decision and history",async()=>{
      const created=success(await service("SUPER_ADMIN").create(input()));
      const inputDecision={id:created.id,expectedVersion:1,requestId:randomUUID(),action:"approve",reason:""};
      const results=await Promise.all([service("MANAGER").decide(inputDecision),service("MANAGER",runtimeDbB).decide({...inputDecision,requestId:randomUUID(),action:"not_approve",reason:"Synthetic review"})]);check(results.filter(row=>row.ok).length===1);check(results.filter(row=>!row.ok).every(row=>!row.ok&&row.error==="conflict"));
      const another=success(await service("SUPER_ADMIN").create(input())),before=await counts();
      await maintenance.unsafe(`REVOKE INSERT(id) ON app.audit_logs FROM ${runtime}`);
      try{denial(await service("SUPER_ADMIN").decide({...inputDecision,id:another.id,requestId:randomUUID()}),"unavailable");check(await counts()===before);const [row]=await maintenance`SELECT application_decision,version,(SELECT count(*)::int FROM app.tupad_application_decisions WHERE record_id=${another.id}) AS history FROM app.tupad_records WHERE id=${another.id}`;check(row.application_decision==="Pending Review"&&row.version===1&&row.history===0);}finally{await grant("audit_logs","INSERT",getTableConfig(foundation.auditLogs).columns.map(column=>column.name));}
    });
    const syntheticInputs=[{file:"2026Record300_292.xlsx",workbook:payrollWorkbook(),fingerprint:"a".repeat(64)},{file:"2026Record988_952.xlsx",workbook:payrollWorkbook(false),fingerprint:"b".repeat(64)},{file:"2024and2025_fromDOLE.xlsx",workbook:historicalWorkbook(),fingerprint:"c".repeat(64)}];
    const plan=preparePrivateTupadMigration(syntheticInputs,"synthetic");
    await scenario("private migration dry run, warning gate and actual-source refusal perform no writes",async()=>{
      const before=await counts();check(plan.rows.length===58&&plan.sourceCounts.join(",")==="28,28,2");
      let denied=false;try{await applySyntheticTupadMigration(db,{...plan,sourceKind:"operator-original"},ids.SUPER_ADMIN,true);}catch{denied=true;}check(denied);
      const warnings={...plan,warnings:1};denied=false;try{await applySyntheticTupadMigration(db,warnings,ids.SUPER_ADMIN,false);}catch{denied=true;}check(denied);check(await counts()===before);
    });
    await scenario("private migration audit failure rolls back run, people and imported records",async()=>{
      const before=await counts();
      await maintenance.unsafe("CREATE FUNCTION app.t3_fixture_reject_import() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic audit failure' USING ERRCODE='42501'; END; $$; CREATE TRIGGER t3_fixture_reject_import BEFORE INSERT ON app.audit_logs FOR EACH ROW WHEN (NEW.action='IMPORT') EXECUTE FUNCTION app.t3_fixture_reject_import()");
      let rejected=false;
      try{await applySyntheticTupadMigration(db,plan,ids.SUPER_ADMIN,true);}catch{rejected=true;}
      finally{await maintenance.unsafe("DROP TRIGGER t3_fixture_reject_import ON app.audit_logs; DROP FUNCTION app.t3_fixture_reject_import()");}
      check(rejected);check(await counts()===before);
    });
    await scenario("private migration rejects non-destination and manual-runtime credentials before writes",async()=>{
      const before=await counts();
      for(const target of [drizzle(fixture.bootstrap,{schema:foundation,logger:false}),runtimeDb]){
        let rejected=false;try{await applySyntheticTupadMigration(target,plan,ids.SUPER_ADMIN,true);}catch{rejected=true;}check(rejected);
      }check(await counts()===before);
    });
    await scenario("transactional synthetic migration preserves categories, source rows and null statuses",async()=>{
      const imported=await applySyntheticTupadMigration(db,plan,ids.SUPER_ADMIN,true);check(imported.records===58&&!imported.alreadyApplied);
      const [n]=await maintenance`SELECT count(*)::int AS n,count(*) FILTER(WHERE category='Applicants')::int AS a,count(*) FILTER(WHERE workflow_status IS NOT NULL OR payment_status IS NOT NULL OR registration_state IS NOT NULL)::int AS fabricated,count(*) FILTER(WHERE source_sheet='2024 ')::int AS trailing FROM app.tupad_records WHERE import_run_id IS NOT NULL`;
      check(n.n===58&&n.a===28&&n.fabricated===0&&n.trailing===1);
      const historicalRows=await maintenance`SELECT id,category,application_decision FROM app.tupad_records WHERE import_run_id IS NOT NULL`;
      check(historicalRows.every(row=>row.application_decision===null));
      const before=await counts();for(const row of historicalRows.slice(0,3))denial(await service("SUPER_ADMIN").decide({id:row.id,expectedVersion:1,requestId:randomUUID(),action:"not_approve",reason:"No historical inference"}),"conflict");check(await counts()===before);
      const [batch]=await maintenance`SELECT count(DISTINCT batch_id)::int AS n FROM app.tupad_records WHERE source_file='2026Record300_292.xlsx'`;check(batch.n===1);
    });
    if(process.argv.includes("--next-actions"))await runT3NextActions({database:fixture.database,runtime:fixture.runtime,password:fixture.runtimePassword,socket:fixture.socket,ids,maintenance,input:()=>input(),counts,scenario,check});
    await scenario("migration idempotency and rejected changed source protect existing records",async()=>{
      const before=await counts();check((await applySyntheticTupadMigration(db,plan,ids.SUPER_ADMIN,true)).alreadyApplied);check(await counts()===before);
      let rejected=false;try{await applySyntheticTupadMigration(db,{...plan,digest:createHash("sha256").update("changed synthetic manifest").digest("hex")},ids.SUPER_ADMIN,true);}catch{rejected=true;}check(rejected);check(await counts()===before);
    });
    await scenario("an unapproved source replacement cannot change an existing completed import",async()=>{
      const before=await counts();let rejected=false;
      const invalid={...plan,digest:createHash("sha256").update("invalid synthetic manifest").digest("hex"),rows:plan.rows.map((row,index)=>index===0?{...row,sourceFile:"NOT-APPROVED.xlsx"}:row)};
      try{await applySyntheticTupadMigration(db,invalid,ids.SUPER_ADMIN,true);}catch{rejected=true;}check(rejected);check(await counts()===before);
    });
    await scenario("persistent record corrections use restricted grants, preserve provenance, reject stale/denied writes and roll back audit failures",async()=>{
      await maintenance.unsafe(`GRANT SELECT ON app.tupad_people,app.tupad_records TO ${runtime}; GRANT UPDATE(first_name,middle_name,last_name,extension_name,sex,birthdate,contact,street,barangay,municipality,province,updated_at) ON app.tupad_people TO ${runtime}; GRANT UPDATE(tupad_id,days_worked,daily_wage,total_amount) ON app.tupad_records TO ${runtime}`);
      const data=input(),created=success(await service("SUPER_ADMIN").create(data));
      const update={id:created.id,expectedVersion:created.version,values:{...data.values,contact:"Fictional corrected contact",dailyWage:"12.34"}};
      const saved=success(await service("SUPER_ADMIN").update(update));check(saved.version===created.version+1);
      const [row]=await maintenance`SELECT r.version,r.daily_wage,r.source_file,p.contact FROM app.tupad_records r JOIN app.tupad_people p ON p.id=r.person_id WHERE r.id=${created.id}`;
      check(row.contact===update.values.contact&&row.daily_wage==="12.34"&&row.source_file===null);
      denial(await service("SUPER_ADMIN").update(update),"conflict");
      denial(await service("VIEWER").update({...update,expectedVersion:saved.version}));
      await maintenance.unsafe("CREATE FUNCTION app.t3_edit_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic audit refusal' USING ERRCODE='42501'; END; $$; CREATE TRIGGER t3_edit_audit_failure BEFORE INSERT ON app.audit_logs FOR EACH ROW WHEN (NEW.action='UPDATE') EXECUTE FUNCTION app.t3_edit_audit_failure()");
      try{const failure=await service("SUPER_ADMIN").update({...update,expectedVersion:saved.version,values:{...update.values,contact:"Must roll back"}});check(!failure.ok);}
      finally{await maintenance.unsafe("DROP TRIGGER t3_edit_audit_failure ON app.audit_logs; DROP FUNCTION app.t3_edit_audit_failure()");}
      const [after]=await maintenance`SELECT r.version,p.contact FROM app.tupad_records r JOIN app.tupad_people p ON p.id=r.person_id WHERE r.id=${created.id}`;check(after.version===saved.version&&after.contact===update.values.contact);
      const [historical]=await maintenance`SELECT id,source_file,source_sheet,source_row,source_artifact_sha256,category FROM app.tupad_records WHERE participation_kind='HISTORICAL_REGISTRY' LIMIT 1`;
      check(Boolean(historical));
      success(await service("SUPER_ADMIN").update({id:historical.id,expectedVersion:1,values:{...Object.fromEntries(managedPersonalFields.map(field=>[field.name,""])),contact:"Fictional historical correction"}}));
      const [provenance]=await maintenance`SELECT source_file,source_sheet,source_row,source_artifact_sha256,category FROM app.tupad_records WHERE id=${historical.id}`;
      check(Object.entries(provenance).every(([key,value])=>value===historical[key]));
    });
    process.stdout.write(JSON.stringify({sqlScenariosPassed:passed,sqlScenariosFailed:failed,assertions,syntheticOnly:true,hostedAccess:false})+"\n");
    if(failed)process.exitCode=1;
  }finally{await fixture.cleanup();process.stdout.write(JSON.stringify({cleanup:"task-created container, volume, image copy and temporary directory removed",retainedResources:"unchanged"})+"\n");}
}
main().catch(error=>{process.stdout.write(JSON.stringify({result:"blocked-or-failed",code:errorCode(error),rawDetailsWithheld:true})+"\n");process.exitCode=1;});
