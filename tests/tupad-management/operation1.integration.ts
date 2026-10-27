/** Fresh disposable SQL only; no env loader or hosted target accepted here.
 * Lost acknowledgements are injected at the transport boundary after/before a
 * real COMMIT. These are not genuine Supabase/pooler fault-injection tests. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import * as schema from "../../src/db/schema";
import { seedFoundation } from "../../src/db/seed";
import { createT3Disposable } from "./disposable";
import { executeOperation1, reserveOperation1, OPERATION1_LOCK, Operation1Error, type Operation1Wire, type Operation1Target } from "../../scripts/lib/tupad-operation1";
import { privateImportMigrationArtifacts } from "../../src/features/tupad/management/private-import-gate";

let passed=0,failed=0;
async function scenario(name:string,run:()=>Promise<void>){
  try{await run();passed++;console.info(JSON.stringify({scenario:name,result:'passed'}));}
  catch(error){failed++;console.error(JSON.stringify({scenario:name,result:'failed',code:error instanceof Operation1Error?error.code:'SYNTHETIC_ASSERTION_FAILED'}));}
}
async function main(){
  if(process.argv.slice(2).join(' ')!=='--isolated-tupad-t3')throw Error('ISOLATION_REQUIRED');
  for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|^PG/.test(key))delete process.env[key];
  const artifacts=privateImportMigrationArtifacts(process.cwd()),fixture=await createT3Disposable();
  const open:postgres.Sql[]=[];
  try{
    const connect=(database:string)=>{
      if(!/^op1_fixture_[a-f0-9]{10}$/.test(database))throw Error('ISOLATION_REQUIRED');
      const client=postgres({host:fixture.socket,database,username:'postgres',password:'',ssl:false,prepare:false,max:1,
        fetch_types:false,debug:false,onnotice(){},connect_timeout:3});open.push(client);return client;
    };
    async function fresh(){
      const database='op1_fixture_'+randomBytes(5).toString('hex');
      await fixture.bootstrap.unsafe('CREATE DATABASE "'+database+'" OWNER postgres');
      const sql=connect(database);await sql.unsafe('CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY)');
      const db=drizzle(sql,{schema,logger:false});
      await migrate(db,{migrationsFolder:'drizzle',migrationsSchema:'drizzle',migrationsTable:'__drizzle_migrations'});
      await seedFoundation(db);
      const [id]=await sql`SELECT system_identifier::text AS id FROM pg_control_system()`;
      const target:Operation1Target={kind:'disposable',database,maintenanceRole:'postgres',systemIdentifier:id.id,windowEndsAt:Date.now()+600000};
      return {sql,target};
    }
    async function untouched(sql:postgres.Sql){
      const [state]=await sql`SELECT
        (SELECT count(*)::int FROM pg_class WHERE relnamespace='app'::regnamespace AND relname LIKE 'tupad%') AS relations,
        (SELECT count(*)::int FROM pg_type WHERE typnamespace='app'::regnamespace AND typname LIKE 'tupad%') AS types,
        (SELECT count(*)::int FROM pg_proc WHERE pronamespace='app'::regnamespace AND (proname LIKE 'tupad%' OR proname='guard_tupad_update')) AS functions,
        (SELECT count(*)::int FROM drizzle.__drizzle_migrations) AS history,
        (SELECT count(*)::int FROM app.roles) AS roles,(SELECT count(*)::int FROM app.permissions) AS permissions,
        (SELECT count(*)::int FROM app.role_permissions) AS grants`;
      assert.deepEqual({...state},{relations:0,types:0,functions:0,history:2,roles:5,permissions:64,grants:219});
    }
    async function installed(sql:postgres.Sql){
      const [state]=await sql`SELECT (SELECT count(*)::int FROM pg_tables WHERE schemaname='app' AND tablename LIKE 'tupad%') AS tables,
        (SELECT count(*)::int FROM app.tupad_private_migration_ledger) AS ledger,(SELECT count(*)::int FROM app.tupad_batches) AS batches,
        (SELECT count(*)::int FROM app.tupad_records) AS records,(SELECT count(*)::int FROM app.tupad_people) AS people,
        (SELECT count(*)::int FROM drizzle.__drizzle_migrations) AS history`;
      assert.deepEqual({...state},{tables:12,ledger:4,batches:4,records:0,people:0,history:2});
    }
    type Interceptor=(base:Operation1Wire,text:string,parameters:readonly(string|number)[])=>ReturnType<Operation1Wire['query']>;
    async function run(sql:postgres.Sql,target:Operation1Target,intercept?:Interceptor){
      const pinned=await reserveOperation1(sql);
      const safeBase:Operation1Wire={async query(text,parameters=[]){
        try{return await pinned.wire.query(text,parameters);}catch(error){
          const code=(error as {code?:string}).code;
          console.info(JSON.stringify({syntheticSqlFailure:typeof code==='string'&&/^[0-9A-Z]{5}$/.test(code)?code:'TRANSPORT',
            queryCategory:text.startsWith('SELECT count(*)::text')?'foundation_digest':text.startsWith("SELECT 'database'")?'metadata_snapshot':text.startsWith('--')?'candidate':text.split(/\s/)[0],
            position:/^\d+$/.test(String((error as {position?:string}).position))?Number((error as {position:string}).position):undefined}));throw error;
        }
      }};
      try{return await executeOperation1({query:(text,parameters=[])=>intercept?intercept(safeBase,text,parameters):safeBase.query(text,parameters)},target,process.cwd());}
      finally{pinned.release();}
    }
    const denied=(code:string,state?:string)=>(error:unknown)=>error instanceof Operation1Error&&error.code===code&&(!state||error.state===state)
      &&!error.message.includes('SYNTHETIC-SECRET');

    await scenario('atomic success: four migrations + four ledger entries, one backend/transaction, empty records, unchanged foundation',async()=>{
      const {sql,target}=await fresh(),txids=new Set<string>(),backends=new Set<number>();let begins=0,commits=0;
      // An untouched, cold client matches the hosted CLI startup. The earlier
      // fixture-only path reused the migration/seed client and hid this defect.
      const coldClient=connect(target.database);
      const result=await run(coldClient,target,async(base,text,parameters)=>{
        if(text==='BEGIN')begins++;if(text==='COMMIT')commits++;
        const response=await base.query(text,parameters);
        if(artifacts.slice(2).some(a=>a.sql===text)||text.startsWith('INSERT INTO app.tupad_private_migration_ledger')){
          const {rows:[state]}=await base.query('SELECT txid_current()::text AS tx,pg_backend_pid() AS backend');
          txids.add(String(state.tx));backends.add(Number(state.backend));
        }return response;
      });
      assert.equal(result.state,'committed_verified');assert.equal(txids.size,1);assert.equal(backends.size,1);assert.equal(begins,1);assert.equal(commits,1);
      await installed(sql);
      await assert.rejects(run(sql,target),denied('ALREADY_PRESENT','rolled_back'));await installed(sql);
    });
    for(let index=0;index<4;index++)await scenario('failure after migration '+index+' rolls back all DDL/data/type/function changes',async()=>{
      const {sql,target}=await fresh();let commits=0,injected=false;
      await assert.rejects(run(sql,target,async(base,text,parameters)=>{
        if(text==='COMMIT')commits++;
        const result=await base.query(text,parameters);
        if(text===artifacts[index+2].sql){injected=true;await base.query('SELECT 1/0');}return result;
      }),denied('PRECOMMIT_FAILED','rolled_back'));
      assert.equal(injected,true);assert.equal(commits,0);await untouched(sql);
    });
    await scenario('failure after fourth ledger INSERT rolls back all four migrations and all four ledger rows',async()=>{
      const {sql,target}=await fresh();let inserted=0;
      await assert.rejects(run(sql,target,async(base,text,parameters)=>{
        const result=await base.query(text,parameters);
        if(text.startsWith('INSERT INTO app.tupad_private_migration_ledger')&&++inserted===4)await base.query('SELECT 1/0');return result;
      }),denied('PRECOMMIT_FAILED','rolled_back'));assert.equal(inserted,4);await untouched(sql);
    });
    await scenario('precommit exposure validation rejects an unexpected new-table grant and rolls everything back',async()=>{
      const {sql,target}=await fresh();
      await assert.rejects(run(sql,target,async(base,text,parameters)=>{
        const result=await base.query(text,parameters);if(text===artifacts[5].sql)await base.query('GRANT SELECT ON app.tupad_records TO authenticated');return result;
      }),denied('GRANTS_REFUSED','rolled_back'));await untouched(sql);
    });
    await scenario('concurrent executor refuses immediately under database advisory lock',async()=>{
      const {sql,target}=await fresh(),blocker=connect(target.database);
      await blocker.begin(async tx=>{
        await tx`SELECT pg_advisory_xact_lock(${OPERATION1_LOCK[0]},${OPERATION1_LOCK[1]})`;
        await assert.rejects(run(sql,target),denied('CONCURRENT_EXECUTION','rolled_back'));
      });await untouched(sql);
    });
    await scenario('wrong independently pinned database identity fails before migration SQL',async()=>{
      const {sql,target}=await fresh();await assert.rejects(run(sql,{...target,systemIdentifier:'1111111111111111111'}),denied('TARGET_REFUSED','rolled_back'));await untouched(sql);
    });
    await scenario('foundation history mismatch refuses without repairing/replaying foundation',async()=>{
      const {sql,target}=await fresh();await sql`UPDATE drizzle.__drizzle_migrations SET hash=${'0'.repeat(64)} WHERE hash=${artifacts[0].hash}`;
      await assert.rejects(run(sql,target),denied('FOUNDATION_REFUSED','rolled_back'));await untouched(sql);
    });
    await scenario('schema ownership mismatch and API exposure fail closed without modifying either',async()=>{
      const {sql,target}=await fresh();await sql.unsafe('ALTER SCHEMA app OWNER TO '+fixture.owner);
      await assert.rejects(run(sql,target),denied('OWNERSHIP_REFUSED','rolled_back'));
      await sql.unsafe('ALTER SCHEMA app OWNER TO postgres; GRANT USAGE ON SCHEMA app TO authenticated');
      await assert.rejects(run(sql,target),denied('GRANTS_REFUSED','rolled_back'));await untouched(sql);
    });
    await scenario('unknown default grantee blocks creation rather than silently revoking global defaults',async()=>{
      const {sql,target}=await fresh();await sql.unsafe('ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA app GRANT SELECT ON TABLES TO '+fixture.runtime);
      await assert.rejects(run(sql,target),denied('GRANTS_REFUSED','rolled_back'));await untouched(sql);
    });
    await scenario('bounded foundation lock wait fails before any candidate and rolls back',async()=>{
      const {sql,target}=await fresh(),blocker=connect(target.database);
      await blocker.begin(async tx=>{
        await tx.unsafe('LOCK TABLE app.profiles IN ROW EXCLUSIVE MODE');
        await assert.rejects(run(sql,target),denied('PRECOMMIT_FAILED','rolled_back'));
      });await untouched(sql);
    });
    await scenario('lost COMMIT acknowledgement after real commit is uncertain: one COMMIT, no rollback/retry',async()=>{
      const {sql,target}=await fresh();let commits=0,rollbacks=0;
      await assert.rejects(run(sql,target,async(base,text,parameters)=>{
        if(text==='ROLLBACK')rollbacks++;
        const result=await base.query(text,parameters);
        if(text==='COMMIT'){commits++;throw Error('SYNTHETIC-SECRET ack lost');}return result;
      }),denied('COMMIT_UNCERTAIN','unknown'));
      assert.equal(commits,1);assert.equal(rollbacks,0);await installed(sql);
    });
    await scenario('unacknowledged COMMIT with no server commit is also uncertain; disconnect discards uncommitted state',async()=>{
      const {sql,target}=await fresh();let commitAttempts=0,rollbacks=0;
      await assert.rejects(run(sql,target,async(base,text,parameters)=>{
        if(text==='COMMIT'){commitAttempts++;throw Error('SYNTHETIC-SECRET transport unavailable');}
        if(text==='ROLLBACK')rollbacks++;return base.query(text,parameters);
      }),denied('COMMIT_UNCERTAIN','unknown'));
      assert.equal(commitAttempts,1);assert.equal(rollbacks,0);await sql.end({timeout:1});await untouched(connect(target.database));
    });
    await scenario('postcommit verification failure stops without destructive rollback or retry',async()=>{
      const {sql,target}=await fresh();let commits=0,rollbacks=0;
      await assert.rejects(run(sql,target,async(base,text,parameters)=>{
        if(text==='COMMIT')commits++;if(text==='ROLLBACK')rollbacks++;
        if(text==='BEGIN READ ONLY')throw Error('SYNTHETIC-SECRET verification unavailable');return base.query(text,parameters);
      }),denied('COMMITTED_VERIFICATION_FAILED','committed'));
      assert.equal(commits,1);assert.equal(rollbacks,0);await installed(sql);
    });
    await scenario('maintenance window expiry refuses before any query',async()=>{
      let queries=0;await assert.rejects(executeOperation1({query:async()=>{queries++;throw Error();}},
        {kind:'disposable',database:'op1_fixture_0123456789',maintenanceRole:'postgres',systemIdentifier:'1234567890123456789',windowEndsAt:Date.now()},process.cwd()),denied('WINDOW_CLOSED','not_started'));
      assert.equal(queries,0);
    });
    console.info(JSON.stringify({sqlScenariosPassed:passed,sqlScenariosFailed:failed,syntheticOnly:true,hostedConnections:0,
      commitUncertainty:'real PostgreSQL COMMIT plus simulated transport acknowledgement loss',genuineSupabase:false}));
    if(failed)process.exitCode=1;
  }finally{
    await Promise.allSettled(open.map(client=>client.end({timeout:1})));await fixture.cleanup();
    console.info(JSON.stringify({cleanup:'task-created disposable environment only',hostedChanges:0}));
  }
}
main().catch(()=>{console.error('OPERATION1_DISPOSABLE_VERIFICATION_FAILED; private details withheld.');process.exitCode=1;});
