/** Explicit disposable-only combined migration/permission readiness runner.
 * Reuses --isolated-spes and its existing container/socket/cluster preflight.
 * NEVER loads .env, repairs container state, starts a server or falls back.
 * Auth identities are SQL stubs, NOT genuine Supabase accounts.
 */
import { createHash, randomUUID } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import * as foundation from "../../src/db/schema";
import { seedFoundation } from "../../src/db/seed";
import { candidateMigrationPlan } from "../../src/db/integration/migration-plan";
import { runtimeRights } from "../../src/db/integration/candidates";
import { verifyIsolatedRuntime } from "../../src/db/integration/runtime-gate";
import { IntegrationReadinessError } from "../../src/db/integration/configuration";
import { isolatedSpesBinding } from "../../src/db/integration/spes-binding";
import { createSpesPersistenceService } from "../../src/features/spes/persistence/service";
import { spesFormDefaults } from "../../src/features/spes/form-validation";
import { createSpesFixture, closeSpesFixture } from "../spes-persistence/fixture";

let assertions=0,stage="isolation",passed=0;
const assertionCounts={isolation:0,configuration:0,sql:0};
let catalogFailure: {query:number;code:string}|undefined;
// Test-only transport observation: retain SQLSTATE and statement ordinal, never
// SQL text, parameters, connection options or the original driver error.
function observeCatalog(client:postgres.Sql):postgres.Sql {
  return new Proxy(client,{get(target,key){
    if(key!=="begin")return Reflect.get(target,key);
    return (mode:string,run:(tx:postgres.TransactionSql)=>Promise<unknown>)=>target.begin(mode,async tx=>{
      let query=0;
      const observed=new Proxy(tx,{apply(statement,thisArg,args){
        const ordinal=++query;
        return Reflect.apply(statement,thisArg,args).catch((error:unknown)=>{
          const code=(error as {code?:unknown})?.code;
          catalogFailure={query:ordinal,code:typeof code==="string"&&/^[A-Z0-9]{5}$/.test(code)?code:"CATALOG_QUERY_FAILED"};
          throw error;
        });
      }});
      return run(observed);
    });
  }});
}
function check(value:unknown):asserts value {assertions++;assertionCounts[stage==="isolation"?"isolation":"sql"]++;if(!value)throw new Error("READINESS_ASSERTION_FAILED");}
function checkSql(value:unknown):asserts value {assertions++;assertionCounts.sql++;if(!value)throw new Error("READINESS_ASSERTION_FAILED");}
function result(name:string){passed++;process.stdout.write(JSON.stringify({scenario:name,result:"passed"})+"\n");}
async function main(){
  // The preflight precedes all SQL, including role creation. Existing test
  // resources must not be reset/deleted merely to get past this boundary.
  const f=await createSpesFixture(check,checkSql);stage="disposable-sql";
  const {maintenance,runtimeA,owner,runtime}=f,ownerDb=drizzle(maintenance,{schema:foundation,logger:false});
  const migrationOptions={migrationsFolder:"drizzle",migrationsSchema:"drizzle",migrationsTable:"__drizzle_migrations"};
  await maintenance.unsafe("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY)");
  await migrate(ownerDb,migrationOptions);
  const foundationHistory=await maintenance`SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at`;
  const committed=readMigrationFiles({migrationsFolder:"drizzle"});
  check(foundationHistory.length===committed.length&&foundationHistory.every((row,index)=>row.hash===committed[index].hash&&Number(row.created_at)===committed[index].folderMillis));
  const plan=candidateMigrationPlan(process.cwd());
  await maintenance.unsafe("CREATE SCHEMA integration_fixture; CREATE TABLE integration_fixture.candidates(module text PRIMARY KEY, position int NOT NULL UNIQUE, hash text NOT NULL); CREATE TABLE integration_fixture.state(singleton boolean PRIMARY KEY CHECK(singleton), fingerprint text NOT NULL); REVOKE ALL ON SCHEMA integration_fixture FROM PUBLIC");
  async function fingerprint(tx:postgres.TransactionSql){
    const columns=await tx`SELECT c.relname,a.attname,a.attnum,format_type(a.atttypid,a.atttypmod) AS type,a.attnotnull,pg_get_expr(d.adbin,d.adrelid) AS default_value
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
      WHERE n.nspname='app' AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped ORDER BY c.relname,a.attnum`;
    const constraints=await tx`SELECT c.relname,k.conname,pg_get_constraintdef(k.oid) AS definition FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='app' ORDER BY c.relname,k.conname`;
    const indexes=await tx`SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='app' ORDER BY tablename,indexname`;
    const triggers=await tx`SELECT c.relname,t.tgname,pg_get_triggerdef(t.oid) AS definition FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='app' AND NOT t.tgisinternal ORDER BY c.relname,t.tgname`;
    const functions=await tx`SELECT p.proname,pg_get_functiondef(p.oid) AS definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='app' ORDER BY p.proname,p.oid`;
    const enums=await tx`SELECT t.typname,e.enumlabel,e.enumsortorder FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace JOIN pg_enum e ON e.enumtypid=t.oid WHERE n.nspname='app' ORDER BY t.typname,e.enumsortorder`;
    return createHash("sha256").update(JSON.stringify({columns,constraints,indexes,triggers,functions,enums})).digest("hex");
  }
  async function apply(){
    await maintenance.begin(async tx=>{
      await tx`SELECT pg_advisory_xact_lock(143119291,1)`;
      const installed=await tx`SELECT module,position,hash FROM integration_fixture.candidates ORDER BY position FOR UPDATE`;
      check(installed.length<=plan.length);
      for(const [index,row] of installed.entries())check(row.module===plan[index].module&&row.position===plan[index].order&&row.hash===plan[index].sha256);
      const [state]=await tx`SELECT fingerprint FROM integration_fixture.state WHERE singleton=true FOR UPDATE`;
      if(installed.length){if(state?.fingerprint!==await fingerprint(tx))throw new Error("ISOLATED_SCHEMA_DRIFT");check(true);}
      else check(!state);
      for(const candidate of plan.slice(installed.length)){
        await tx.unsafe(candidate.sql);
        await tx`INSERT INTO integration_fixture.candidates(module,position,hash) VALUES (${candidate.module},${candidate.order},${candidate.sha256})`;
      }
      if(installed.length!==plan.length){const value=await fingerprint(tx);await tx`INSERT INTO integration_fixture.state(singleton,fingerprint) VALUES (true,${value}) ON CONFLICT(singleton) DO UPDATE SET fingerprint=EXCLUDED.fingerprint`;}
    });
  }
  async function shape(){return await maintenance`SELECT c.relname,a.attname,a.attnum,format_type(a.atttypid,a.atttypmod) AS type,a.attnotnull
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid
    WHERE n.nspname='app' AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped ORDER BY c.relname,a.attnum`;}
  await apply();const first=JSON.stringify(await shape());await apply();await migrate(ownerDb,migrationOptions);
  check(first===JSON.stringify(await shape()));
  check(JSON.stringify(foundationHistory)===JSON.stringify(await maintenance`SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at`));
  check((await maintenance`SELECT count(*)::int AS n FROM integration_fixture.candidates`)[0].n===10);
  // Fresh task-owned canary only: schema drift must not be masked by ledger
  // skipping. Removing this empty index restores exactly the preceding shape.
  await maintenance.unsafe("CREATE INDEX readiness_drift_canary ON app.spes_applications(id)");
  let driftDenied=false;try{await apply();}catch{driftDenied=true;}check(driftDenied);
  await maintenance.unsafe("DROP INDEX app.readiness_drift_canary");await apply();
  for(const candidate of plan){
    const [row]=await maintenance`SELECT c.relowner=(SELECT oid FROM pg_roles WHERE rolname=${owner}) AS owned FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='app' AND c.relname=${candidate.table}`;check(row?.owned);
  }
  result("ten ordered candidates, maintenance ownership, repeatable ledger and unchanged foundation history");
  const seeded=await seedFoundation(ownerDb);check(seeded.rolesCreated===5&&seeded.grantsCreated===219);
  const ids={staff:randomUUID(),viewer:randomUUID(),disabled:randomUUID(),unassigned:randomUUID()};
  const roles=Object.fromEntries((await maintenance`SELECT id,key FROM app.roles`).map(row=>[row.key,row.id]));
  for(const [name,id] of Object.entries(ids)){
    await maintenance`INSERT INTO auth.users(id) VALUES (${id})`;
    await ownerDb.insert(foundation.profiles).values({id,fullName:"Fictional integration operator",username:`readiness.${name}`,roleId:roles[name==="viewer"?"VIEWER":"STAFF"],accountStatus:name==="disabled"?"DISABLED":"ACTIVE"});
    if(name!=="unassigned")await ownerDb.insert(foundation.userProgramAssignments).values({userId:id,programKey:"SPES"});
  }
  await maintenance.unsafe(`GRANT USAGE ON SCHEMA app TO ${runtime}; GRANT USAGE ON TYPE app.spes_status TO ${runtime}`);
  for(const [table,matrix] of Object.entries(runtimeRights(["spes"])))for(const [right,columns] of Object.entries(matrix))
    await maintenance.unsafe(`GRANT ${right.toUpperCase()} (${columns.join(",")}) ON app.${table} TO ${runtime}`);
  async function denied(statement:string){let code="";try{await runtimeA.begin(async tx=>{await tx.unsafe(statement);throw new Error("UNEXPECTED_ALLOWED");});}catch(error){code=String((error as {code?:string}).code??"");}check(code==="42501");}
  for(const statement of ["CREATE SCHEMA forbidden","CREATE TEMP TABLE forbidden(id int)","ALTER TABLE app.spes_applications ADD COLUMN forbidden text","DELETE FROM app.spes_applications","TRUNCATE app.spes_applications","SELECT * FROM app.audit_logs","SELECT * FROM auth.users","SELECT * FROM drizzle.__drizzle_migrations","SELECT * FROM integration_fixture.candidates",`SET ROLE ${owner}`,"CREATE ROLE forbidden","UPDATE app.profiles SET account_status='DISABLED'"])
    await denied(statement);
  // PostgreSQL may warn rather than throw for a non-owner's ineffective GRANT.
  // Assert the resulting privilege state, not a presumed error code.
  try{await runtimeA.unsafe(`GRANT ALL ON app.spes_applications TO ${runtime}`);}catch(error){check((error as {code?:string}).code==="42501");}
  const [selfGrant]=await maintenance`SELECT has_table_privilege(${runtime},'app.spes_applications','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS broad,has_column_privilege(${runtime},'app.spes_applications','id','SELECT WITH GRANT OPTION') AS delegated`;
  check(!selfGrant.broad&&!selfGrant.delegated);
  result("writable-transaction ACL denials: DDL, TEMP, escalation, unrelated records and audit reads");
  const db=drizzle(runtimeA,{schema:foundation,logger:false});
  const service=(id:string)=>createSpesPersistenceService({db,getVerifiedUser:async()=>({id})});
  const input={submissionId:randomUUID(),values:{...spesFormDefaults(),studentName:"Fictional readiness student",allowance:"123.45"}};
  const created=await service(ids.staff).createApplication(input);check(created.ok);
  const record=await service(ids.viewer).get(created.data.id);check(record.ok&&record.data.allowance==="123.45");
  const edited=await service(ids.staff).updateApplication({id:created.data.id,expectedVersion:1,values:{...input.values,allowance:"0.01"}});check(edited.ok&&edited.data.version===2);
  const stale=await service(ids.staff).updateApplication({id:created.data.id,expectedVersion:1,values:input.values});check(!stale.ok&&stale.error==="conflict");
  const duplicate=await service(ids.staff).createApplication(input);check(!duplicate.ok&&duplicate.error==="duplicate");
  for(const id of [ids.viewer,ids.disabled,ids.unassigned]){const reply=await service(id).createApplication({...input,submissionId:randomUUID()});check(!reply.ok&&reply.error==="denied");}
  result("restricted per-database service operations, decimal precision, version checks and account/assignment denials");
  const before=(await maintenance`SELECT count(*)::int AS n FROM app.spes_applications`)[0].n;
  await maintenance.unsafe("ALTER TABLE app.audit_logs ADD CONSTRAINT readiness_audit_failure CHECK(action <> 'CREATE') NOT VALID");
  const rollback=await service(ids.staff).createApplication({...input,submissionId:randomUUID()});check(!rollback.ok);
  check((await maintenance`SELECT count(*)::int AS n FROM app.spes_applications`)[0].n===before);
  await maintenance.unsafe("ALTER TABLE app.audit_logs DROP CONSTRAINT readiness_audit_failure");
  for(const statement of ["UPDATE app.audit_logs SET action='UPDATE'","DELETE FROM app.audit_logs","TRUNCATE app.audit_logs"])await denied(statement);
  result("transactional audit failure rolls back its record; runtime cannot mutate audit history");
  // Do not revoke PUBLIC rights in ANY existing database to make the strict
  // cross-database gate pass. Report that limitation instead of weakening it.
  let strict=false;
  try{await verifyIsolatedRuntime(observeCatalog(runtimeA),{database:f.database,role:runtime},["spes"]);strict=true;}
  catch(error){if(!(error instanceof IntegrationReadinessError)||error.category!=="privileges")throw error;}
  const bound=await isolatedSpesBinding(runtimeA,{database:f.database,role:runtime},async()=>({id:ids.staff})).get(created.data.id);
  check(strict?bound.ok:!bound.ok&&bound.error==="unavailable");
  if(strict)result("strict effective-privilege gate and injected binding accepted");
  else process.stdout.write(JSON.stringify({scenario:"strict cluster-wide effective-privilege gate",result:"blocked",reason:"PUBLIC_OR_EFFECTIVE_PRIVILEGES_REQUIRE_SEPARATE_REVIEW"})+"\n");
  if(strict){
    // Exercise the sequence branch with a real sequence, not just an empty
    // catalog. Restoring the fixture precedes any subsequent acceptance check.
    await maintenance.unsafe(`CREATE SEQUENCE app.readiness_sequence_canary; GRANT USAGE ON SEQUENCE app.readiness_sequence_canary TO ${runtime}`);
    try {
      let rejected=false;
      try{await verifyIsolatedRuntime(runtimeA,{database:f.database,role:runtime},["spes"]);}
      catch(error){rejected=error instanceof IntegrationReadinessError&&error.category==="privileges";}
      check(rejected);
    }finally{await maintenance.unsafe("DROP SEQUENCE app.readiness_sequence_canary");}
    await verifyIsolatedRuntime(runtimeA,{database:f.database,role:runtime},["spes"]);check(true);
    result("real sequence privileges are rejected; restored catalog is accepted");
  }
  let elevatedRejected=false;
  try{await verifyIsolatedRuntime(maintenance,{database:f.database,role:runtime},["spes"]);}
  catch(error){elevatedRejected=error instanceof IntegrationReadinessError&&error.category==="target";}
  // This is deliberately a client-configuration check, not a SQL assertion.
  assertions++;assertionCounts.configuration++;
  if(!elevatedRejected)throw new Error("ELEVATED_CLIENT_ACCEPTED");
  const invalid=postgres({host:"/tmp/e-peso-lp-socket.H50yECIx/s",port:5432,database:f.database,username:runtime,password:randomUUID(),ssl:false,prepare:false,max:1,connect_timeout:3,debug:false,onnotice(){}});
  try {
    let code="";try{await invalid`SELECT 1`;}catch(error){const value=(error as {code?:unknown})?.code;if(typeof value==="string")code=value;}
    check(code==="28P01");
  }finally{await invalid.end({timeout:3});}
  result("invalid credentials fail actual SCRAM authentication; maintenance client is refused as runtime before SQL");
  await f.guard(runtimeA,f.database,runtime);
  process.stdout.write(JSON.stringify({passed,assertions,isolationAssertions:assertionCounts.isolation,configurationAssertions:assertionCounts.configuration,sqlAssertions:assertionCounts.sql,failedAssertions:0,strictRuntimeAccepted:strict,authentication:"mocked SQL identities",hostedAccess:false})+"\n");
  if(!strict)process.exitCode=2;
}
void main().catch(error=>{
  // Never print child-process stdout/stderr, SQL parameters, credential-bearing
  // errors, fixture role names or generated passwords.
  const raw=(error as {code?:unknown})?.code;
  process.stderr.write(JSON.stringify({result:stage==="isolation"?"blocked":"failed",stage,code:typeof raw==="string"&&/^[A-Z0-9]{5}$/.test(raw)?raw:"ISOLATED_READINESS_STOPPED",category:error instanceof IntegrationReadinessError?error.category:undefined,catalogFailure,passed,assertions,hostedAccess:false})+"\n");process.exitCode=stage==="isolation"?2:1;
}).finally(async()=>{try{await closeSpesFixture();}catch{process.stderr.write("ISOLATED_READINESS_CLOSE_FAILED\n");process.exitCode=1;}});
