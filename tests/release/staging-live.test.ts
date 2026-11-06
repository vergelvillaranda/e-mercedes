import test from "node:test";
import assert from "node:assert/strict";
import { isReleaseRouteEnabled,isSpesStagingEnabled,isReleasePermissionEnabled } from "../../src/config/release";

test("runtime blocks unfinished demo routes; SPES requires isolated staging and stays blocked in Production",()=>{
  const keys=["APP_DATABASE_SCHEMA","SPES_STAGING_ENABLED","VERCEL_ENV"] as const;
  const old=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  try {
    process.env.APP_DATABASE_SCHEMA="app_staging";process.env.SPES_STAGING_ENABLED="true";process.env.VERCEL_ENV="development";
    assert.equal(isSpesStagingEnabled(),true);assert.equal(isReleaseRouteEnabled("/programs/spes/applicants"),true);assert.equal(isReleasePermissionEnabled("spes.create"),true);
    for(const path of ["/programs/ofw","/programs/livelihood","/job-seekers","/calendar","/administration/users"])assert.equal(isReleaseRouteEnabled(path),false);
    process.env.VERCEL_ENV="production";assert.equal(isSpesStagingEnabled(),false);assert.equal(isReleaseRouteEnabled("/programs/spes/applicants"),false);assert.equal(isReleasePermissionEnabled("spes.create"),false);
    process.env.VERCEL_ENV="preview";process.env.APP_DATABASE_SCHEMA="app";assert.equal(isSpesStagingEnabled(),false);
    process.env.APP_DATABASE_SCHEMA="app_staging";delete process.env.SPES_STAGING_ENABLED;assert.equal(isSpesStagingEnabled(),false);
  } finally {for(const key of keys){if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];}}
});
