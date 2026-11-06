import test from "node:test";
import assert from "node:assert/strict";
import {isSpesEnabled} from "../../src/config/release";
import {sharedDatabasePlan} from "../../scripts/shared-database-plan";

test("shared SPES remains disabled by default and requires the new explicit shared flag",()=>{
 const production={NODE_ENV:"production",VERCEL_ENV:"production",APP_DATABASE_SCHEMA:"app"};
 assert.equal(isSpesEnabled(production),false);
 assert.equal(isSpesEnabled({...production,SPES_STAGING_ENABLED:"true"}),false);
 assert.equal(isSpesEnabled({...production,SPES_ENABLED:"true"}),true);
 assert.equal(isSpesEnabled({...production,APP_DATABASE_SCHEMA:"app_staging",SPES_ENABLED:"true"}),false);
 assert.equal(isSpesEnabled({NODE_ENV:"development",APP_DATABASE_SCHEMA:"app_staging",SPES_STAGING_ENABLED:"true"}),true);
 assert.equal(isSpesEnabled({APP_DATABASE_SCHEMA:"unknown",SPES_ENABLED:"true"}),false);
});

test("review plan preserves source IDs and TUPAD fingerprints, without staff authorization or runtime purge grants",()=>{
 const plan=sharedDatabasePlan();
 const statements=plan.replace(/^--.*$/gm,"");
 assert.match(plan,/SOURCE_RECORDS_CHANGED_REVIEW_REQUIRED/);
 assert.match(plan,/SCHEMA_CHANGED_REVIEW_REQUIRED/);
 assert.match(plan,/PRESERVATION_CHECK_FAILED/);
 assert.match(plan,/INSERT INTO app\.spes_applications\("id","submission_id"/);
 assert.match(plan,/"application_status"::text::app\.spes_status/);
 assert.match(plan,/FROM app_staging\.spes_applications WHERE NOT is_test AND source_sha256 IS NOT NULL/);
 assert.match(plan,/INSERT INTO app\.audit_logs/);
 assert.match(plan,/REVOKE ALL ON FUNCTION app\.tupad_process_expired_applicants\(integer\) FROM epeso_tupad_runtime/);
 assert.doesNotMatch(plan,/GRANT EXECUTE[^;]*tupad_process_expired_applicants/);
 assert.doesNotMatch(statements,/INSERT INTO app\.user_program_assignments|CREATE ROLE|PASSWORD|GRANT DELETE|GRANT ALL/i);
 assert.doesNotMatch(plan,/UPDATE app\.spes_applications SET is_test=true/);
});
