import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { dashboardContext } from "../dashboard/fixtures";
import { canManageTupadTrash, recoveryTime, trashActionInput, tupadLifecycleEnabled } from "../../src/features/tupad/management/lifecycle";
import { confirmTupadAction, TUPAD_SUCCESS } from "../../src/features/tupad/management/action-feedback";
import { LIVE_NOTIFICATION_PAYLOAD, notificationPresentation } from "../../src/features/notifications/model";

test("trash is admin-only, with actual archive/restore grants and TUPAD assignment",()=>{
  const admin=dashboardContext("ADMIN",["TUPAD"]);
  assert.equal(canManageTupadTrash(admin,"archive"),true);
  assert.equal(canManageTupadTrash(admin,"restore"),true);
  for(const role of ["STAFF","ENCODER","VIEWER"] as const)assert.equal(canManageTupadTrash(dashboardContext(role,["TUPAD"]),"archive"),false);
  assert.equal(canManageTupadTrash({...admin,programs:[]},"restore"),false);
  assert.equal(canManageTupadTrash({...admin,permissions:admin.permissions.filter(p=>p!=="tupad.restore")},"restore"),false);
});
test("trash inputs reject forged actors, missing versions and extra fields",()=>{
  const input={id:randomUUID(),expectedVersion:1};assert.equal(trashActionInput.safeParse(input).success,true);
  for(const value of [{...input,actorId:randomUUID()},{...input,expiresAt:"2099-01-01"},{id:input.id},{...input,expectedVersion:0}])assert.equal(trashActionInput.safeParse(value).success,false);
});
test("recovery closes at the exact 72-hour deadline",()=>{
  const now=Date.parse("2026-11-04T00:00:00Z");
  assert.equal(recoveryTime(new Date(now+72*3600000).toISOString(),now),"72h 0m remaining");
  assert.match(recoveryTime(new Date(now).toISOString(),now),/expired/);
});
test("success toast waits for committed result and appears exactly once",async()=>{
  const messages:string[]=[];let resolve!:(result:{ok:boolean})=>void;
  const result=confirmTupadAction(()=>new Promise(r=>{resolve=r;}),"archive",{success:m=>messages.push(m),error:m=>messages.push('ERROR '+m)});
  assert.deepEqual(messages,[]);resolve({ok:true});assert.deepEqual(await result,{ok:true,reason:undefined});
  assert.deepEqual(messages,["Applicant moved to Recently Deleted. Restore within 3 days."]);
});
test("all action messages follow the requested wording; failures never toast success",async()=>{
  for(const kind of Object.keys(TUPAD_SUCCESS) as Array<keyof typeof TUPAD_SUCCESS>){
    const seen:string[]=[];await confirmTupadAction(async()=>({ok:true}),kind,{success:m=>seen.push(m),error:()=>assert.fail()});assert.deepEqual(seen,[TUPAD_SUCCESS[kind]]);
  }
  for(const action of [async()=>({ok:false,error:"denied"}),async()=>{throw new Error("SECRET_PRIVATE_DIAGNOSTIC");}]){
    const failures:string[]=[];const r=await confirmTupadAction(action,"restore",{success:()=>assert.fail(),error:m=>failures.push(m)});
    assert.equal(r.ok,false);assert.equal(failures.length,1);assert.doesNotMatch(failures[0],/SECRET/);
  }
});
test("persistent activity uses fixed destinations and never includes beneficiary fields",()=>{
  const item={id:randomUUID(),module:"TUPAD",source:"database",event:"deleted",actor:"Authorized administrator",occurredAt:new Date().toISOString(),unread:true};
  const parsed=LIVE_NOTIFICATION_PAYLOAD.parse(item);assert.equal(notificationPresentation(parsed).href,"/programs/tupad/applicants#recently-deleted");
  for(const extra of [{name:"Beneficiary Name"},{contact:"Private"},{href:"https://evil.invalid"}])assert.equal(LIVE_NOTIFICATION_PAYLOAD.safeParse({...item,...extra}).success,false);
});

test("save failures explain duplicate review and validation without success feedback",async()=>{
  for(const [error,expected] of [["review_required",/matching record/i],["duplicate",/already saved/i],["validation",/fields and selected batch/i]] as const){
    const messages:string[]=[];
    const result=await confirmTupadAction(async()=>({ok:false,error}),"add",{success:()=>assert.fail(),error:message=>messages.push(message)});
    assert.equal(result.reason,error);assert.equal(messages.length,1);assert.match(messages[0],expected);
  }
});

test("lifecycle can be enabled for Development/Preview, never Vercel Production",()=>{
  const previous={flag:process.env.TUPAD_LIFECYCLE_ENABLED,target:process.env.VERCEL_ENV};
  try {
    process.env.TUPAD_LIFECYCLE_ENABLED="true";
    for(const target of ["development","preview"]){process.env.VERCEL_ENV=target;assert.equal(tupadLifecycleEnabled(),true);}
    process.env.VERCEL_ENV="production";assert.equal(tupadLifecycleEnabled(),false);
  }finally{
    if(previous.flag===undefined)delete process.env.TUPAD_LIFECYCLE_ENABLED;else process.env.TUPAD_LIFECYCLE_ENABLED=previous.flag;
    if(previous.target===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=previous.target;
  }
});
