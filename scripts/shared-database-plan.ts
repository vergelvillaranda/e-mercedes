import {readFileSync,writeFileSync} from "node:fs";
import {getTableConfig} from "drizzle-orm/pg-core";
import {spesApplications} from "../src/features/spes/persistence/schema";
import {auditLogs} from "../src/db/schema";

const read=(name:string)=>readFileSync(name,"utf8");
/** Prepare reviewable SQL only. This module never opens a database connection. */
export function sharedDatabasePlan() {
 const lifecycle=read("src/features/tupad/management/migrations/0004_tupad_applicant_lifecycle.sql")
  .replace("GRANT EXECUTE ON FUNCTION app.tupad_move_applicant(uuid,uuid,integer,boolean),app.tupad_process_expired_applicants(integer)","GRANT EXECUTE ON FUNCTION app.tupad_move_applicant(uuid,uuid,integer,boolean)");
 const base=read("src/features/spes/persistence/migrations/0000_spes_proposal.sql");
 const extended=read("src/features/spes/persistence/migrations/0001_spes_source_records.sql")
  .replace(/^BEGIN;\s*$/gm,"").replace(/^COMMIT;\s*$/gm,"")
  .replace(/^UPDATE app_staging\.spes_applications SET directory='Beneficiaries'[^;]+;\s*/m,"")
  .replace(/^UPDATE app_staging\.spes_applications SET is_test=true[\s\S]*?;\s*/m,"")
  .replaceAll("app_staging.","app.").replaceAll("epeso_tupad_staging_runtime","epeso_tupad_runtime");
 const setup=read("scripts/spes-staging-setup.sql");
 const start=setup.indexOf("GRANT USAGE ON TYPE app_staging.spes_status");
 const end=setup.indexOf("-- Add SPES only");
 if(start<0||end<start)throw new Error("GRANT_SOURCE_REVIEW_REQUIRED");
 const grants=setup.slice(start,end).replaceAll("app_staging.","app.").replaceAll("epeso_tupad_staging_runtime","epeso_tupad_runtime");
 const names=getTableConfig(spesApplications).columns.map(c=>'"'+c.name+'"').join(",");
 const sourceValues=getTableConfig(spesApplications).columns.map(c=>c.name==="application_status"?'"application_status"::text::app.spes_status':'"'+c.name+'"').join(",");
 const auditColumns=getTableConfig(auditLogs).columns.map(c=>'"'+c.name+'"');
 const tables=["tupad_people","tupad_records","tupad_batches","tupad_application_decisions","tupad_creator_authorizations","tupad_reviewer_authorizations"];
 const digest="md5(concat_ws('|',"+tables.map(name=>`(SELECT md5(coalesce(string_agg(to_jsonb(t)::text,',' ORDER BY to_jsonb(t)::text),'')) FROM app.${name} t)`).join(",")+"))";
 return `-- REVIEW ONLY: target Supabase project dmxsxayvyvivxvvxvodx / postgres / app.
-- Explicit approval, recoverable backup and operator connection verification required.
-- Creates no database roles, changes no passwords, and grants no direct DELETE.
-- Does not enable features, change environments, or authorize any staff account.
BEGIN;
SET LOCAL lock_timeout='10s';
SET LOCAL TIME ZONE 'UTC';
DO $$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' THEN RAISE EXCEPTION 'VERIFIED_OPERATOR_REQUIRED';END IF;
 IF to_regclass('app.spes_applications') IS NOT NULL OR to_regclass('app.tupad_applicant_trash') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_CHANGED_REVIEW_REQUIRED';END IF;
END $$;
LOCK TABLE app_staging.spes_applications IN SHARE MODE;
DO $$ BEGIN
 IF (SELECT count(*) FROM app_staging.spes_applications WHERE NOT is_test AND source_sha256 IS NOT NULL AND directory='Beneficiaries')<>327
 OR (SELECT count(*) FROM app_staging.spes_applications WHERE NOT is_test AND source_sha256 IS NOT NULL AND directory='Applicants')<>426
 OR EXISTS(SELECT 1 FROM app_staging.spes_applications s WHERE NOT s.is_test AND (s.source_sha256 IS NULL OR NOT EXISTS(SELECT 1 FROM app.profiles p WHERE p.id=s.created_by) OR NOT EXISTS(SELECT 1 FROM app.profiles p WHERE p.id=s.updated_by)))
 THEN RAISE EXCEPTION 'SOURCE_RECORDS_CHANGED_REVIEW_REQUIRED';END IF;
END $$;
SELECT set_config('epeso.tupad_before',${digest},true);
${lifecycle}
DO $$ DECLARE api_role text;BEGIN
 FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN('anon','authenticated','service_role','authenticator') LOOP
  EXECUTE format('REVOKE ALL ON app.tupad_applicant_trash,app.tupad_activity_events,app.tupad_notification_reads,app.tupad_purge_approvals FROM %I',api_role);
  EXECUTE format('REVOKE ALL ON FUNCTION app.tupad_move_applicant(uuid,uuid,integer,boolean),app.tupad_process_expired_applicants(integer) FROM %I',api_role);
 END LOOP;
END $$;
-- Permanent deletion remains owner-only, unscheduled and disabled for the runtime.
REVOKE ALL ON FUNCTION app.tupad_process_expired_applicants(integer) FROM epeso_tupad_runtime;
${base}
${extended}
${grants}
-- Preserve IDs, versions, original source snapshots, classifications, amounts and timestamps.
INSERT INTO app.spes_applications(${names}) SELECT ${sourceValues} FROM app_staging.spes_applications WHERE NOT is_test AND source_sha256 IS NOT NULL;
INSERT INTO app.spes_activity_events(id,record_id,actor_id,action,record_version,created_at) SELECT e.id,e.record_id,e.actor_id,e.action,e.record_version,e.created_at FROM app_staging.spes_activity_events e JOIN app.spes_applications s ON s.id=e.record_id;
INSERT INTO app.spes_notification_reads(user_id,event_id) SELECT n.user_id,n.event_id FROM app_staging.spes_notification_reads n JOIN app.spes_activity_events e ON e.id=n.event_id;
INSERT INTO app.audit_logs(${auditColumns.join(',')}) SELECT ${auditColumns.map(c=>'a.'+c).join(',')} FROM app_staging.audit_logs a WHERE
 (a.entity_type='spes_applications' AND EXISTS(SELECT 1 FROM app.spes_applications s WHERE s.id::text=a.entity_id))
 OR (a.entity_type='spes_import' AND a.metadata->>'source'='approved_spes_import');
DO $$ BEGIN
 IF current_setting('epeso.tupad_before') IS DISTINCT FROM ${digest} OR (SELECT count(*) FROM app.spes_applications)<>753 THEN RAISE EXCEPTION 'PRESERVATION_CHECK_FAILED';END IF;
END $$;
COMMIT;
-- Separate approval is still needed for SPES assignments to selected ACTIVE ADMIN profiles.
-- Then configure both apps for app + the existing epeso_tupad_runtime connection.
-- Enable SPES_ENABLED and TUPAD_LIFECYCLE_ENABLED only after runtime checks pass.
`;
}
if(process.argv[1]?.endsWith("shared-database-plan.ts")) {
 const output=process.argv[2];if(!output?.endsWith(".sql"))throw new Error("SQL_OUTPUT_PATH_REQUIRED");
 writeFileSync(output,sharedDatabasePlan(),{mode:0o600});
 console.log("Shared-database SQL prepared for review only; nothing executed.");
}
