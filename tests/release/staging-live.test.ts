import test from "node:test";
import assert from "node:assert/strict";
import { isReleaseRouteEnabled,isSpesStagingEnabled,isReleasePermissionEnabled,isReleaseProgramEnabled } from "../../src/config/release";
import { canPerformProgramOperation,hasPermission,resolveContext } from "../../src/lib/auth/policy";
import { dashboardContext } from "../dashboard/fixtures";

test("release exposes approved demo modules while GIP remains behind its production flag",()=>{
  const keys=["APP_DATABASE_SCHEMA","SPES_STAGING_ENABLED","SPES_ENABLED","GIP_NAVIGATION_ENABLED","VERCEL_ENV","NODE_ENV"] as const;
  const old=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  try {
    Object.assign(process.env,{NODE_ENV:"development"});process.env.APP_DATABASE_SCHEMA="app_staging";process.env.SPES_STAGING_ENABLED="true";process.env.VERCEL_ENV="development";
    assert.equal(isSpesStagingEnabled(),true);assert.equal(isReleaseRouteEnabled("/programs/spes/applicants"),true);assert.equal(isReleasePermissionEnabled("spes.create"),true);
    for(const path of ["/programs/tupad/applicants/export","/programs/tupad/beneficiaries/export"])assert.equal(isReleaseRouteEnabled(path),true);
    for(const path of ["/programs/ofw","/calendar","/administration/users"])assert.equal(isReleaseRouteEnabled(path),false);
    for(const path of ["/programs/livelihood","/programs/tesda","/cdsp","/arta"])assert.equal(isReleaseRouteEnabled(path),true);
    for(const path of ["/job-seekers","/job-referrals"])assert.equal(isReleaseRouteEnabled(path),false);
    for(const [permission,program] of [["livelihood.view","LIVELIHOOD"],["tesda.create","TESDA"],["cdsp.create","CDSP"],["arta.view","ARTA"]] as const){
      assert.equal(isReleasePermissionEnabled(permission),true);assert.equal(isReleaseProgramEnabled(program),true);
    }
    for(const [permission,program] of [["job_seekers.view","JOB_SEEKERS"],["job_referrals.view","JOB_REFERRALS"]] as const){
      assert.equal(isReleasePermissionEnabled(permission),false);assert.equal(isReleaseProgramEnabled(program),false);
    }
    assert.equal(isReleasePermissionEnabled("users.create"),false);
    delete process.env.GIP_NAVIGATION_ENABLED;
    assert.equal(isReleaseRouteEnabled("/gip"),false);assert.equal(isReleaseProgramEnabled("GIP"),false);assert.equal(isReleasePermissionEnabled("gip.view"),false);
    process.env.GIP_NAVIGATION_ENABLED="true";
    assert.equal(isReleaseRouteEnabled("/gip"),true);assert.equal(isReleaseProgramEnabled("GIP"),true);assert.equal(isReleasePermissionEnabled("gip.view"),true);assert.equal(isReleasePermissionEnabled("gip.create"),false);
    process.env.VERCEL_ENV="production";assert.equal(isSpesStagingEnabled(),false);assert.equal(isReleaseRouteEnabled("/programs/spes/applicants"),false);assert.equal(isReleasePermissionEnabled("spes.create"),false);
    const original=dashboardContext("SUPER_ADMIN",["TUPAD","LIVELIHOOD","TESDA","JOB_SEEKERS","JOB_REFERRALS","CDSP","ARTA","GIP","OFW","SPES","JOB_FAIRS"]);
    const active=resolveContext(original.user.id,{...original.profile,accountStatus:"ACTIVE"},{...original.role,isSystem:true},original.permissions,original.programs);
    assert.deepEqual(active.programs,["TUPAD","LIVELIHOOD","TESDA","CDSP","ARTA","GIP"]);
    assert.equal(canPerformProgramOperation(active,"LIVELIHOOD","livelihood.view"),true);
    assert.equal(canPerformProgramOperation(active,"GIP","gip.view"),true);
    assert.equal(hasPermission(active,"gip.create"),false);assert.equal(hasPermission(active,"users.create"),false);
    Object.assign(process.env,{NODE_ENV:"production"});process.env.VERCEL_ENV="preview";assert.equal(isSpesStagingEnabled(),false);
    Object.assign(process.env,{NODE_ENV:"development"});
    process.env.VERCEL_ENV="preview";process.env.APP_DATABASE_SCHEMA="app";assert.equal(isSpesStagingEnabled(),false);
    process.env.APP_DATABASE_SCHEMA="app_staging";delete process.env.SPES_STAGING_ENABLED;assert.equal(isSpesStagingEnabled(),false);
  } finally {for(const key of keys){if(old[key]===undefined)Reflect.deleteProperty(process.env,key);else Object.assign(process.env,{[key]:old[key]});}}
});
