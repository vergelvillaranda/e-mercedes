import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { usersServerSource } from "../users/source";
import { usersFixtureContext as context } from "../users/fixtures";
import { AccessError } from "../../src/lib/auth/policy";
import { ACCOUNT_STATUSES, USER_ROLES, USER_DRAFT_INPUT, accountSearchValues, findDemoAccount, isDemoAccount } from "../../src/features/users/model";
import { createUserDraftStore } from "../../src/features/users/draft-store";
import { filterRecords } from "../../src/lib/records/search";
const users=usersServerSource(),actor=context(null);
const input=(changes:Record<string,unknown>={})=>({targetId:"demo-user-003",expectedVersion:1,submissionId:randomUUID(),operation:"role-draft",proposedRole:"VIEWER",...changes});
const request=(data:unknown,options:{headers?:Record<string,string>;url?:string;raw?:string;method?:string}={})=>new Request("http://127.0.0.1:4318/administration/users/review"+(options.url??""),{method:options.method??"POST",headers:{Origin:"http://127.0.0.1:4318",Host:"127.0.0.1:4318","Content-Type":"application/json",...options.headers},...(options.method==="GET"?{}:{body:options.raw??JSON.stringify(data)})});
test("directory contains 24 immutable fictional accounts and only minimized fields",()=>{
  const snapshot=users.getSyntheticDirectory(actor);assert.equal(snapshot.records.length,24);
  for(const row of snapshot.records){assert.ok(isDemoAccount(row));assert.deepEqual(Object.keys(row).sort(),["accountStatus","fullName","id","programs","role","username","version"]);assert.match(row.fullName,/^Fictional Office Account/);assert.ok(Object.isFrozen(users.DEMO_ACCOUNTS.find(account=>account.id===row.id)));}
  assert.equal(new Set(snapshot.records.map(row=>row.id)).size,24);assert.deepEqual(new Set(snapshot.records.map(row=>row.role)),new Set(USER_ROLES));assert.deepEqual(new Set(snapshot.records.map(row=>row.accountStatus)),new Set(ACCOUNT_STATUSES));
  assert.doesNotMatch(JSON.stringify(snapshot),/00000000-|password|token|email|secret|cookie/);
});
test("search includes canonical username, role, status and assignments without contacts",()=>{
  const rows=users.DEMO_ACCOUNTS;assert.equal(filterRecords(rows,"demo.operator.03",accountSearchValues).length,1);
  assert.ok(filterRecords(rows,"staff",accountSearchValues).every(row=>row.role==="STAFF"));
  assert.equal(filterRecords(rows,"nobody",accountSearchValues).length,0);
  assert.equal(findDemoAccount(rows,"demo-user-025"),undefined);assert.equal(findDemoAccount(rows,"../../auth/users"),undefined);
});
for(const scope of ["staff","encoder","viewer","disabled","revoked","mismatched"])
  test(`${scope} cannot obtain directory, counts or draft capabilities`,()=>assert.throws(()=>users.getSyntheticDirectory(context(scope)),AccessError));
test("ADMIN reads directory but cannot use reserved draft review even with forged reserved grants",()=>{
  for(const scope of ["admin","forged-admin"]){const current=context(scope),caps=users.getUsersCapabilities(current);assert.equal(caps.view,true);assert.equal(caps.roleDraft,false);assert.equal(caps.profileDraft,false);assert.equal(caps.disableDraft,false);assert.equal(caps.creationChecklist,false);assert.throws(()=>users.reviewUserDraft(current,input()),AccessError);}
});
for(const [scope,field] of [["no-role","roleDraft"],["no-update","profileDraft"],["no-disable","disableDraft"]] as const)
  test(`actual ${scope} grant remains necessary for SUPER_ADMIN`,()=>{
    const current=context(scope);assert.equal(users.getUsersCapabilities(current)[field],false);
    const value=field==="roleDraft"?input():field==="profileDraft"?input({operation:"profile-draft",proposedRole:undefined,fullName:"Fictional Revised"}):input({operation:"disable-draft",proposedRole:undefined,proposedStatus:"DISABLED"});
    delete (value as Record<string,unknown>).proposedRole;if(field==="roleDraft")Object.assign(value,{proposedRole:"VIEWER"});
    assert.throws(()=>users.reviewUserDraft(current,value),AccessError);
  });
for(const [operation,fields] of [["role-draft",{proposedRole:"VIEWER"}],["profile-draft",{fullName:"Fictional Revised"}],["disable-draft",{proposedStatus:"DISABLED"}]] as const)
  test(`${operation} returns a planning-only result without changing any source records`,()=>{
    const before=JSON.stringify(users.DEMO_ACCOUNTS),value={targetId:"demo-user-003",expectedVersion:1,submissionId:randomUUID(),operation,...fields};
    const reply=users.reviewUserDraft(actor,value);assert.equal(reply.state,"LOCAL_DRAFT_NOT_APPLIED");assert.equal(reply.change.operation,operation);assert.equal(reply.targetVersion,1);assert.equal(JSON.stringify(users.DEMO_ACCOUNTS),before);
  });
for(const field of ["actorId","userId","roleId","permissions","roles","programs","accountStatus","email","password","access_token","refresh_token","identityId","positionId"])
  test(`strict draft schema rejects forged ${field}`,()=>assert.equal(USER_DRAFT_INPUT.safeParse(input({[field]:"forged"})).success,false));
for(const value of [input({proposedRole:"SUPER_ADMIN"}),input({operation:"assignment-draft"}),input({operation:"create"}),input({targetId:"00000000-0000-4000-8000-000000000001"}),input({expectedVersion:0}),input({proposedRole:"CUSTOM"})])
  test(`invalid proposal shape ${JSON.stringify(value).slice(0,48)} is denied`,()=>assert.throws(()=>users.reviewUserDraft(actor,value),users.UserReviewError));
test("all SUPER_ADMIN targets and own target are protected server-side",()=>{
  for(const target of users.DEMO_ACCOUNTS.filter(row=>row.role==="SUPER_ADMIN"))assert.throws(()=>users.reviewUserDraft(actor,input({targetId:target.id})),AccessError);
  assert.throws(()=>users.reviewUserDraft(context("self"),input()),AccessError);
});
test("stale versions, unknown targets, repeated state and reactivation fail closed",()=>{
  for(const changes of [{expectedVersion:2},{targetId:"demo-user-025"},{proposedRole:"STAFF"}])assert.throws(()=>users.reviewUserDraft(actor,input(changes)),users.UserReviewError);
  assert.throws(()=>users.reviewUserDraft(actor,{targetId:"demo-user-004",expectedVersion:1,submissionId:randomUUID(),operation:"disable-draft",proposedStatus:"DISABLED"}),users.UserReviewError);
  assert.equal(USER_DRAFT_INPUT.safeParse({targetId:"demo-user-004",expectedVersion:1,submissionId:randomUUID(),operation:"disable-draft",proposedStatus:"ACTIVE"}).success,false);
});
test("queue validates reply, deduplicates submissions, revises drafts and never mutates accounts",()=>{
  const store=createUserDraftStore(users.DEMO_ACCOUNTS),caps=users.getUsersCapabilities(actor);let notified=0;const unsub=store.subscribe(()=>notified++);
  const reply=users.reviewUserDraft(actor,input());assert.deepEqual(store.stage(reply,caps),{ok:true});assert.equal(store.stage(reply,caps).reason,"conflict");
  assert.equal(store.stage({...reply,targetId:"demo-user-001",submissionId:randomUUID()},caps).ok,false);
  assert.equal(store.stage({...reply,targetVersion:2,submissionId:randomUUID()},caps).ok,false);
  assert.equal(store.stage({...reply,actorId:"forged",submissionId:randomUUID()},caps).ok,false);
  assert.equal(store.stage({...reply,submissionId:randomUUID()},{...caps,roleDraft:false}).reason,"forbidden");
  const revised=users.reviewUserDraft(actor,input({proposedRole:"ENCODER"}));assert.equal(store.stage(revised,caps).ok,true);
  assert.equal(store.getSnapshot().length,1);assert.equal(store.getSnapshot()[0].change.operation,"role-draft");assert.ok(Object.isFrozen(store.getSnapshot()[0].change));
  assert.equal(users.DEMO_ACCOUNTS[2].role,"STAFF");assert.equal(notified,2);unsub();assert.equal(store.getServerSnapshot().length,0);assert.equal(createUserDraftStore(users.DEMO_ACCOUNTS).getSnapshot().length,0);
});
test("queue bounds unique drafts and repeated proposal attempts",()=>{
  const caps=users.getUsersCapabilities(actor),store=createUserDraftStore(users.DEMO_ACCOUNTS);
  for(let i=0;i<128;i++)assert.equal(store.stage(users.reviewUserDraft(actor,input()),caps).ok,true);
  assert.equal(store.stage(users.reviewUserDraft(actor,input()),caps).reason,"conflict");
});
test("queue refuses a 33rd distinct draft without removing or applying earlier drafts",()=>{
  const caps=users.getUsersCapabilities(actor),store=createUserDraftStore(users.DEMO_ACCOUNTS);let attempted=0;
  for(const row of users.DEMO_ACCOUNTS.filter(row=>row.role!=="SUPER_ADMIN")){
    for(const change of [{operation:"role-draft",proposedRole:row.role==="VIEWER"?"ENCODER":"VIEWER"},{operation:"profile-draft",fullName:"Fictional Proposed Correction"}]){
      const reply=users.reviewUserDraft(actor,{targetId:row.id,expectedVersion:1,submissionId:randomUUID(),...change});
      const result=store.stage(reply,caps);attempted++;
      if(attempted===33){assert.equal(result.reason,"conflict");assert.equal(store.getSnapshot().length,32);return;}
      assert.equal(result.ok,true);
    }
  }
  assert.fail("Synthetic fixture did not exercise the draft limit");
});
test("creation checklist requires its actual grant but never enables account creation",()=>{
  const current=context(null);current.permissions=current.permissions.filter(key=>key!=="users.create");
  const caps=users.getUsersCapabilities(current);assert.equal(caps.creationChecklist,false);assert.equal(caps.create,false);assert.equal(caps.apply,false);assert.equal(caps.assignmentDraft,false);
});
test("review transport returns minimized private reply with fixed categories",async()=>{
  const response=await users.handleUserReview(request(input()),async()=>actor);assert.equal(response.status,200);
  assert.match(response.headers.get("cache-control")!,/private, no-store/);assert.equal(response.headers.get("vary"),"Cookie, Origin");assert.equal(response.headers.get("x-content-type-options"),"nosniff");
  assert.equal((await response.json()).state,"LOCAL_DRAFT_NOT_APPLIED");
});
for(const [scope,status] of [["anonymous",401],["admin",403],["disabled",403],["revoked",403],["mismatched",403],["unavailable",503],["forged-admin",403]] as const)
  test(`${scope} HTTP review denied with no target information`,async()=>{
    const response=await users.handleUserReview(request(input()),async()=>context(scope));assert.equal(response.status,status);assert.doesNotMatch(await response.text(),/demo-user|proposedRole|PRIVATE|Fictional|00000000-|submissionId/);
  });
test("CSRF/origin and payload boundary rejects malformed and oversized requests",async()=>{
  const denied:Parameters<typeof request>[1][]=[{headers:{Origin:"https://evil.invalid"}},{headers:{Origin:""}},{headers:{Host:"other.invalid"}},{headers:{"Sec-Fetch-Site":"cross-site"}},{method:"GET"}];
  for(const options of denied)assert.equal((await users.handleUserReview(request(input(),options),async()=>actor)).status,403);
  for(const options of [{raw:"{"},{raw:"x".repeat(2049)},{headers:{"Content-Type":"text/plain"}},{url:"?target=forged"}])assert.equal((await users.handleUserReview(request(input(),options),async()=>actor)).status,400);
  const stale=await users.handleUserReview(request(input({expectedVersion:2})),async()=>actor);assert.equal(stale.status,409);assert.doesNotMatch(await stale.text(),/version|demo-user/);
});
test("production page and POST delegate only to verified active server boundaries",()=>{
  const page=readFileSync("src/app/(workspace)/administration/users/page.tsx","utf8"),route=readFileSync("src/app/(workspace)/administration/users/review/route.ts","utf8");
  assert.match(page,/await requirePageAccess\("\/administration\/users"\)/);assert.ok(page.indexOf("await requirePageAccess")<page.indexOf("return <UsersWorkspace"));assert.match(route,/handleUserReview\(request, requireActiveProfile\)/);
  for(const name of ["service.server","transport.server","demo-data.server"]){const source=readFileSync(`src/features/users/${name}.ts`,"utf8");assert.match(source,/import "server-only"/);assert.doesNotMatch(source,/console\.|createClient\(|@\/db\/client|\.insert\(|\.update\(|\.delete\(|auth\.admin|process\.env/);}
  const ui=readFileSync("src/features/users/users-workspace.tsx","utf8");assert.doesNotMatch(ui,/localStorage|sessionStorage|type="password"|actorId|roleId/);
});
