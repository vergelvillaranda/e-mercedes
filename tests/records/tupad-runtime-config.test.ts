import test from "node:test";
import assert from "node:assert/strict";
import { readTupadRuntimeConfiguration } from "../../src/features/tupad/management/runtime-configuration";

const base={TUPAD_DATABASE_URL:"postgresql://epeso_tupad_runtime:fictional-password@db.example.invalid/postgres?sslmode=verify-full",NODE_ENV:"production"};
test("dedicated direct and Supavisor usernames work without exposing credentials",()=>{
  assert.equal(readTupadRuntimeConfiguration(base).credentials.user,"epeso_tupad_runtime");
  assert.equal(readTupadRuntimeConfiguration({...base,TUPAD_DATABASE_URL:base.TUPAD_DATABASE_URL.replace("epeso_tupad_runtime:","epeso_tupad_runtime.fixture-project:")}).credentials.user,"epeso_tupad_runtime.fixture-project");
});
test("owner credentials, empty passwords, missing writer, plaintext TLS and maintenance fallbacks fail closed",()=>{
  for(const url of [base.TUPAD_DATABASE_URL.replace("epeso_tupad_runtime:","postgres:"),base.TUPAD_DATABASE_URL.replace(":fictional-password@",":@"),base.TUPAD_DATABASE_URL.replace("verify-full","disable")])assert.throws(()=>readTupadRuntimeConfiguration({...base,TUPAD_DATABASE_URL:url}));
  assert.throws(()=>readTupadRuntimeConfiguration({DATABASE_URL:base.TUPAD_DATABASE_URL,DATABASE_MIGRATION_URL:base.TUPAD_DATABASE_URL}));
});

test("staging namespace accepts only its restricted role and refuses Production",()=>{
  const staged={...base,APP_DATABASE_SCHEMA:"app_staging",TUPAD_DATABASE_URL:base.TUPAD_DATABASE_URL.replace("epeso_tupad_runtime:","epeso_tupad_staging_runtime:")};
  assert.equal(readTupadRuntimeConfiguration(staged).credentials.user,"epeso_tupad_staging_runtime");
  assert.throws(()=>readTupadRuntimeConfiguration({...staged,TUPAD_DATABASE_URL:base.TUPAD_DATABASE_URL}));
  assert.throws(()=>readTupadRuntimeConfiguration({...staged,APP_DATABASE_SCHEMA:"app"}));
  assert.throws(()=>readTupadRuntimeConfiguration({...staged,VERCEL_ENV:"production"}));
  assert.throws(()=>readTupadRuntimeConfiguration({...staged,APP_DATABASE_SCHEMA:"app; DROP SCHEMA app"}));
});
