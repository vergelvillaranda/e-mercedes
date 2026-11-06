import test from "node:test";
import assert from "node:assert/strict";
import { isReleaseRouteEnabled,isSpesStagingEnabled,isReleasePermissionEnabled } from "../../src/config/release";

test("runtime blocks unfinished demo routes; SPES is isolated Development only until Production approval",()=>{
  const keys=["APP_DATABASE_SCHEMA","SPES_STAGING_ENABLED","VERCEL_ENV","NODE_ENV"] as const;
  const old=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  try {
    Object.assign(process.env,{NODE_ENV:"development"});process.env.APP_DATABASE_SCHEMA="app_staging";process.env.SPES_STAGING_ENABLED="true";process.env.VERCEL_ENV="development";
    assert.equal(isSpesStagingEnabled(),true);assert.equal(isReleaseRouteEnabled("/programs/spes/applicants"),true);assert.equal(isReleasePermissionEnabled("spes.create"),true);
    for(const path of ["/programs/ofw","/programs/livelihood","/job-seekers","/calendar","/administration/users"])assert.equal(isReleaseRouteEnabled(path),false);
    process.env.VERCEL_ENV="production";assert.equal(isSpesStagingEnabled(),false);assert.equal(isReleaseRouteEnabled("/programs/spes/applicants"),false);assert.equal(isReleasePermissionEnabled("spes.create"),false);
    Object.assign(process.env,{NODE_ENV:"production"});process.env.VERCEL_ENV="preview";assert.equal(isSpesStagingEnabled(),false);
    Object.assign(process.env,{NODE_ENV:"development"});
    process.env.VERCEL_ENV="preview";process.env.APP_DATABASE_SCHEMA="app";assert.equal(isSpesStagingEnabled(),false);
    process.env.APP_DATABASE_SCHEMA="app_staging";delete process.env.SPES_STAGING_ENABLED;assert.equal(isSpesStagingEnabled(),false);
  } finally {for(const key of keys){if(old[key]===undefined)Reflect.deleteProperty(process.env,key);else Object.assign(process.env,{[key]:old[key]});}}
});
