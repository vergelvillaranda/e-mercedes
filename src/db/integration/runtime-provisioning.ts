import "server-only";
import { readMigrationFiles } from "drizzle-orm/migrator";
import path from "node:path";
import { runtimeRights } from "./candidates";
import { candidateMigrationPlan } from "./migration-plan";

export type RuntimeProvisioningTarget = Readonly<{
  database: string;
  runtimeRole: string;
  maintenanceRole: string;
}>;

/** Offline SQL artifact, NOT a hosted executor, environment switch or migration.
 * The operator must independently approve the target and run each phase in its
 * own transaction. Credentials are deliberately absent from the plan API.
 */
export function spesRuntimeProvisioningPlan(root: string, target: RuntimeProvisioningTarget) {
  const identifier = /^[a-z][a-z0-9_]{2,62}$/;
  if (!target || Object.keys(target).sort().join(",") !== "database,maintenanceRole,runtimeRole" ||
    !Object.values(target).every(value => typeof value === "string" && identifier.test(value)) ||
    !/^(?:epeso_runtime_|sp_runtime_)[a-z0-9_]+$/.test(target.runtimeRole) ||
    target.runtimeRole === target.maintenanceRole) throw new Error("RUNTIME_PROVISIONING_TARGET_INVALID");
  const quote = (name: string) => `"${name}"`;
  const role = quote(target.runtimeRole), database = quote(target.database);
  const rights = runtimeRights(["spes"]);
  const candidate = candidateMigrationPlan(root).find(item => item.module === "spes")!;
  const foundation = readMigrationFiles({ migrationsFolder: path.join(root, "drizzle") });
  if (foundation.length !== 2) throw new Error("FOUNDATION_MIGRATION_REVIEW_REQUIRED");
  const history = foundation.map(item => `('${item.hash}',${item.folderMillis}::bigint)`).join(",");
  const targetGuard = `IF current_database() <> '${target.database}' OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999 THEN
    RAISE EXCEPTION 'RUNTIME_TARGET_REVIEW_REQUIRED' USING ERRCODE='42501'; END IF;`;
  const ownerGuard = `IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='${target.maintenanceRole}') OR
    NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname='app' AND nspowner=(SELECT oid FROM pg_roles WHERE rolname='${target.maintenanceRole}')) OR
    EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname IN ('app','drizzle') AND c.relowner<>(SELECT oid FROM pg_roles WHERE rolname='${target.maintenanceRole}')) THEN
    RAISE EXCEPTION 'MAINTENANCE_OWNERSHIP_REVIEW_REQUIRED' USING ERRCODE='42501'; END IF;`;
  const roleGuard = `IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='${target.runtimeRole}' AND
    NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit)) OR
    EXISTS (SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname='${target.runtimeRole}')) OR
    EXISTS (SELECT 1 FROM pg_shdepend WHERE refclassid='pg_authid'::regclass AND
      refobjid=(SELECT oid FROM pg_roles WHERE rolname='${target.runtimeRole}') AND deptype='o') THEN
    RAISE EXCEPTION 'RUNTIME_IDENTITY_REVIEW_REQUIRED' USING ERRCODE='42501'; END IF;`;
  // Effective checks intentionally include PUBLIC and every connectable DB.
  // No per-role REVOKE can subtract PUBLIC TEMP; never repair that here.
  const ddlGuard = `IF EXISTS (SELECT 1 FROM pg_database WHERE datallowconn AND
      has_database_privilege('${target.runtimeRole}',oid,'CONNECT') AND
      has_database_privilege('${target.runtimeRole}',oid,'CREATE,TEMP')) OR
    has_database_privilege('${target.runtimeRole}',current_database(),'CREATE,TEMP') OR
    EXISTS (SELECT 1 FROM pg_namespace WHERE has_schema_privilege('${target.runtimeRole}',oid,'CREATE')) THEN
    RAISE EXCEPTION 'PUBLIC_OR_INHERITED_DDL_REVIEW_REQUIRED' USING ERRCODE='42501'; END IF;`;
  const prepareSql = `-- Phase A: run atomically as the separately approved provisioning operator.
DO $preflight$ BEGIN
  ${targetGuard}
  ${ownerGuard}
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='${target.runtimeRole}') THEN
    RAISE EXCEPTION 'RUNTIME_ROLE_ALREADY_EXISTS' USING ERRCODE='42501'; END IF;
  IF EXISTS ((SELECT hash,created_at::bigint FROM drizzle.__drizzle_migrations EXCEPT VALUES ${history})
    UNION ALL (VALUES ${history} EXCEPT SELECT hash,created_at::bigint FROM drizzle.__drizzle_migrations)) OR
    (SELECT count(*) FROM drizzle.__drizzle_migrations) <> 2 THEN
    RAISE EXCEPTION 'FOUNDATION_HISTORY_REVIEW_REQUIRED' USING ERRCODE='42501'; END IF;
  IF to_regclass('app.spes_applications') IS NULL OR
    (SELECT count(*) FROM pg_trigger WHERE tgrelid='app.audit_logs'::regclass AND NOT tgisinternal AND
      tgname IN ('audit_logs_append_only','audit_logs_no_truncate') AND tgenabled='O') <> 2 OR
    NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='app.spes_applications'::regclass AND
      tgname='spes_guard_update' AND tgenabled='O') THEN
    RAISE EXCEPTION 'REQUIRED_MIGRATIONS_OR_GUARDS_MISSING' USING ERRCODE='42501'; END IF;
END $preflight$;
CREATE ROLE ${role} NOLOGIN PASSWORD NULL NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
DO $effective$ BEGIN ${ddlGuard} END $effective$;
GRANT CONNECT ON DATABASE ${database} TO ${role};
GRANT USAGE ON SCHEMA app TO ${role};
GRANT USAGE ON TYPE app.spes_status TO ${role};
${Object.entries(rights).flatMap(([table, matrix]) => Object.entries(matrix).map(([right, columns]) =>
    `GRANT ${right.toUpperCase()} (${columns.map(quote).join(", ")}) ON TABLE app.${quote(table)} TO ${role};`)).join("\n")}
-- No sequences, DELETE, TRUNCATE, memberships, future-object or ownership grants.
`;
  const activationSql = `-- Phase B: credentials installed securely by the operator, never by this artifact.
-- Requires privileged boolean-only pg_authid inspection; if unavailable, STOP.
DO $activation$ BEGIN
  ${targetGuard}
  ${ownerGuard}
  ${roleGuard}
  ${ddlGuard}
  IF NOT EXISTS (SELECT 1 FROM pg_authid WHERE rolname='${target.runtimeRole}' AND
    NOT rolcanlogin AND rolpassword LIKE 'SCRAM-SHA-256$%') THEN
    RAISE EXCEPTION 'SECURE_CREDENTIAL_INSTALLATION_REQUIRED' USING ERRCODE='42501'; END IF;
END $activation$;
ALTER ROLE ${role} LOGIN;
-- Before delivering credentials or binding the application, run the existing
-- strict effective catalog gate through a new runtime connection. No fallback.
`;
  const disableSql = `-- Phase C1: commit disablement separately before grant cleanup.
-- NOLOGIN/password invalidation do NOT terminate existing sessions or poolers.
DO $disable$ BEGIN ${targetGuard} ${roleGuard} END $disable$;
ALTER ROLE ${role} NOLOGIN PASSWORD NULL;
`;
  const revokeSql = `-- Phase C2: separate atomic cleanup; preserve all records, roles and ownership.
DO $revoke$ BEGIN
  ${targetGuard} ${roleGuard}
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='${target.runtimeRole}' AND rolcanlogin) THEN
    RAISE EXCEPTION 'DISABLE_RUNTIME_FIRST' USING ERRCODE='42501'; END IF;
END $revoke$;
${Object.entries(rights).flatMap(([table, matrix]) => Object.entries(matrix).map(([right, columns]) =>
    `REVOKE ${right.toUpperCase()} (${columns.map(quote).join(", ")}) ON TABLE app.${quote(table)} FROM ${role} RESTRICT;`)).join("\n")}
REVOKE USAGE ON TYPE app.spes_status FROM ${role} RESTRICT;
REVOKE USAGE ON SCHEMA app FROM ${role} RESTRICT;
REVOKE CONNECT ON DATABASE ${database} FROM ${role} RESTRICT;
-- PUBLIC CONNECT, if present, remains additive. Credential disablement and
-- catalog revalidation are essential; do not claim existing sessions are ended.
`;
  return Object.freeze({
    scope: "spes" as const, target: Object.freeze({ ...target }),
    candidateHash: candidate.sha256, foundationHashes: Object.freeze(foundation.map(item => item.hash)),
    prepareSql, activationSql, disableSql, revokeSql,
    execution: "Each phase requires its own transaction; no automatic execution or hosted approval" as const,
    credentialInstallation: "Separately authorized secret delivery, SCRAM, statement/error logging controls; never place credentials in this plan, shell arguments or reports" as const,
    rollback: "Disable application bindings; commit C1; commit C2; verify effective privileges and existing connections. Retain identity, schema, migration history and audit records; never DROP OWNED or restore elevated runtime" as const,
    hostedBlockers: Object.freeze([
      "Effective PUBLIC CONNECT/TEMP and provider function privileges require dependency/owner review; this plan never revokes PUBLIC",
      "Strict gate across connectable databases and user functions must pass unchanged; otherwise keep bindings disabled",
      "SPES candidate migration is separately approved and hash/schema verified before provisioning; this plan applies no migration",
      "Provider provisioning authority, pg_authid boolean inspection, custom-role poolers/TLS, credential custody and session draining remain unverified",
      "Off-device recovery remains deferred; explicit owner risk acceptance is required before hosted execution",
    ]),
  });
}
