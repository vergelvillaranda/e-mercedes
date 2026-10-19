/** Explicit opt-in, synthetic SQL tests. NOT part of offline test globs.
 * No .env loader/URL/production connection factory or automatic container start.
 * Each run creates new fixture DB/roles; previous fixtures are never overwritten.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { getTableConfig } from "drizzle-orm/pg-core";
import * as foundation from "../../src/db/schema";
import { seedFoundation } from "../../src/db/seed";
import { SYSTEM_ROLES } from "../../src/db/catalog";
import { AccessError } from "../../src/lib/auth/policy";
import { tupadFormDefaults } from "../../src/features/tupad/form-validation";
import { tupadParticipations } from "../../src/features/tupad/persistence/schema";
import { TUPAD_RUNTIME_COLUMNS } from "../../src/features/tupad/persistence/privileges";
import { createTupadPersistenceService } from "../../src/features/tupad/persistence/service";
import type { PersistenceResult } from "../../src/features/tupad/persistence/errors";
import { runNextActionBrowser } from "./next-browser";

const root="/home/vergelvillaranda/e-peso-mercedes-isolated-db/LP-2026-10-14-9kTimlx0";
const socket="/tmp/e-peso-lp-socket.H50yECIx/s";
const container="e-peso-lp-9ktimlx0",marker="e_peso_lp_9ktimlx0";
const clients:ReturnType<typeof postgres>[]=[];
let assertions=0;
const results:{scenario:string;result:"passed"|"failed";assertions:number;code?:string}[]=[];
function check(value:unknown):asserts value { assertions++;if(!value)throw new Error("ASSERTION_FAILED"); }
function code(error:unknown):string {
  let current=error;
  for(let depth=0;depth<8&&current&&typeof current==="object";depth++){
    const entry=current as {code?:string;cause?:unknown;message?:string};
    if(/^[0-9A-Z]{5}$/.test(entry.code??""))return entry.code!;
    if(entry.message==="ASSERTION_FAILED")return "ASSERTION_FAILED";
    current=entry.cause;
  }
  return "FIXTURE_ERROR";
}
function success<T>(result:PersistenceResult<T>):T {check(result.ok);return result.data;}
function failure(result:PersistenceResult<unknown>,category:string) {check(!result.ok);check(result.error===category);}
function manual(overrides:Record<string,string>={}) {
  const values=tupadFormDefaults();delete values.sourceFile;delete values.sourceSheet;
  return {submissionId:randomUUID(),values:{...values,tupadId:"SYNTHETIC-ID",firstName:"Fictional",lastName:"Applicant",...overrides}};
}
function historical(origin:"HISTORICAL_REGISTRY"|"HISTORICAL_PAYROLL",total="",sheet="PAYROLL") {
  return {origin,values:{totalAmount:total},originalFullName:"Fictional unsplit historical name",
    provenance:{sourceFile:"FICTIONAL-SOURCE.xlsx",sourceSheet:sheet,sourceRow:3,sourceArtifactSha256:randomBytes(32).toString("hex"),importRunId:randomUUID()}};
}
async function scenario(name:string,run:()=>Promise<void>){
  const before=assertions;
  try{await run();results.push({scenario:name,result:"passed",assertions:assertions-before});}
  catch(error){results.push({scenario:name,result:"failed",assertions:assertions-before,code:code(error)});}
  process.stdout.write(JSON.stringify(results.at(-1))+"\n");
}
async function denied(client:ReturnType<typeof postgres>,statement:string,expected="42501",parameters:postgres.ParameterOrJSON<never>[]=[]){
  let error:unknown;
  try{await client.begin(async tx=>{await tx.unsafe(statement,parameters);throw new Error("UNEXPECTED_ALLOWED");});}catch(caught){error=caught;}
  check(code(error)===expected);
}
async function main(){
  const argumentsOnly=process.argv.slice(2).join(" ");
  if(!["--isolated-tupad","--isolated-tupad --next-actions"].includes(argumentsOnly))throw new Error("EXPLICIT_OPT_IN_REQUIRED");
  // Test-process-only removal, not an application environment/configuration edit.
  for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE/.test(key))delete process.env[key];
  const info=JSON.parse(execFileSync("/usr/bin/podman",["--remote=false","--root",root+"/storage","--runroot",root+"/run","--tmpdir",root+"/tmp","--storage-driver","vfs","--events-backend","none","inspect",container],{encoding:"utf8",stdio:["ignore","pipe","pipe"]}))[0];
  check(info.State.Running===true&&info.HostConfig.NetworkMode==="none"&&Object.keys(info.HostConfig.PortBindings??{}).length===0);
  check(info.Image==="589f742565e4f6d22149176b032974f55f8201a8a37b71ed587ec5c6902e689f"&&info.Config.Labels.purpose==="e-peso-isolated-lp");
  check(info.Mounts.length===3&&info.Mounts.every((mount:{Source:string;Destination:string})=>
    (mount.Source.startsWith(root+"/storage/volumes/")&&mount.Destination==="/var/lib/postgresql/data")||
    (mount.Source==="/tmp/e-peso-lp-hba.conf"&&mount.Destination==="/fixture_hba")||
    (mount.Source===socket&&mount.Destination==="/socket")));
  const parent=lstatSync("/tmp/e-peso-lp-socket.H50yECIx");
  check(parent.uid===process.getuid?.()&&(parent.mode&0o777)===0o700&&!parent.isSymbolicLink());
  check(realpathSync(socket)===socket&&realpathSync(root)===root);
  const suffix=randomBytes(5).toString("hex"),database=`tp_fixture_${suffix}`,owner=`tp_owner_${suffix}`,runtime=`tp_runtime_${suffix}`;
  const ownerPassword=randomBytes(32).toString("hex"),runtimePassword=randomBytes(32).toString("hex");
  const names=new Set(["postgres",owner,runtime]);
  function connect(user:string,password:string,db:string,label:string){
    if(!names.has(user)||!["postgres",database].includes(db)||!/^e-peso-tupad-[a-z0-9-]+$/.test(label))throw new Error("TARGET_REFUSED");
    const options:postgres.Options<Record<string,postgres.PostgresType>>&{max_pipeline:number}={host:socket,port:5432,database:db,username:user,password,
      ssl:false,prepare:false,max:1,max_pipeline:1,connect_timeout:3,idle_timeout:10,debug:false,onnotice(){},
      connection:{application_name:label,TimeZone:"UTC"}};
    const client=postgres(options);clients.push(client);return client;
  }
  async function guard(client:ReturnType<typeof postgres>,db:string,user:string){
    const [row]=await client`SELECT current_setting('cluster_name') AS marker,current_database() AS db,current_user AS who,
      inet_server_addr() IS NULL AS local,current_setting('listen_addresses') AS listen`;
    check(row.marker===marker&&row.db===db&&row.who===user&&row.local&&row.listen==="");
  }
  const bootstrap=connect("postgres","","postgres","e-peso-tupad-preflight");
  await guard(bootstrap,"postgres","postgres");
  // Prevent secret-bearing role DDL from reaching server statement/error logs.
  await bootstrap.unsafe("SET log_statement='none'; SET log_min_error_statement='panic'");
  const [absent]=await bootstrap`SELECT NOT EXISTS(SELECT 1 FROM pg_database WHERE datname=${database}) AS db,
    NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN (${owner},${runtime})) AS roles`;
  check(absent.db&&absent.roles);
  // Names/passwords consist solely of fixed prefixes and generated hex; never
  // taken from user/environment input and never printed or stored in evidence.
  await bootstrap.unsafe(`CREATE ROLE ${owner} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '${ownerPassword}'`);
  await bootstrap.unsafe(`CREATE ROLE ${runtime} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '${runtimePassword}'`);
  await bootstrap.unsafe(`CREATE DATABASE ${database} OWNER ${owner}`);
  const maintenance=connect(owner,ownerPassword,database,"e-peso-tupad-maintenance");
  await guard(maintenance,database,owner);
  await maintenance.unsafe(`REVOKE ALL ON DATABASE ${database} FROM PUBLIC; GRANT CONNECT ON DATABASE ${database} TO ${runtime}; REVOKE ALL ON SCHEMA public FROM PUBLIC`);
  const ownerDb=drizzle(maintenance,{schema:foundation,logger:false});
  await maintenance.unsafe("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY)");
  await migrate(ownerDb,{migrationsFolder:"drizzle",migrationsSchema:"drizzle",migrationsTable:"__drizzle_migrations"});
  await maintenance.begin(tx=>tx.unsafe(readFileSync("src/features/tupad/persistence/migrations/0000_tupad_proposal.sql","utf8")));
  const seed=await seedFoundation(ownerDb);check(seed.rolesCreated===5&&seed.grantsCreated===219);
  const roleRows=await maintenance`SELECT id,key FROM app.roles`,roleIds=Object.fromEntries(roleRows.map(row=>[row.key,row.id]));
  const ids=Object.fromEntries([...SYSTEM_ROLES.map(role=>role.key),"DISABLED","UNASSIGNED"].map(role=>[role,randomUUID()]));
  for(const [key,id]of Object.entries(ids)){
    await maintenance`INSERT INTO auth.users(id) VALUES (${id})`;
    await ownerDb.insert(foundation.profiles).values({id,fullName:"Fictional test operator",username:`synthetic_${key.toLowerCase()}`,roleId:roleIds[["DISABLED","UNASSIGNED"].includes(key)?"STAFF":key],accountStatus:key==="DISABLED"?"DISABLED":"ACTIVE"});
    if(key!=="UNASSIGNED")await ownerDb.insert(foundation.userProgramAssignments).values({userId:id,programKey:"TUPAD"});
  }
  const foundationSelect:{[key:string]:readonly string[]}={
    profiles:["id","full_name","username","position_id","role_id","account_status","last_login_at","created_at","updated_at"],
    roles:["id","key","name","description","is_system","created_at","updated_at"],permissions:["id","key"],
    role_permissions:["role_id","permission_id"],user_program_assignments:["user_id","program_key"],
  };
  await maintenance.unsafe(`GRANT USAGE ON SCHEMA app TO ${runtime}; GRANT USAGE ON TYPE app.tupad_status TO ${runtime}`);
  for(const [table,columns]of Object.entries(foundationSelect))await maintenance.unsafe(`GRANT SELECT (${columns.join(",")}) ON app.${table} TO ${runtime}`);
  await maintenance.unsafe(`GRANT UPDATE (last_login_at) ON app.profiles TO ${runtime}`);
  const auditColumns=getTableConfig(foundation.auditLogs).columns.map(column=>column.name);
  await maintenance.unsafe(`GRANT INSERT (${auditColumns.join(",")}) ON app.audit_logs TO ${runtime}`);
  for(const [privilege,columns]of Object.entries(TUPAD_RUNTIME_COLUMNS))await maintenance.unsafe(`GRANT ${privilege.toUpperCase()} (${columns.join(",")}) ON app.tupad_participations TO ${runtime}`);
  const runtimeA=connect(runtime,runtimePassword,database,"e-peso-tupad-runtime-a"),runtimeB=connect(runtime,runtimePassword,database,"e-peso-tupad-runtime-b");
  await guard(runtimeA,database,runtime);await guard(runtimeB,database,runtime);
  const dbA=drizzle(runtimeA,{schema:foundation,logger:false}),dbB=drizzle(runtimeB,{schema:foundation,logger:false});
  const service=(id:string,db=dbA)=>createTupadPersistenceService({db,getVerifiedUser:async()=>({id})});
  const admin=service(ids.SUPER_ADMIN),staff=service(ids.STAFF),encoder=service(ids.ENCODER),viewer=service(ids.VIEWER);
  async function counts(){const [row]=await maintenance`SELECT (SELECT count(*)::int FROM app.tupad_participations) AS records,(SELECT count(*)::int FROM app.audit_logs) AS audits`;return {records:row.records as number,audits:row.audits as number};}
  async function unchanged(before:Awaited<ReturnType<typeof counts>>){const after=await counts();check(before.records===after.records&&before.audits===after.audits);}
  let created:{id:string;version:number},registry:{id:string;version:number};

  await scenario("schema, active migration hashes and maintenance ownership",async()=>{
    const live=await maintenance`SELECT column_name FROM information_schema.columns WHERE table_schema='app' AND table_name='tupad_participations' ORDER BY ordinal_position`;
    check(JSON.stringify(live.map(row=>row.column_name))===JSON.stringify(getTableConfig(tupadParticipations).columns.map(column=>column.name)));
    const migrations=await maintenance`SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at`;
    const expected=readMigrationFiles({migrationsFolder:"drizzle"});check(migrations.length===2);
    check(migrations.every((row,index)=>row.hash===expected[index].hash&&Number(row.created_at)===expected[index].folderMillis));
    const tables=await maintenance`SELECT tableowner FROM pg_tables WHERE schemaname IN ('app','drizzle')`;check(tables.every(row=>row.tableowner===owner));
    const [enums]=await maintenance`SELECT array_agg(enumlabel ORDER BY enumsortorder) AS labels FROM pg_enum WHERE enumtypid='app.tupad_status'::regtype`;
    check(JSON.stringify(enums.labels)===JSON.stringify(["Pending","Approved","Released","Completed"]));
  });
  await scenario("exact column rights, private schema and strict DDL/TEMP denial",async()=>{
    for(const column of getTableConfig(tupadParticipations).columns){
      for(const [right,allowed]of Object.entries(TUPAD_RUNTIME_COLUMNS)){
        const [row]=await maintenance`SELECT has_column_privilege(${runtime},'app.tupad_participations',${column.name},${right.toUpperCase()}) AS allowed`;
        check(row.allowed===(allowed as readonly string[]).includes(column.name));
      }
    }
    const [attributes]=await bootstrap`SELECT NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit) AS safe FROM pg_roles WHERE rolname=${runtime}`;check(attributes.safe);
    const [memberships]=await bootstrap`SELECT count(*)::int AS n FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=${runtime})`;check(memberships.n===0);
    const [rights]=await maintenance`SELECT has_database_privilege(${runtime},current_database(),'CREATE') AS ddl,has_database_privilege(${runtime},current_database(),'TEMP') AS temp,has_schema_privilege(${runtime},'app','CREATE') AS schema`;
    check(!rights.ddl&&!rights.temp&&!rights.schema);
    for(const api of ["anon","authenticated","service_role","authenticator"]){const [row]=await maintenance`SELECT has_schema_privilege(${api},'app','USAGE') AS usage,has_table_privilege(${api},'app.tupad_participations','SELECT') AS read`;check(!row.usage&&!row.read);}
    for(const statement of ["CREATE TABLE app.not_allowed(id int)","CREATE TEMP TABLE not_allowed(id int)","DELETE FROM app.tupad_participations","TRUNCATE app.tupad_participations","SELECT * FROM app.audit_logs","SELECT * FROM auth.users","SELECT * FROM drizzle.__drizzle_migrations","SELECT source_artifact_sha256 FROM app.tupad_participations"])
      await denied(runtimeA,statement);
  });
  await scenario("authorized manual insertion and exact detail values",async()=>{
    const input=manual({middleName:"Demo",extensionName:"Jr.",birthdate:"2000-02-29",contact:"FICTIONAL-NOT-DIALABLE",street:"Fictional Street",barangay:"Demo Barangay",municipality:"Demo Municipality",province:"Demo Province",sex:"Fictional",batchPeriod:"Demo Batch A",daysWorked:"10",dailyWage:"570.00",totalAmount:"0.01"});
    created=success(await staff.createManual(input));check(created.version===1);
    const row=success(await admin.get(created.id));check(row.fullName==="Fictional Demo Applicant Jr."&&row.birthdate==="2000-02-29");
    check(row.totalAmount==="0.01"&&row.dailyWage==="570.00"&&row.status==="Pending"&&row.daysWorked===10);
  });
  await scenario("optional manual fields remain null without invented payroll",async()=>{
    const row=success(await admin.get(success(await encoder.createManual(manual())).id));
    check(row.totalAmount===null&&row.dailyWage===null&&row.daysWorked===null&&row.birthdate===null&&row.barangay===null&&row.sourceFile===null);
  });
  await scenario("validation rejects malformed dates, numbers, status and forged metadata",async()=>{
    const before=await counts();
    const invalidValues:Record<string,string>[]=[{firstName:""},{birthdate:"2025-02-29"},{daysWorked:"1.5"},{dailyWage:"1e3"},{totalAmount:"-1"},{status:"Paid"},{sourceFile:"FORGED.xlsx"}];
    for(const values of invalidValues)failure(await admin.createManual(manual(values)),"validation");
    failure(await admin.createManual({...manual(),createdBy:ids.VIEWER}),"validation");await unchanged(before);
  });
  await scenario("duplicate technical submission identifiers fail atomically",async()=>{
    const input=manual();success(await admin.createManual(input));const before=await counts();
    failure(await admin.createManual(input),"duplicate");await unchanged(before);
  });
  await scenario("repeated beneficiary identifiers in legitimate batches are not rejected",async()=>{
    success(await staff.createManual(manual({tupadId:"REPEATED",batchPeriod:"Batch A"})));
    success(await staff.createManual(manual({tupadId:"REPEATED",batchPeriod:"Batch B"})));
    // Even same-batch uniqueness is not silently invented without owner rules.
    success(await staff.createManual(manual({tupadId:"REPEATED",batchPeriod:"Batch B"})));
    check(success(await staff.list({search:"REPEATED"})).total===3);
  });
  await scenario("authorized editing increments version and binds verified audit actor",async()=>{
    const result=success(await encoder.updateManual({id:created.id,expectedVersion:1,values:manual({firstName:"Edited fictional"}).values}));check(result.version===2);
    const [audit]=await maintenance`SELECT actor_user_id,metadata,old_values,new_values FROM app.audit_logs WHERE entity_id=${created.id} AND action='UPDATE'`;
    check(audit.actor_user_id===ids.ENCODER&&audit.metadata.version===2&&audit.old_values===null&&audit.new_values===null);
    const [record]=await maintenance`SELECT created_by,updated_by FROM app.tupad_participations WHERE id=${created.id}`;check(record.created_by===ids.STAFF&&record.updated_by===ids.ENCODER);
  });
  await scenario("stale edits cannot overwrite a newer version",async()=>{
    const before=await counts();failure(await staff.updateManual({id:created.id,expectedVersion:1,values:manual().values}),"conflict");await unchanged(before);
    check(success(await admin.get(created.id)).version===2);
  });
  await scenario("VIEWER write/import denial and authorized summary minimization",async()=>{
    const before=await counts();failure(await viewer.createManual(manual()),"denied");
    failure(await viewer.updateManual({id:created.id,expectedVersion:2,values:manual().values}),"denied");failure(await viewer.acceptHistorical(historical("HISTORICAL_REGISTRY")),"denied");
    const list=success(await viewer.list({}));check(list.rows.length>0);check(!JSON.stringify(list).includes("FICTIONAL-NOT-DIALABLE"));
    check(!("contact"in list.rows[0])&&!("birthdate"in list.rows[0])&&!("totalAmount"in list.rows[0]));await unchanged(before);
  });
  await scenario("unassigned user denied before data disclosure or writes",async()=>{
    const blocked=service(ids.UNASSIGNED),before=await counts();
    for(const result of [await blocked.get(created.id),await blocked.list({}),await blocked.createManual(manual()),await blocked.updateManual({id:created.id,expectedVersion:2,values:manual().values})]){
      failure(result,"denied");check(JSON.stringify(result)==='{"ok":false,"error":"denied"}');
    }
    await unchanged(before);
  });
  await scenario("disabled and missing profiles denied with verified-user boundary",async()=>{
    const before=await counts();for(const user of [ids.DISABLED,randomUUID()])failure(await service(user).createManual(manual()),"denied");
    const anonymous=createTupadPersistenceService({db:dbA,getVerifiedUser:async()=>{throw new AccessError("unauthenticated");}});
    failure(await anonymous.list({}),"denied");await unchanged(before);
  });
  await scenario("SUPER_ADMIN never bypasses a revoked actual write grant",async()=>{
    const [permission]=await maintenance`SELECT id FROM app.permissions WHERE key='tupad.update'`;
    await maintenance`DELETE FROM app.role_permissions WHERE role_id=${roleIds.SUPER_ADMIN} AND permission_id=${permission.id}`;
    try{failure(await admin.updateManual({id:created.id,expectedVersion:2,values:manual().values}),"denied");}
    finally{await maintenance`INSERT INTO app.role_permissions(role_id,permission_id) VALUES (${roleIds.SUPER_ADMIN},${permission.id})`;}
  });
  await scenario("program assignment revocation is rechecked on every request",async()=>{
    await maintenance`DELETE FROM app.user_program_assignments WHERE user_id=${ids.STAFF} AND program_key='TUPAD'`;
    try{failure(await staff.get(created.id),"denied");failure(await staff.createManual(manual()),"denied");}
    finally{await maintenance`INSERT INTO app.user_program_assignments(user_id,program_key) VALUES (${ids.STAFF},'TUPAD')`;}
  });
  await scenario("audit permission failure rolls back insertion completely",async()=>{
    const before=await counts();await maintenance.unsafe(`REVOKE INSERT (id) ON app.audit_logs FROM ${runtime}`);
    try{failure(await admin.createManual(manual()),"unavailable");await unchanged(before);}
    finally{await maintenance.unsafe(`GRANT INSERT (id) ON app.audit_logs TO ${runtime}`);}
  });
  await scenario("unexpected database errors are sanitized and edits/audit roll back",async()=>{
    const before=await counts(),record=success(await admin.get(created.id));
    await maintenance.unsafe("CREATE FUNCTION app.tp_failure_canary() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_SECRET_DIAGNOSTIC'; END; $$; REVOKE ALL ON FUNCTION app.tp_failure_canary() FROM PUBLIC; CREATE TRIGGER tp_failure_canary BEFORE INSERT ON app.audit_logs FOR EACH ROW EXECUTE FUNCTION app.tp_failure_canary()");
    try{
      const result=await admin.updateManual({id:created.id,expectedVersion:record.version,values:manual().values});
      failure(result,"unavailable");check(!JSON.stringify(result).includes("SYNTHETIC_SECRET_DIAGNOSTIC"));await unchanged(before);
      check(success(await admin.get(created.id)).version===record.version);
    }finally{await maintenance.unsafe("DROP TRIGGER tp_failure_canary ON app.audit_logs; DROP FUNCTION app.tp_failure_canary()");}
  });
  await scenario("genuine concurrent edits allow one winner without lost updates",async()=>{
    const fresh=success(await admin.createManual(manual()));const before=await counts();
    let release!:()=>void,locked!:()=>void;const held=new Promise<void>(resolve=>{release=resolve;}),ready=new Promise<void>(resolve=>{locked=resolve;});
    const ownerLock=maintenance.begin(async tx=>{await tx`SELECT id FROM app.tupad_participations WHERE id=${fresh.id} FOR UPDATE`;locked();await held;});
    await ready;
    const first=admin.updateManual({id:fresh.id,expectedVersion:1,values:manual({firstName:"Concurrent A"}).values});
    const second=service(ids.STAFF,dbB).updateManual({id:fresh.id,expectedVersion:1,values:manual({firstName:"Concurrent B"}).values});
    try{
      let waiting=0;
      for(let attempt=0;attempt<80;attempt++){
        const [row]=await bootstrap`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=${database} AND application_name IN ('e-peso-tupad-runtime-a','e-peso-tupad-runtime-b') AND wait_event_type='Lock'`;
        waiting=row.n;if(waiting===2)break;await new Promise(resolve=>setTimeout(resolve,25));
      }
      check(waiting===2);
    }finally{release();await ownerLock;}
    const outcomes=await Promise.all([first,second]);check(outcomes.filter(result=>result.ok).length===1);
    check(outcomes.some(result=>!result.ok&&result.error==="conflict"));check(success(await admin.get(fresh.id)).version===2);
    const after=await counts();check(after.records===before.records&&after.audits===before.audits+1);
  });
  await scenario("exact monetary strings, zero and maximum proposed precision round-trip",async()=>{
    for(const amount of ["0.00","0.01","0.30","999999999999.99"]){
      const fresh=success(await admin.createManual(manual({dailyWage:"0.10",totalAmount:amount})));
      const row=success(await admin.get(fresh.id));check(row.dailyWage==="0.10"&&row.totalAmount===amount&&row.status==="Pending");
    }
  });
  await scenario("database rejects excess scale, negative amounts and non-finite numeric values",async()=>{
    for(const value of ["1.009","-0.01","NaN","Infinity","1000000000000"])
      await denied(runtimeA,"UPDATE app.tupad_participations SET total_amount=$1 WHERE id=$2","23514",[value,created.id]);
    check(success(await admin.get(created.id)).version===2);
  });
  await scenario("historical registry keeps nullable fields, unsplit names and exact provenance",async()=>{
    const input=historical("HISTORICAL_REGISTRY",""," Registry ");registry=success(await admin.acceptHistorical(input));
    const row=success(await admin.get(registry.id));check(row.tupadId===null&&row.firstName===null&&row.lastName===null);
    check(row.fullName===input.originalFullName&&row.status==="Pending"&&row.daysWorked===null&&row.totalAmount===null);
    check(row.sourceFile===input.provenance.sourceFile&&row.sourceSheet===" Registry ");
  });
  await scenario("historical positive total means Released even on DIDNT WORK sheet",async()=>{
    const fresh=success(await admin.acceptHistorical(historical("HISTORICAL_PAYROLL","5700.00","DIDNT WORK")));
    const row=success(await admin.get(fresh.id));check(row.status==="Released"&&row.totalAmount==="5700.00"&&row.dailyWage===null);
  });
  await scenario("historical missing total means Pending even on PAYROLL sheet",async()=>{
    const fresh=success(await admin.acceptHistorical(historical("HISTORICAL_PAYROLL","","PAYROLL")));
    const row=success(await admin.get(fresh.id));check(row.status==="Pending"&&row.totalAmount===null);
  });
  await scenario("zero and invalid historical totals do not acquire Released status",async()=>{
    const before=await counts();failure(await admin.acceptHistorical(historical("HISTORICAL_PAYROLL","0.00")),"review_required");
    for(const amount of ["-1","NaN","1.234"])failure(await admin.acceptHistorical(historical("HISTORICAL_PAYROLL",amount)),"validation");
    failure(await admin.acceptHistorical(historical("HISTORICAL_REGISTRY","1.00")),"review_required");await unchanged(before);
  });
  await scenario("source-row replay is rejected across repeated import-run identifiers",async()=>{
    const input=historical("HISTORICAL_PAYROLL","1.00");success(await admin.acceptHistorical(input));const before=await counts();
    failure(await admin.acceptHistorical({...input,provenance:{...input.provenance,importRunId:randomUUID(),sourceFile:"RENAMED-FICTIONAL.xlsx"}}),"duplicate");await unchanged(before);
  });
  await scenario("historical ordinary editing and forged provenance are denied",async()=>{
    failure(await admin.updateManual({id:registry.id,expectedVersion:1,values:manual().values}),"review_required");
    failure(await admin.updateManual({id:created.id,expectedVersion:2,values:{...manual().values,sourceFile:"forged"}}),"validation");
    await denied(runtimeA,"UPDATE app.tupad_participations SET source_file='forged' WHERE id=$1","42501",[registry.id]);
    await denied(maintenance,"UPDATE app.tupad_participations SET source_sheet='forged' WHERE id=$1","42501",[registry.id]);
    await denied(maintenance,"UPDATE app.tupad_participations SET status='Released' WHERE id=$1","23514",[registry.id]);
  });
  await scenario("audit records remain append-only, minimized and actor-bound",async()=>{
    const rows=await maintenance`SELECT actor_kind,actor_user_id,old_values,new_values,metadata FROM app.audit_logs`;
    check(rows.length>0);check(rows.every(row=>row.actor_kind==="USER"&&Object.values(ids).includes(row.actor_user_id)&&row.old_values===null&&row.new_values===null&&row.metadata.source==="tupad_persistence"));
    check(rows.every(row=>Object.keys(row.metadata).sort().join(",")==="source,version"));
    for(const statement of ["UPDATE app.audit_logs SET metadata='{}'","DELETE FROM app.audit_logs","TRUNCATE app.audit_logs"])await denied(maintenance,statement);
  });
  await scenario("bounded authorized pagination, literal search and summary-only responses",async()=>{
    for(let index=0;index<15;index++)success(await admin.createManual(manual({tupadId:`PAGING-${String(index).padStart(2,"0")}`,status:index%2?"Approved":"Pending"})));
    const first=success(await viewer.list({search:"PAGING-",sort:"tupadId",direction:"asc"}));
    const second=success(await viewer.list({search:"PAGING-",sort:"tupadId",direction:"asc",page:2}));
    check(first.total===15&&first.rows.length===10&&second.rows.length===5);check(first.rows[0].tupadId==="PAGING-00"&&second.rows[0].tupadId==="PAGING-10");
    check(new Set([...first.rows,...second.rows].map(row=>row.id)).size===15);
    check(success(await viewer.list({search:"PAGING-",status:"Approved"})).total===7);
    success(await admin.createManual(manual({tupadId:"LITERAL%_"})));
    check(success(await viewer.list({search:"%_"})).total===1);check(success(await viewer.list({search:"' OR 1=1 --"})).total===0);
    failure(await viewer.list({pageSize:10000}),"validation");failure(await viewer.list({sort:"contact"}),"validation");
  });
  await scenario("invalid identifiers and unavailable verified-user service reveal no internals",async()=>{
    failure(await admin.get("../invalid"),"validation");failure(await admin.get(randomUUID()),"not_found");
    const unavailable=createTupadPersistenceService({db:dbA,getVerifiedUser:async()=>{throw new Error("SYNTHETIC_SECRET_DIAGNOSTIC");}});
    const result=await unavailable.get(created.id);failure(result,"unavailable");check(JSON.stringify(result)==='{"ok":false,"error":"unavailable"}');
  });
  await scenario("future columns fail closed without breaking explicit projections",async()=>{
    await maintenance.unsafe("ALTER TABLE app.tupad_participations ADD COLUMN private_canary text");
    await denied(runtimeA,"SELECT private_canary FROM app.tupad_participations");
    success(await admin.get(created.id));success(await admin.createManual(manual()));
    for(const privilege of ["SELECT","INSERT","UPDATE"]){const [row]=await maintenance`SELECT has_column_privilege(${runtime},'app.tupad_participations','private_canary',${privilege}) AS allowed`;check(!row.allowed);}
  });
  await scenario("concurrent duplicate submissions produce one record and one audit",async()=>{
    const input=manual(),before=await counts();const outcomes=await Promise.all([admin.createManual(input),service(ids.STAFF,dbB).createManual(input)]);
    check(outcomes.filter(result=>result.ok).length===1);check(outcomes.some(result=>!result.ok&&["duplicate","conflict"].includes(result.error)));
    const after=await counts();check(after.records===before.records+1&&after.audits===before.audits+1);
  });
  if(argumentsOnly.endsWith(" --next-actions"))await runNextActionBrowser({database,runtime,password:runtimePassword,ids,maintenance,scenario,check,counts});
  await guard(runtimeA,database,runtime);
  process.stdout.write(JSON.stringify({isolation:"verified",transport:"private Unix socket; no TLS claim",scenarios:results.length,passed:results.filter(row=>row.result==="passed").length,
    failed:results.filter(row=>row.result==="failed").length,assertions,liveDatabaseAccess:false,applicationUiChanged:false,
    retainedFixtureDatabase:database,retainedFixtureRoles:[owner,runtime],temporaryCredentialPlaintextPersisted:false})+"\n");
  if(results.some(row=>row.result==="failed"))process.exitCode=1;
}
void main().catch(error=>{process.stderr.write(JSON.stringify({error:"ISOLATED_TUPAD_VERIFICATION_STOPPED",code:code(error)})+"\n");process.exitCode=1;})
  .finally(async()=>{
    const closed=await Promise.allSettled(clients.map(client=>client.end({timeout:3})));
    if(closed.some(result=>result.status==="rejected")){
      process.stderr.write("ISOLATED_CLIENT_CLOSE_FAILED\n");process.exitCode=1;
    }
  });
