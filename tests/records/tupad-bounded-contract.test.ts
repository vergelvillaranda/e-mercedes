import test from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { publicExceptionDigest, validateBoundedRuntimeApproval, BOUNDED_TUPAD_ROLES, TUPAD_AUTH_AUDIT_RIGHTS, type PublicExceptionManifest } from "../../src/features/tupad/management/bounded-runtime-gate";
import { createIsolatedContractTupadReader } from "../../src/features/tupad/management/read-adapter";

const manifest:PublicExceptionManifest={version:1,serverVersion:170011,entries:[{kind:"function",schema:"extensions",identity:"extensions.synthetic()",extension:"synthetic",extensionVersion:"1",fingerprint:"a".repeat(64)}]};
test("manifest pins exact identities/fingerprints; invalid, duplicate and protected-schema entries fail",()=>{
  const approval={manifest,sha256:publicExceptionDigest(manifest)};assert.deepEqual(validateBoundedRuntimeApproval(approval),manifest);
  assert.throws(()=>validateBoundedRuntimeApproval({...approval,sha256:"0".repeat(64)}));
  for(const entries of [[...manifest.entries,...manifest.entries],[{...manifest.entries[0],schema:"app",identity:"app.synthetic()"}],[{...manifest.entries[0],kind:"relation" as const,extension:null,extensionVersion:null}],[{...manifest.entries[0],kind:"native_large_object" as const,schema:"pg_catalog",identity:"pg_catalog.lo_import(text)",extension:null,extensionVersion:null}]]){
    const changed={...manifest,entries};assert.throws(()=>validateBoundedRuntimeApproval({manifest:changed,sha256:publicExceptionDigest(changed)}));
  }
  assert.throws(()=>validateBoundedRuntimeApproval({manifest:{...manifest,unexpected:true},sha256:approval.sha256} as never));
});
test("manifest ordering is deterministic, but version, owner/ACL fingerprint and signature changes invalidate approval",()=>{
  const second={...manifest.entries[0],identity:"extensions.other()"};
  assert.equal(publicExceptionDigest({...manifest,entries:[...manifest.entries,second]}),publicExceptionDigest({...manifest,entries:[second,...manifest.entries]}));
  for(const changed of [{...manifest,serverVersion:170012},{...manifest,entries:[{...manifest.entries[0],identity:"extensions.changed()"}]},{...manifest,entries:[{...manifest.entries[0],fingerprint:"b".repeat(64)}]}])assert.notEqual(publicExceptionDigest(changed),publicExceptionDigest(manifest));
});
test("auth writer matrix has only profile id/status reads, last-login update and existing audit inserts",()=>{
  assert.deepEqual(Object.keys(TUPAD_AUTH_AUDIT_RIGHTS).sort(),["app.audit_logs","app.profiles"]);
  assert.deepEqual(TUPAD_AUTH_AUDIT_RIGHTS["app.profiles"],{select:["id","account_status"],update:["last_login_at"]});
  assert.deepEqual(Object.keys(TUPAD_AUTH_AUDIT_RIGHTS["app.audit_logs"]),["insert"]);
});
test("hosted/owner clients and missing approvals cannot send read SQL; no default activation added",async()=>{
  let networkQueries=0;
  const client=postgres({host:"example.invalid",database:"postgres",username:BOUNDED_TUPAD_ROLES.login,prepare:false,ssl:{rejectUnauthorized:true},debug:()=>{networkQueries++;}});
  try{
    const args={client,target:{kind:"disposable" as const,database:"t3_fixture_0123456789",role:BOUNDED_TUPAD_ROLES.login,socket:"/tmp/e-peso-t3.Synthetic/socket"},root:process.cwd(),getVerifiedUser:async()=>({id:randomUUID()})};
    for(const approval of [{manifest,sha256:publicExceptionDigest(manifest)},undefined]){
      assert.deepEqual(await createIsolatedContractTupadReader({...args,approval:approval!}).list({directory:"Applicants"}),{ok:false,error:"unavailable"});
    }
    assert.equal(networkQueries,0);
    for(const path of ["src/app/(workspace)/programs/tupad/beneficiaries/page.tsx","src/app/(workspace)/programs/tupad/applicants/page.tsx"])assert.doesNotMatch(readFileSync(path,"utf8"),/createIsolatedContractTupadReader|bounded-runtime-gate/);
  }finally{await client.end({timeout:1});}
});
