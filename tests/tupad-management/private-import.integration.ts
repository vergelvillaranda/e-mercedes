import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import * as foundation from "../../src/db/schema";
import { seedFoundation } from "../../src/db/seed";
import { createPrivateTupadImporter } from "../../src/features/tupad/management/private-import-executor";
import { privateImportMigrationArtifacts, PRIVATE_IMPORT_RIGHTS, verifyPrivateImportTarget } from "../../src/features/tupad/management/private-import-gate";
import { privateImportFixture } from "./private-import-fixtures";
import { createT3Disposable } from "./disposable";
import { tupadActivationPlan } from "../../src/features/tupad/management/activation-plan";
import { runTupadReadAdapterChecks } from "./read-adapter.integration";

let assertions=0,passed=0,failed=0;
function check(value:unknown):asserts value{assertions++;if(!value)throw new Error('SYNTHETIC_ASSERTION_FAILED');}
async function scenario(name:string,run:()=>Promise<void>){try{await run();passed++;process.stdout.write(JSON.stringify({scenario:name,result:'passed'})+'\n');}catch(error){failed++;process.stdout.write(JSON.stringify({scenario:name,result:'failed',code:(error as {code?:string})?.code&&/^[a-zA-Z0-9_]{1,40}$/.test((error as {code:string}).code)?(error as {code:string}).code:'SANITIZED_FAILURE'})+'\n');}}
async function main(){
  for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|^PG/.test(key))delete process.env[key];
  const artifacts=process.argv.includes('--read-adapter')?tupadActivationPlan(process.cwd()):privateImportMigrationArtifacts(process.cwd());
  const fixture=await createT3Disposable();
  const {maintenance,runtimeA,runtimeB,runtime,owner}=fixture;
  try{
    process.stdout.write(JSON.stringify({isolation:'verified fresh disposable cluster',network:'none',transport:'private Unix socket; TLS not applicable',hostedAccess:false,auth:'mocked synthetic operator'})+'\n');
    const db=drizzle(maintenance,{schema:foundation,logger:false});
    await maintenance.unsafe('CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY)');
    await migrate(db,{migrationsFolder:'drizzle',migrationsSchema:'drizzle',migrationsTable:'__drizzle_migrations'});
    if(process.argv.includes('--read-adapter'))await scenario('normalized migrations reject missing enum/table dependencies without changing foundation history',async()=>{
      for(const index of [3,4,5]){
        let rejected=false;try{await maintenance.begin(tx=>tx.unsafe(artifacts[index].sql));}catch(error){rejected=['42704','42P01'].includes((error as {code:string}).code);}check(rejected);
      }
      const [leftovers]=await maintenance`SELECT count(*)::int AS n FROM pg_tables WHERE schemaname='app' AND tablename LIKE 'tupad%'`;check(leftovers.n===0);
      check((await maintenance`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`)[0].n===2);
    });
    for(const [index,item]of artifacts.slice(2).entries()){
      await maintenance.begin(tx=>tx.unsafe(item.sql));
      if(index===3)for(const [ordinal,applied]of artifacts.slice(2).entries())await maintenance`INSERT INTO app.tupad_private_migration_ledger(ordinal,file,sha256) VALUES (${ordinal+1},${applied.file},${applied.hash})`;
    }
    await seedFoundation(db);
    const roles=Object.fromEntries((await maintenance`SELECT id,key FROM app.roles`).map(row=>[row.key,row.id]));
    const ids=Object.fromEntries(['SUPER_ADMIN','STAFF','DISABLED'].map(role=>[role,randomUUID()]));
    for(const [role,id]of Object.entries(ids)){
      await maintenance`INSERT INTO auth.users(id) VALUES (${id})`;
      await db.insert(foundation.profiles).values({id,fullName:'Fictional T5 Operator',username:'synthetic_t5_'+role.toLowerCase(),roleId:roles[role==='DISABLED'?'SUPER_ADMIN':role],accountStatus:role==='DISABLED'?'DISABLED':'ACTIVE'});
      await db.insert(foundation.userProgramAssignments).values({userId:id,programKey:'TUPAD'});
    }
    const quote=(name:string)=>{if(!/^[a-z_][a-z0-9_]*$/.test(name))throw Error('FIXTURE_IDENTIFIER_REFUSED');return '"'+name+'"';};
    await maintenance.unsafe(`GRANT USAGE ON SCHEMA app,drizzle TO ${quote(runtime)}; GRANT USAGE ON TYPE app.tupad_status TO ${quote(runtime)}`);
    for(const [table,matrix]of Object.entries(PRIVATE_IMPORT_RIGHTS))for(const [permission,columns]of Object.entries(matrix))await maintenance.unsafe(`GRANT ${permission.toUpperCase()} (${columns.map(quote).join(',')}) ON ${table.split('.').map(quote).join('.')} TO ${quote(runtime)}`);
    const target={kind:'disposable' as const,database:fixture.database,role:runtime,socket:fixture.socket};
    const {plan}=privateImportFixture();
    const input=()=>({requestId:randomUUID(),confirm:'IMPORT REVIEWED SOURCE ROWS'});
    const importer=(actor='SUPER_ADMIN',client=runtimeA)=>createPrivateTupadImporter({client,target,root:process.cwd(),getVerifiedUser:async()=>({id:ids[actor]})});
    const counts=async()=>JSON.stringify((await maintenance`SELECT (SELECT count(*)::int FROM app.tupad_records) AS records,(SELECT count(*)::int FROM app.tupad_people) AS people,(SELECT count(*)::int FROM app.tupad_import_review_events) AS reviews,(SELECT count(*)::int FROM app.tupad_private_import_executions) AS executions,(SELECT count(*)::int FROM app.tupad_private_import_rows) AS source_rows,(SELECT count(*)::int FROM app.audit_logs) AS audits,(SELECT count(*)::int FROM app.tupad_import_runs) AS runs`)[0]);
    const deny=(value:{ok:boolean;error?:string},error:string)=>check(!value.ok&&value.error===error);
    const warning=plan.rows.filter(row=>row.validation==='warning');
    const review=(index:number,disposition='approve',expectedRevision=0)=>({requestId:randomUUID(),sourceFile:warning[index].sourceFile,sourceSheet:warning[index].sourceSheet,sourceRow:warning[index].sourceRow,expectedRevision,disposition,reason:'Synthetic source review; no identity merge or status inference'});

    await scenario('restricted importer, separate maintenance ownership and six hash-pinned migrations',async()=>{
      await verifyPrivateImportTarget(runtimeA,target,process.cwd());check(true);
      const tables=await maintenance`SELECT tableowner FROM pg_tables WHERE schemaname='app'`;check(tables.every(row=>row.tableowner===owner));
      const [p]=await maintenance`SELECT has_database_privilege(${runtime},current_database(),'TEMP') AS temp,has_database_privilege(${runtime},current_database(),'CREATE') AS ddl`;check(!p.temp&&!p.ddl);
    });
    await scenario('unreviewed warnings cannot write a run, record or deferred placeholder',async()=>{
      const before=await counts();deny(await importer().execute(plan,input()),'review');check(await counts()===before);
    });
    await scenario('wrong target, elevated role and original-source gates fail before writes',async()=>{
      const before=await counts();deny(await importer('SUPER_ADMIN',maintenance).execute(plan,input()),'target');
      deny(await importer().execute({...plan,sourceKind:'operator-original'},input()),'hosted_closed');
      const changed=createPrivateTupadImporter({client:runtimeA,target:{...target,database:'postgres'},root:process.cwd(),getVerifiedUser:async()=>({id:ids.SUPER_ADMIN})});deny(await changed.execute(plan,input()),'target');check(await counts()===before);
    });
    await scenario('invalid synthetic credentials and unexpected identity errors return only safe categories',async()=>{
      const before=await counts();
      const bad=postgres({host:fixture.socket,database:fixture.database,username:runtime,password:'synthetic-invalid-password',ssl:false,prepare:false,max:1,connect_timeout:2,onnotice(){}});
      try{const result=await importer('SUPER_ADMIN',bad).execute(plan,input());deny(result,'unavailable');check(JSON.stringify(result)==='{"ok":false,"error":"unavailable"}');}finally{await bad.end({timeout:1});}
      const broken=createPrivateTupadImporter({client:runtimeA,target,root:process.cwd(),getVerifiedUser:async()=>{throw Error('SYNTHETIC-PRIVATE-AUTH-DETAIL');}});
      deny(await broken.execute(plan,input()),'unavailable');check(await counts()===before);
    });
    await scenario('STAFF, disabled profiles and revoked actual import grants deny review',async()=>{
      const before=await counts();for(const actor of ['STAFF','DISABLED']){deny(await importer(actor).review(plan,review(0)),'authorization');deny(await importer(actor).execute(plan,input()),'authorization');}
      const [permission]=await maintenance`SELECT id FROM app.permissions WHERE key='tupad.import'`;
      await maintenance`DELETE FROM app.role_permissions WHERE role_id=${roles.SUPER_ADMIN} AND permission_id=${permission.id}`;
      try{deny(await importer().review(plan,review(0)),'authorization');}finally{await maintenance`INSERT INTO app.role_permissions(role_id,permission_id) VALUES (${roles.SUPER_ADMIN},${permission.id})`;}
      check(await counts()===before);
    });
    await scenario('forged reviewer/timestamp, bad source reference and missing reason are refused',async()=>{
      const before=await counts();for(const extra of [{reviewerId:ids.STAFF},{reviewedAt:'2026-01-01'},{reason:''}])deny(await importer().review(plan,{...review(0),...extra}),'validation');
      deny(await importer().review(plan,{...review(0),sourceSheet:'PAYROLL '}),'review');check(await counts()===before);
    });
    await scenario('review audit failure rolls back the disposition and preserves pending state',async()=>{
      const before=await counts();
      await maintenance.unsafe("CREATE FUNCTION app.t5_reject_review() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic failure' USING ERRCODE='42501'; END; $$; REVOKE ALL ON FUNCTION app.t5_reject_review() FROM PUBLIC; CREATE TRIGGER t5_reject_review BEFORE INSERT ON app.audit_logs FOR EACH ROW WHEN (NEW.entity_type='tupad_import_review') EXECUTE FUNCTION app.t5_reject_review()");
      try{deny(await importer().review(plan,review(0)),'unavailable');}finally{await maintenance.unsafe('DROP TRIGGER t5_reject_review ON app.audit_logs; DROP FUNCTION app.t5_reject_review()');}
      check(await counts()===before);
    });
    await scenario('server-timestamped reviews preserve reasons, exact rows and explicit deferral',async()=>{
      for(let index=0;index<warning.length;index++)check((await importer().review(plan,review(index,index===0?'defer':'approve'))).ok);
      const rows=await maintenance`SELECT reviewer_id,reason,reviewed_at,source_file,source_sheet,source_row,source_artifact_sha256 FROM app.tupad_import_review_events`;
      check(rows.length===warning.length&&rows.every(row=>row.reviewer_id===ids.SUPER_ADMIN&&row.reason.startsWith('Synthetic source review')&&Number.isFinite(new Date(row.reviewed_at).getTime())&&row.source_artifact_sha256===plan.artifacts[row.source_file]));
      check(rows.some(row=>row.source_sheet==='2024 '));
    });
    await scenario('concurrent review changes use expected revision; prior history remains immutable',async()=>{
      const first=review(1,'approve',1),results=await Promise.all([importer().review(plan,first),importer('SUPER_ADMIN',runtimeB).review(plan,{...first,requestId:randomUUID()})]);
      check(results.filter(result=>result.ok).length===1);check(results.filter(result=>!result.ok).every(result=>!result.ok&&result.error==='conflict'));
      const before=await counts();deny(await importer().review(plan,review(1,'defer',1)),'conflict');check(await counts()===before);
    });
    await scenario('catalog rejects PUBLIC TEMP, missing privileges, migration drift and disabled guards',async()=>{
      const before=await counts();
      await maintenance.unsafe(`GRANT TEMP ON DATABASE ${quote(fixture.database)} TO PUBLIC`);
      try{deny(await importer().execute(plan,input()),'privileges');}finally{await maintenance.unsafe(`REVOKE TEMP ON DATABASE ${quote(fixture.database)} FROM PUBLIC`);}
      await maintenance.unsafe(`REVOKE INSERT (reason) ON app.tupad_import_review_events FROM ${quote(runtime)}`);
      try{deny(await importer().execute(plan,input()),'privileges');}finally{await maintenance.unsafe(`GRANT INSERT (reason) ON app.tupad_import_review_events TO ${quote(runtime)}`);}
      await maintenance`UPDATE drizzle.__drizzle_migrations SET hash=${'0'.repeat(64)} WHERE hash=${artifacts[0].hash}`;
      try{deny(await importer().execute(plan,input()),'migrations');}finally{await maintenance`UPDATE drizzle.__drizzle_migrations SET hash=${artifacts[0].hash} WHERE hash=${'0'.repeat(64)}`;}
      await maintenance.unsafe('ALTER TABLE app.tupad_private_import_rows DISABLE TRIGGER tupad_private_no_truncate');
      try{deny(await importer().execute(plan,input()),'migrations');}finally{await maintenance.unsafe('ALTER TABLE app.tupad_private_import_rows ENABLE TRIGGER tupad_private_no_truncate');}
      await maintenance.unsafe('ALTER TABLE app.tupad_records DROP CONSTRAINT tupad_managed_source_row_unique');
      try{deny(await importer().execute(plan,input()),'migrations');}finally{await maintenance.unsafe('ALTER TABLE app.tupad_records ADD CONSTRAINT tupad_managed_source_row_unique UNIQUE(source_file,source_artifact_sha256,source_sheet,source_row)');}
      check(await counts()===before);
    });
    await scenario('audit failure rolls back every person, source row, run and execution; retry is safe',async()=>{
      const before=await counts();
      await maintenance.unsafe("CREATE FUNCTION app.t5_reject_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC-PRIVATE-ERROR' USING ERRCODE='42501'; END; $$; REVOKE ALL ON FUNCTION app.t5_reject_audit() FROM PUBLIC; CREATE TRIGGER t5_reject_audit BEFORE INSERT ON app.audit_logs FOR EACH ROW WHEN (NEW.action='IMPORT') EXECUTE FUNCTION app.t5_reject_audit()");
      try{const result=await importer().execute(plan,input());deny(result,'unavailable');check(JSON.stringify(result)==='{"ok":false,"error":"unavailable"}');}finally{await maintenance.unsafe('DROP TRIGGER t5_reject_audit ON app.audit_logs; DROP FUNCTION app.t5_reject_audit()');}
      check(await counts()===before);
    });
    await scenario('transactional import plus deferred equals all sources, preserving classifications and null decisions',async()=>{
      const results=await Promise.all([importer().execute(plan,input()),importer('SUPER_ADMIN',runtimeB).execute(plan,input())]);
      const result=results.find(result=>result.ok&&!result.data.alreadyApplied);check(result?.ok);check(result.data.imported===57&&result.data.deferred===1&&result.data.sourceRecords===58);
      check(results.every(result=>result.ok||result.error==='conflict'));
      const [rows]=await maintenance`SELECT count(*)::int AS n,count(*) FILTER(WHERE application_decision IS NOT NULL OR workflow_status IS NOT NULL OR payment_status IS NOT NULL OR registration_state IS NOT NULL)::int AS invented,count(DISTINCT person_id)::int AS people FROM app.tupad_records`;
      check(rows.n===57&&rows.invented===0&&rows.people===57);
      const [ledger]=await maintenance`SELECT count(*)::int AS n,count(*) FILTER(WHERE disposition='deferred')::int AS d FROM app.tupad_private_import_rows`;check(ledger.n===58&&ledger.d===1);
      const [audits]=await maintenance`SELECT count(*)::int AS n FROM app.audit_logs WHERE action='IMPORT'`;check(audits.n===57);
      const [source]=await maintenance`SELECT count(DISTINCT batch_id)::int AS batches FROM app.tupad_records WHERE source_file='2026Record300_292.xlsx'`;check(source.batches===1);
      const [payroll]=await maintenance`SELECT daily_wage::text AS wage,total_amount::text AS total FROM app.tupad_records WHERE daily_wage IS NOT NULL LIMIT 1`;check(payroll.wage==='570.25'&&payroll.total==='5702.50');
    });
    await scenario('retries reconcile exact rows; new requests cannot duplicate a completed import or revise its reviews',async()=>{
      const before=await counts(),result=await importer().execute(plan,input());check(result.ok&&result.data.alreadyApplied);check(await counts()===before);
      deny(await importer().review(plan,review(0,'approve',1)),'conflict');check(await counts()===before);
    });
    await scenario('reconciliation detects changed stored content rather than accepting a count-only match',async()=>{
      const [person]=await maintenance`SELECT id,first_name FROM app.tupad_people LIMIT 1`;
      await maintenance`UPDATE app.tupad_people SET first_name='Fictional corrupted value' WHERE id=${person.id}`;
      try{deny(await importer().execute(plan,input()),'reconciliation');}finally{await maintenance`UPDATE app.tupad_people SET first_name=${person.first_name} WHERE id=${person.id}`;}
    });
    await scenario('append-only guards and importer DDL/deletion/Auth denial remain enforced',async()=>{
      const statements=['CREATE TEMP TABLE forbidden_t5(id int)','CREATE TABLE app.forbidden_t5(id int)','DELETE FROM app.tupad_records','TRUNCATE app.tupad_records','SELECT * FROM auth.users','SELECT * FROM app.audit_logs'];
      for(const statement of statements){let denied=false;try{await runtimeA.begin(tx=>tx.unsafe(statement));}catch(error){denied=(error as {code?:string}).code==='42501';}check(denied);}
      // CASCADE includes only this fixture's dependent private ledgers; otherwise
      // FK prechecks can stop TRUNCATE before its append-only trigger is reached.
      for(const table of ['tupad_import_review_events','tupad_private_import_rows','tupad_private_import_executions','tupad_private_migration_ledger'])for(const statement of [`DELETE FROM app.${table}`,`TRUNCATE app.${table} CASCADE`]){let denied=false;try{await maintenance.begin(tx=>tx.unsafe(statement));}catch(error){denied=(error as {code?:string}).code==='42501';}check(denied);}
    });
    if(process.argv.includes('--read-adapter')){
      if(failed)throw Error('PRIVATE_IMPORT_PREREQUISITE_FAILED');
      await runTupadReadAdapterChecks({fixture,ids,roles,scenario,check});
    }
    process.stdout.write(JSON.stringify({sqlScenariosPassed:passed,sqlScenariosFailed:failed,assertions,syntheticOnly:true,hostedWrites:false,genuineSupabaseAuth:false})+'\n');
    if(failed)process.exitCode=1;
  }finally{await fixture.cleanup();process.stdout.write(JSON.stringify({cleanup:'only task-created disposable resources removed',retainedResources:'unchanged'})+'\n');}
}
main().catch(()=>{process.stderr.write('PRIVATE_IMPORT_SQL_VERIFICATION_BLOCKED_OR_FAILED; private details withheld.\n');process.exitCode=1;});
