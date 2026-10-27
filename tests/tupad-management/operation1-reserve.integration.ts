/** Cold-client regression; disposable Unix-socket PostgreSQL only. Never load
 * hosted environment, invoke the CLI, or touch operator authorization files. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { createT3Disposable } from "./disposable";
import { reserveOperation1, Operation1Error } from "../../scripts/lib/tupad-operation1";

async function settle<T>(promise:Promise<T>,milliseconds:number){
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([promise.then(value=>({state:'resolved' as const,value})),
    new Promise<{state:'pending'}>(resolve=>{timer=setTimeout(()=>resolve({state:'pending'}),milliseconds);})]);}
  finally{if(timer)clearTimeout(timer);}
}
async function main(){
  if(process.argv.slice(2).join(' ')!=='--isolated-tupad-t3')throw Error('ISOLATION_REQUIRED');
  for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|^PG/.test(key))delete process.env[key];
  const fixture=await createT3Disposable(),clients:postgres.Sql[]=[];
  function fresh(fetchTypes:boolean,label:string,onquery?:()=>void){
    const client=postgres({host:fixture.socket,database:fixture.database,username:'postgres',password:'',ssl:false,
      prepare:false,max:1,max_lifetime:null,idle_timeout:0,connect_timeout:1,fetch_types:fetchTypes,
      debug:onquery?()=>onquery():false,onnotice(){},backoff:()=>0,connection:{application_name:label,statement_timeout:3000}});
    clients.push(client);return client;
  }
  try{
    const label='epeso-op1-cold-'+randomBytes(4).toString('hex');let queryCount=0;
    const cold=fresh(false,label,()=>{queryCount++;});
    const pending=await settle(cold.reserve(),1500);
    const [state]=await fixture.bootstrap`SELECT count(*)::int AS connected,count(*) FILTER(WHERE state='idle' AND xact_start IS NULL)::int AS idle_no_transaction FROM pg_stat_activity WHERE application_name=${label}`;
    assert.equal(pending.state,'pending');assert.equal(state.connected,1);assert.equal(state.idle_no_transaction,1);assert.equal(queryCount,0);
    await cold.end({timeout:0});
    console.info(JSON.stringify({scenario:'original cold reserve with fetch_types:false',result:'reproduced',startupConnected:true,reservationUnresolvedBeyondConnectTimeout:true,sqlStatementsSent:queryCount,transactionStarted:false}));

    const warm=fresh(false,'epeso-op1-warm-control');await warm`SELECT 1 AS read_only_warmup`;
    const warmed=await settle(warm.reserve(),1500);assert.equal(warmed.state,'resolved');if(warmed.state==='resolved')warmed.value.release();
    await warm.end({timeout:0});
    const withTypes=fresh(true,'epeso-op1-types-control'),typed=await settle(withTypes.reserve(),1500);
    assert.equal(typed.state,'resolved');if(typed.state==='resolved')typed.value.release();await withTypes.end({timeout:0});
    console.info(JSON.stringify({scenario:'warm fetch_types:false and cold fetch_types:true controls',result:'passed'}));

    const fixed=fresh(false,'epeso-op1-fixed-cold'),reserved=await reserveOperation1(fixed,3000);
    const before=await reserved.wire.query('SELECT pg_backend_pid() AS pid');
    await reserved.wire.query('BEGIN');const during=await reserved.wire.query('SELECT pg_backend_pid() AS pid');
    await reserved.wire.query('ROLLBACK');assert.equal(before.rows[0].pid,during.rows[0].pid);reserved.release();
    await fixed.end({timeout:0});
    console.info(JSON.stringify({scenario:'fixed cold acquisition and pinned transaction',result:'passed',sameBackend:true}));

    const busyLabel='epeso-op1-starved-'+randomBytes(4).toString('hex'),busy=fresh(false,busyLabel);
    await busy`SELECT 1`;const held=await busy.reserve();
    await assert.rejects(reserveOperation1(busy,100),e=>e instanceof Operation1Error&&e.code==='CONNECTION_ACQUISITION_TIMEOUT');
    const[closed]=await fixture.bootstrap`SELECT count(*)::int AS n FROM pg_stat_activity WHERE application_name=${busyLabel}`;
    assert.equal(closed.n,0);held.release();
    console.info(JSON.stringify({scenario:'starved pool acquisition is bounded and its own backend is closed',result:'passed',remainingTaskBackends:closed.n}));

    const invalid=postgres({host:fixture.socket,database:fixture.database,username:fixture.runtime,password:'synthetic-invalid',ssl:false,
      prepare:false,max:1,connect_timeout:1,fetch_types:false,debug:false,onnotice(){}});clients.push(invalid);
    await assert.rejects(reserveOperation1(invalid,2000),e=>e instanceof Operation1Error&&e.code==='CONNECTION_ACQUISITION_FAILED');
    console.info(JSON.stringify({scenario:'invalid synthetic credentials stop sanitized without a transaction or retry',result:'passed'}));
    console.info(JSON.stringify({connectionScenariosPassed:5,connectionScenariosFailed:0,hostedConnections:0}));
  }finally{await Promise.allSettled(clients.map(client=>client.end({timeout:0})));await fixture.cleanup();console.info(JSON.stringify({cleanup:'task-created disposable resources only',hostedConnections:0}));}
}
main().catch(()=>{console.error('DISPOSABLE_RESERVE_REPRODUCTION_FAILED; raw details suppressed.');process.exitCode=1;});
