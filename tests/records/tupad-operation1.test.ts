import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, chmodSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { operation1ManifestDigest, executeOperation1, Operation1Error } from "../../scripts/lib/tupad-operation1";
import { operation1Invocation, operation1Configuration, validateOperation1Authorization, readOperation1Authorization, claimOperation1Authorization } from "../../scripts/lib/tupad-operation1-authorization";

const now=Date.now();
function approval(){return {
  operation:'TUPAD_OPERATION_1_SCHEMA_ONLY',executionAuthorized:true,authorizationId:randomUUID(),
  projectRef:'dmxsxayvyvivxvvxvodx',database:'postgres',schema:'app',maintenanceRole:'postgres',databaseSystemIdentifier:'1234567890123456789',
  migrationManifestSha256:operation1ManifestDigest(),windowStartsAt:new Date(now-10000).toISOString(),windowEndsAt:new Date(now+600000).toISOString(),
  recoveryOperatorConfirmed:true,independentPassphraseConfirmed:true,sameDeviceRiskAccepted:true,scopedRecoveryLimitationsAccepted:true,
  metadataInsertsAndObjectRevocationsApproved:true,
};}
test('Operation 1 defaults to a network-free plan and requires exact explicit execution opt-in',()=>{
  assert.deepEqual(operation1Invocation([]),{mode:'plan'});
  assert.deepEqual(operation1Invocation(['--plan']),{mode:'plan'});
  for(const [args,enabled]of [
    [['--execute','--authorization-file','/tmp/approval.json'],undefined],
    [['--execute','--authorization-file','relative.json'],'explicit-operator-authorization'],
    [['--execute','--authorization-file','/tmp/approval.json','--force'],'explicit-operator-authorization'],
  ] as const)assert.throws(()=>operation1Invocation(args,enabled));
  const run=spawnSync(process.execPath,['--conditions=react-server','--import','tsx','scripts/tupad-operation1.ts','--plan'],{encoding:'utf8',env:{PATH:process.env.PATH,NODE_ENV:'test',DATABASE_MIGRATION_URL:'deliberately-invalid-do-not-connect'}});
  assert.equal(run.status,0);const plan=JSON.parse(run.stdout);assert.equal(plan.mode,'PLAN_ONLY_EXECUTION_DISABLED');
  assert.equal(plan.artifacts.length,6);assert.equal(plan.requiredAuthorization.executionAuthorized,false);
});
test('strict approval rejects missing independent DB identity, forged scope, stale hashes and unsafe windows',()=>{
  assert.ok(validateOperation1Authorization(approval(),now));
  for(const extra of [{executionAuthorized:false},{projectRef:'wrong-project'},{database:'another'},{schema:'public'},
    {databaseSystemIdentifier:''},{maintenanceRole:'runtime'},{migrationManifestSha256:'0'.repeat(64)},
    {windowStartsAt:new Date(now+10000).toISOString()},{windowEndsAt:new Date(now+60000).toISOString()},
    {windowEndsAt:new Date(now+7200000).toISOString()},{recoveryOperatorConfirmed:false},{independentPassphraseConfirmed:false},
    {sameDeviceRiskAccepted:false},{scopedRecoveryLimitationsAccepted:false},{metadataInsertsAndObjectRevocationsApproved:false},
    {allowPublicTemp:true}])assert.throws(()=>validateOperation1Authorization({...approval(),...extra},now));
});
test('maintenance configuration refuses runtime/transaction poolers, wrong Auth targets and unverified TLS',()=>{
  const env={DATABASE_MIGRATION_URL:'postgres://postgres.dmxsxayvyvivxvvxvodx:synthetic-only@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres',
    DATABASE_SSL_CA:'synthetic-ca',NEXT_PUBLIC_SUPABASE_URL:'https://dmxsxayvyvivxvvxvodx.supabase.co',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'synthetic'.repeat(4)};
  assert.ok(operation1Configuration(env));
  for(const extra of [{DATABASE_SSL_CA:undefined},{DATABASE_MIGRATION_URL:env.DATABASE_MIGRATION_URL.replace(':5432',':6543')},
    {DATABASE_MIGRATION_URL:env.DATABASE_MIGRATION_URL.replace('postgres.dmx','runtime.dmx')},
    {DATABASE_MIGRATION_URL:env.DATABASE_MIGRATION_URL+'?sslmode=require'},
    {NEXT_PUBLIC_SUPABASE_URL:'https://other-project.supabase.co'}])assert.throws(()=>operation1Configuration({...env,...extra}));
});
test('private authorizations are single-use, durable and reject permissive files',()=>{
  const directory=mkdtempSync('/tmp/e-peso-op1-unit.');chmodSync(directory,0o700);
  try {
    const file=directory+'/approval.json',value=approval();writeFileSync(file,JSON.stringify(value),{mode:0o600});
    const read=readOperation1Authorization(file,process.cwd());const claim=claimOperation1Authorization(file,read);
    try{claim.record('COMMIT_UNCERTAIN:unknown');}finally{claim.close();}
    assert.throws(()=>claimOperation1Authorization(file,read));
    const marker=readdirSync(directory).find(name=>name.endsWith('.jsonl'))!;
    const events=readFileSync(directory+'/'+marker,'utf8').trim().split('\n').map(line=>JSON.parse(line));
    assert.equal(events.length,2);assert.equal(events[1].state,'COMMIT_UNCERTAIN:unknown');assert.equal(events[1].automaticRetryPermitted,false);
    chmodSync(file,0o644);assert.throws(()=>readOperation1Authorization(file,process.cwd()));
  }finally{rmSync(directory,{recursive:true,force:true});}
});
test('missing/hash-unverified migration artifacts are refused before any SQL',async()=>{
  const directory=mkdtempSync('/tmp/e-peso-op1-hash.');let queries=0;
  try {
    mkdirSync(directory+'/drizzle',{mode:0o700});
    writeFileSync(directory+'/drizzle/0000_database_foundation.sql','-- synthetic mismatched artifact; never executable',{mode:0o600});
    await assert.rejects(executeOperation1({query:async()=>{queries++;throw Error('SYNTHETIC-SECRET');}},
      {kind:'disposable',database:'op1_fixture_0123456789',maintenanceRole:'postgres',systemIdentifier:'1234567890123456789',windowEndsAt:Date.now()+600000},directory),
    (error:unknown)=>error instanceof Operation1Error&&error.code==='MIGRATIONS_REFUSED'&&error.state==='not_started');
    assert.equal(queries,0);
  }finally{rmSync(directory,{recursive:true,force:true});}
});
test('an unacknowledged rollback requires reconciliation and never retries SQL',async()=>{
  const calls:string[]=[];
  await assert.rejects(executeOperation1({query:async text=>{
    calls.push(text);if(text==='BEGIN')return{rows:[],command:'BEGIN'};throw Error('SYNTHETIC-SECRET transport lost');
  }},{kind:'disposable',database:'op1_fixture_0123456789',maintenanceRole:'postgres',systemIdentifier:'1234567890123456789',windowEndsAt:Date.now()+600000},process.cwd()),
  (error:unknown)=>error instanceof Operation1Error&&error.code==='ROLLBACK_UNCONFIRMED'&&error.state==='unknown'&&!error.message.includes('SYNTHETIC-SECRET'));
  assert.equal(calls.filter(text=>text==='BEGIN').length,1);assert.equal(calls.filter(text=>text==='ROLLBACK').length,1);
  assert.equal(calls.includes('COMMIT'),false);
});
