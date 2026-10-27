/** Operator-only schema activation. Never import into a route/Server Action. */
import "server-only";
import type postgres from "postgres";
import { createHash } from "node:crypto";
import { privateImportMigrationArtifacts, PRIVATE_IMPORT_MIGRATIONS } from "../../src/features/tupad/management/private-import-gate";
import { SYSTEM_ROLES, PERMISSION_KEYS, DEFAULT_ROLE_PERMISSIONS } from "../../src/db/catalog";
import { TUPAD_SOURCE_BATCHES } from "../../src/features/tupad/management/model";

export const OPERATION1_TARGET = Object.freeze({
  projectRef: "dmxsxayvyvivxvvxvodx", database: "postgres", schema: "app",
  maintenanceRole: "postgres", host: "aws-0-ap-northeast-1.pooler.supabase.com", port: 5432,
});
export const OPERATION1_TABLES = Object.freeze([
  "tupad_participations", "tupad_people", "tupad_batches", "tupad_creator_authorizations",
  "tupad_import_runs", "tupad_records", "tupad_reviewer_authorizations", "tupad_application_decisions",
  "tupad_private_migration_ledger", "tupad_import_review_events", "tupad_private_import_executions", "tupad_private_import_rows",
]);
const functions = ["guard_tupad_update", "tupad_managed_version", "tupad_decisions_append_only", "tupad_private_import_append_only"];
const foundationTables = ["audit_logs", "permissions", "positions", "profiles", "role_permissions", "roles", "user_program_assignments"];
const apiRoles = ["anon", "authenticated", "service_role", "authenticator"];
const stamps = ["1791209486735", "1791209617746"];
export const OPERATION1_LOCK = [194805, 101] as const;
type Row = Record<string, unknown>;
export type Operation1Wire = {
  query(text: string, parameters?: readonly (string | number)[]): Promise<{ rows: Row[]; command: string }>;
};
export type Operation1Target = {
  kind: "hosted" | "disposable"; database: string; maintenanceRole: string;
  systemIdentifier: string; windowEndsAt: number;
};
export type Operation1Code = "TARGET_REFUSED" | "OWNERSHIP_REFUSED" | "FOUNDATION_REFUSED" | "GRANTS_REFUSED"
  | "MIGRATIONS_REFUSED" | "ALREADY_PRESENT" | "CONCURRENT_EXECUTION" | "WINDOW_CLOSED"
  | "CONNECTION_ACQUISITION_TIMEOUT" | "CONNECTION_ACQUISITION_FAILED" | "CONNECTION_CLEANUP_UNCONFIRMED"
  | "VALIDATION_FAILED" | "PRECOMMIT_FAILED" | "ROLLBACK_UNCONFIRMED" | "COMMIT_UNCERTAIN" | "COMMITTED_VERIFICATION_FAILED";
export class Operation1Error extends Error {
  constructor(public readonly code: Operation1Code, public readonly state: "not_started" | "rolled_back" | "unknown" | "committed" = "not_started") {
    super(`Operation 1 stopped: ${code}. No automatic retry is permitted.`);
  }
}
const refuse = (code: Operation1Code): never => { throw new Operation1Error(code); };
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const identifier = (value: string) => '"' + value.replaceAll('"', '""') + '"';
function verifiedArtifacts(root: string) {
  try { return privateImportMigrationArtifacts(root); }
  catch { return refuse('MIGRATIONS_REFUSED'); }
}

/** Postgres.js cold reserve()+fetch_types:false can stall after startup's
 * ReadyForQuery, beyond connect_timeout. A read-only probe finishes opening the
 * dedicated client first. Then pin one physical connection; never retry. The
 * deadline covers BOTH the probe and reservation, not only socket startup. */
export async function reserveOperation1(client: postgres.Sql, timeoutMs = 10_000) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 10_000 || client.options.max !== 1 || client.options.prepare !== false)
    throw new Operation1Error("CONNECTION_ACQUISITION_FAILED");
  let stopped = false, timer: ReturnType<typeof setTimeout> | undefined;
  let pinned: postgres.ReservedSql;
  try {
    const acquisition = (async () => {
      await client.unsafe("SELECT 1 AS operation1_connection_probe");
      if (stopped) throw new Operation1Error("CONNECTION_ACQUISITION_TIMEOUT");
      const connection = await client.reserve();
      if (stopped) { connection.release(); throw new Operation1Error("CONNECTION_ACQUISITION_TIMEOUT"); }
      return connection;
    })();
    pinned = await Promise.race([acquisition, new Promise<never>((_, reject) => {
      timer = setTimeout(() => { stopped = true; reject(new Operation1Error("CONNECTION_ACQUISITION_TIMEOUT")); }, timeoutMs);
    })]);
  } catch (error) {
    stopped = true;
    // Only this invocation's dedicated pool: terminate pending acquisition and
    // prevent any late reservation from being used. No server cancellation or
    // transaction retry. end(timeout:0) is the supported immediate-close API.
    try { await client.end({ timeout: 0 }); }
    catch { throw new Operation1Error("CONNECTION_CLEANUP_UNCONFIRMED"); }
    throw new Operation1Error(error instanceof Operation1Error ? error.code : "CONNECTION_ACQUISITION_FAILED");
  } finally { if (timer) clearTimeout(timer); }
  const wire: Operation1Wire = { async query(text, parameters = []) {
    const result = await pinned.unsafe(text, [...parameters]);
    return { rows: Array.from(result) as Row[], command: result.command };
  } };
  return { wire, release: () => pinned.release() };
}

async function identity(wire: Operation1Wire, target: Operation1Target, backend?: unknown) {
  const { rows: [row] } = await wire.query(`SELECT current_database() AS database,current_user AS role,session_user AS login,
    pg_backend_pid() AS backend,current_setting('server_version_num')::int AS version,
    current_setting('cluster_name') AS marker,inet_server_addr() IS NULL AS local,
    (SELECT system_identifier::text FROM pg_control_system()) AS system_identifier,
    (SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()) AS owner`);
  if (!row || row.database !== target.database || row.role !== target.maintenanceRole || row.login !== row.role
    || row.owner !== row.role || row.system_identifier !== target.systemIdentifier || row.version !== 170011
    || (backend !== undefined && row.backend !== backend)) refuse("TARGET_REFUSED");
  if (target.kind === "hosted") {
    if (target.database !== OPERATION1_TARGET.database || target.maintenanceRole !== OPERATION1_TARGET.maintenanceRole || row.local) refuse("TARGET_REFUSED");
  } else if (!/^op1_fixture_[a-f0-9]{10}$/.test(target.database) || target.maintenanceRole !== "postgres"
    || row.marker !== "epeso_t3_disposable" || row.local !== true) refuse("TARGET_REFUSED");
  return row.backend;
}

async function history(wire: Operation1Wire) {
  const { rows } = await wire.query("SELECT hash,created_at::text AS stamp FROM drizzle.__drizzle_migrations ORDER BY created_at");
  if (rows.length !== 2 || rows.some((row, i) => row.hash !== PRIVATE_IMPORT_MIGRATIONS[i].hash || row.stamp !== stamps[i])) refuse("FOUNDATION_REFUSED");
}

/** Shared by execution and the separate read-only preflight. Keep the fixed
 * role-list parameter a PostgreSQL array literal with an explicit text[] cast:
 * fetch_types:false does not discover the pg_catalog.name[] serializer. */
export async function verifyOperation1PrivateBoundary(wire: Operation1Wire, owner: string) {
  const { rows: schemas } = await wire.query("SELECT nspname,pg_get_userbyid(nspowner) AS owner FROM pg_namespace WHERE nspname IN ('app','drizzle') ORDER BY nspname");
  if (schemas.length !== 2 || schemas.some(row => row.owner !== owner)) refuse("OWNERSHIP_REFUSED");
  const { rows: [bad] } = await wire.query(`SELECT
    EXISTS(SELECT 1 FROM pg_namespace n CROSS JOIN LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
      WHERE n.nspname IN ('app','drizzle') AND a.grantee<>n.nspowner) AS schema_acl,
    EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname=ANY($1::text[]) AND
      (has_schema_privilege(r.oid,'app','USAGE,CREATE') OR has_schema_privilege(r.oid,'drizzle','USAGE,CREATE'))) AS api,
    EXISTS(SELECT 1 FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
      WHERE d.defaclrole=(SELECT oid FROM pg_roles WHERE rolname=$2) AND (d.defaclnamespace=0 OR d.defaclnamespace='app'::regnamespace)
      AND a.grantee<>d.defaclrole AND a.grantee<>0 AND a.grantee NOT IN (SELECT oid FROM pg_roles WHERE rolname=ANY($1::text[]))) AS defaults`,
    // Text-array parameter is encoded explicitly, not SQL interpolation.
    ['{' + apiRoles.join(',') + '}', owner]);
  if (!bad || bad.schema_acl !== false || bad.api !== false || bad.defaults !== false) refuse("GRANTS_REFUSED");
  const { rows: owners } = await wire.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('app','drizzle') AND c.relowner<>(SELECT oid FROM pg_roles WHERE rolname=$1)
    UNION ALL SELECT p.proname FROM pg_proc p WHERE p.pronamespace='app'::regnamespace AND p.proowner<>(SELECT oid FROM pg_roles WHERE rolname=$1)`, [owner]);
  if (owners.length) refuse("OWNERSHIP_REFUSED");
  const { rows: exposure } = await wire.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault(CASE WHEN c.relkind='S' THEN 's'::"char" ELSE 'r'::"char" END,c.relowner))) a
    WHERE n.nspname IN ('app','drizzle') AND c.relkind IN ('r','p','v','m','S','f') AND a.grantee<>c.relowner
    UNION ALL SELECT p.proname FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    WHERE p.pronamespace='app'::regnamespace AND a.grantee<>p.proowner
    UNION ALL SELECT t.typname FROM pg_type t CROSS JOIN LATERAL aclexplode(coalesce(t.typacl,acldefault('T',t.typowner))) a
    WHERE t.typnamespace='app'::regnamespace AND t.typname='tupad_status' AND a.grantee<>t.typowner`);
  if (exposure.length) refuse("GRANTS_REFUSED");
  const { rows: columnExposure } = await wire.query(`SELECT a.attname FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    CROSS JOIN LATERAL aclexplode(a.attacl) x WHERE n.nspname IN ('app','drizzle') AND x.grantee<>c.relowner`);
  if (columnExposure.length) refuse("GRANTS_REFUSED");
}

/** Only bounded aggregate digests leave SQL, never profile/audit record values. */
async function preservedState(wire: Operation1Wire) {
  const data: Row[] = [];
  for (const table of [...foundationTables.map(name => 'app.' + name), 'drizzle.__drizzle_migrations']) {
    const qualified = table.split('.').map(identifier).join('.');
    const { rows } = await wire.query(`SELECT count(*)::text AS count,
      encode(sha256(convert_to(coalesce(string_agg(encode(sha256(convert_to(row_to_json(t)::text,'UTF8')),'hex'),''
      ORDER BY encode(sha256(convert_to(row_to_json(t)::text,'UTF8')),'hex')),''),'UTF8')),'hex') AS digest FROM ${qualified} t`);
    data.push({ table, ...rows[0] });
  }
  const { rows: metadata } = await wire.query(`SELECT 'database' AS kind,datname AS name,coalesce(datacl::text,'') AS definition FROM pg_database WHERE datname=current_database()
    UNION ALL SELECT 'schema',nspname,nspowner::text||coalesce(nspacl::text,'') FROM pg_namespace WHERE nspname IN ('app','drizzle')
    UNION ALL SELECT 'defaults',oid::text,defaclrole::text||defaclnamespace::text||defaclobjtype::text||defaclacl::text FROM pg_default_acl
    UNION ALL SELECT 'membership',roleid::text||':'||member::text,to_jsonb(m)::text FROM pg_auth_members m
    UNION ALL SELECT 'type',t.typname,t.typowner::text||coalesce(t.typacl::text,'') FROM pg_type t WHERE t.typnamespace='app'::regnamespace AND t.typname='account_status'
    UNION ALL SELECT 'function',p.proname,pg_get_functiondef(p.oid)||coalesce(p.proacl::text,'') FROM pg_proc p
      WHERE p.pronamespace='app'::regnamespace AND p.proname IN ('touch_updated_at','reject_audit_mutation','protect_system_roles','reject_role_truncate')
    UNION ALL SELECT 'relation',c.relname,c.relowner::text||coalesce(c.relacl::text,'') FROM pg_class c
      WHERE c.relnamespace='app'::regnamespace AND c.relname=ANY($1::text[])
    ORDER BY kind,name,definition`, ['{' + foundationTables.join(',') + '}']);
  return { data, metadata };
}

async function foundation(wire: Operation1Wire) {
  await history(wire);
  const { rows: existing } = await wire.query(`SELECT typname AS name FROM pg_type WHERE typnamespace='app'::regnamespace AND typname LIKE 'tupad%'
    UNION ALL SELECT relname FROM pg_class WHERE relnamespace='app'::regnamespace AND relname LIKE 'tupad%'
    UNION ALL SELECT proname FROM pg_proc WHERE pronamespace='app'::regnamespace AND (proname LIKE 'tupad%' OR proname='guard_tupad_update')`);
  if (existing.length) refuse("ALREADY_PRESENT");
  const { rows: tables } = await wire.query("SELECT tablename FROM pg_tables WHERE schemaname='app' ORDER BY tablename COLLATE \"C\"");
  if (!equal(tables.map(row => row.tablename), foundationTables)) refuse("FOUNDATION_REFUSED");
  const { rows: [size] } = await wire.query("SELECT coalesce(sum(pg_total_relation_size(c.oid)),0)::text AS bytes FROM pg_class c WHERE c.relnamespace IN ('app'::regnamespace,'drizzle'::regnamespace) AND c.relkind='r'");
  if (!size || BigInt(String(size.bytes)) > BigInt(64 * 1024 * 1024)) refuse("FOUNDATION_REFUSED");
  const { rows: roles } = await wire.query("SELECT key,is_system FROM app.roles ORDER BY key COLLATE \"C\"");
  if (!equal(roles, SYSTEM_ROLES.map(role => ({ key: role.key, is_system: true })).sort((a, b) => a.key.localeCompare(b.key)))) refuse("FOUNDATION_REFUSED");
  const { rows: permissions } = await wire.query("SELECT key FROM app.permissions ORDER BY key COLLATE \"C\"");
  if (!equal(permissions.map(row => row.key), [...PERMISSION_KEYS].sort())) refuse("FOUNDATION_REFUSED");
  const { rows: grants } = await wire.query("SELECT r.key AS role,p.key AS permission FROM app.role_permissions g JOIN app.roles r ON r.id=g.role_id JOIN app.permissions p ON p.id=g.permission_id ORDER BY r.key COLLATE \"C\",p.key COLLATE \"C\"");
  const expected = Object.entries(DEFAULT_ROLE_PERMISSIONS).flatMap(([role, keys]) => keys.map(permission => ({ role, permission })))
    .sort((a, b) => { const x=a.role+'\0'+a.permission,y=b.role+'\0'+b.permission; return x<y?-1:x>y?1:0; });
  if (!equal(grants, expected) || grants.length !== 219) refuse("FOUNDATION_REFUSED");
  const { rows: guards } = await wire.query("SELECT tgname FROM pg_trigger WHERE tgrelid='app.audit_logs'::regclass AND tgname IN ('audit_logs_append_only','audit_logs_no_truncate') AND tgenabled='O' ORDER BY tgname");
  if (guards.length !== 2) refuse("FOUNDATION_REFUSED");
}

async function installed(wire: Operation1Wire, owner: string) {
  await history(wire); await verifyOperation1PrivateBoundary(wire, owner);
  const { rows: tables } = await wire.query("SELECT tablename FROM pg_tables WHERE schemaname='app' ORDER BY tablename COLLATE \"C\"");
  if (!equal(tables.map(row => row.tablename), [...foundationTables, ...OPERATION1_TABLES].sort())) refuse("VALIDATION_FAILED");
  const { rows: ledger } = await wire.query("SELECT ordinal,file,sha256 FROM app.tupad_private_migration_ledger ORDER BY ordinal");
  if (!equal(ledger, PRIVATE_IMPORT_MIGRATIONS.slice(2).map((step, index) => ({ ordinal: index + 1, file: step.file, sha256: step.hash })))) refuse("VALIDATION_FAILED");
  const { rows: batches } = await wire.query("SELECT id,year,label,source_file,official_batch_number FROM app.tupad_batches ORDER BY id");
  if (!equal(batches, TUPAD_SOURCE_BATCHES.map(batch => ({ id: batch.id, year: batch.year, label: batch.label, source_file: batch.file, official_batch_number: null })).sort((a, b) => a.id.localeCompare(b.id)))) refuse("VALIDATION_FAILED");
  for (const table of OPERATION1_TABLES.filter(name => !['tupad_batches', 'tupad_private_migration_ledger'].includes(name))) {
    const { rows: [row] } = await wire.query(`SELECT count(*)::int AS count FROM app.${identifier(table)}`);
    if (row?.count !== 0) refuse("VALIDATION_FAILED");
  }
  const { rows: definitions } = await wire.query(`SELECT p.proname,p.prosecdef,p.proconfig::text AS proconfig,pg_get_userbyid(p.proowner) AS owner FROM pg_proc p
    WHERE p.pronamespace='app'::regnamespace AND p.proname=ANY($1::text[]) ORDER BY p.proname`, ['{' + functions.join(',') + '}']);
  if (definitions.length !== 4 || definitions.some(row => row.prosecdef !== false || row.owner !== owner || row.proconfig !== '{search_path=pg_catalog}')) refuse("VALIDATION_FAILED");
  const { rows: statuses } = await wire.query("SELECT e.enumlabel,pg_get_userbyid(t.typowner) AS owner FROM pg_type t JOIN pg_enum e ON e.enumtypid=t.oid WHERE t.typnamespace='app'::regnamespace AND t.typname='tupad_status' ORDER BY e.enumsortorder");
  if (!equal(statuses.map(row => row.enumlabel), ['Pending', 'Approved', 'Released', 'Completed']) || statuses.some(row => row.owner !== owner)) refuse("VALIDATION_FAILED");
  const { rows: [guards] } = await wire.query(`SELECT
    (SELECT count(*)::int FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='app'::regnamespace AND c.relname=ANY($1::text[]) AND NOT t.tgisinternal AND t.tgenabled='O') AS triggers,
    NOT EXISTS(SELECT 1 FROM pg_constraint k WHERE k.connamespace='app'::regnamespace AND NOT k.convalidated) AS constraints,
    NOT EXISTS(SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid WHERE c.relnamespace='app'::regnamespace AND NOT(i.indisvalid AND i.indisready)) AS indexes`, ['{' + OPERATION1_TABLES.join(',') + '}']);
  if (guards?.triggers !== 12 || guards?.constraints !== true || guards?.indexes !== true) refuse("VALIDATION_FAILED");
}

/** One explicit transaction. A thrown COMMIT (including lost ACK) is always
 * uncertain: no ROLLBACK/reconnect/retry is attempted after COMMIT was sent. */
export async function executeOperation1(wire: Operation1Wire, target: Operation1Target, root: string) {
  let begun = false, committing = false, committed = false;
  const windowOpen = () => { if (!Number.isFinite(target.windowEndsAt) || Date.now() + 120_000 >= target.windowEndsAt) refuse("WINDOW_CLOSED"); };
  try {
    windowOpen();
    const artifacts = verifiedArtifacts(root); // Before database traffic.
    await wire.query("BEGIN"); begun = true;
    await wire.query("SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='30s'; SET LOCAL idle_in_transaction_session_timeout='15s'; SET LOCAL transaction_timeout='120s'; SET LOCAL search_path=pg_catalog");
    const backend = await identity(wire, target);
    const { rows: [lock] } = await wire.query("SELECT pg_try_advisory_xact_lock($1::int,$2::int) AS locked", OPERATION1_LOCK);
    if (lock?.locked !== true) refuse("CONCURRENT_EXECUTION");
    await verifyOperation1PrivateBoundary(wire, target.maintenanceRole);
    // Bounded maintenance-window locks freeze foundation data/history while
    // snapshots and new FK dependencies are validated. No Auth/session locks.
    await wire.query("LOCK TABLE " + [...foundationTables.map(name => 'app.' + identifier(name)), 'drizzle.__drizzle_migrations'].join(',') + " IN SHARE MODE");
    await foundation(wire);
    const preserved = await preservedState(wire);
    for (const artifact of artifacts.slice(2)) await wire.query(artifact.sql);
    for (const [index, artifact] of artifacts.slice(2).entries()) await wire.query("INSERT INTO app.tupad_private_migration_ledger(ordinal,file,sha256) VALUES($1,$2,$3)", [index + 1, artifact.file, artifact.hash]);
    await installed(wire, target.maintenanceRole);
    if (!equal(preserved, await preservedState(wire))) refuse("VALIDATION_FAILED");
    await identity(wire, target, backend); windowOpen();
    // Rehash before COMMIT as well. No lazy file reads during migration execution.
    const current = verifiedArtifacts(root);
    if (!equal(artifacts, current)) refuse("MIGRATIONS_REFUSED");
    committing = true;
    const commit = await wire.query("COMMIT");
    if (commit.command !== 'COMMIT') throw new Operation1Error("COMMIT_UNCERTAIN", "unknown");
    committed = true;
    await wire.query("BEGIN READ ONLY");
    await wire.query("SET LOCAL statement_timeout='30s'; SET LOCAL transaction_timeout='120s'; SET LOCAL lock_timeout='3s'");
    await identity(wire, target, backend); await installed(wire, target.maintenanceRole);
    if (!equal(preserved, await preservedState(wire))) refuse("VALIDATION_FAILED");
    await wire.query("ROLLBACK"); // Ends post-commit read-only verification only.
    return { state: "committed_verified" as const, migrations: 4, ledgerEntries: 4, tables: 12, personalRecords: 0 };
  } catch (error) {
    if (committed) throw new Operation1Error("COMMITTED_VERIFICATION_FAILED", "committed");
    if (committing) throw new Operation1Error("COMMIT_UNCERTAIN", "unknown");
    let state: "not_started" | "rolled_back" = "not_started";
    if (begun) {
      try { if ((await wire.query("ROLLBACK")).command !== 'ROLLBACK') throw new Error(); state = "rolled_back"; }
      catch { throw new Operation1Error("ROLLBACK_UNCONFIRMED", "unknown"); }
    }
    throw new Operation1Error(error instanceof Operation1Error ? error.code : "PRECOMMIT_FAILED", state);
  }
}

export function operation1ManifestDigest() {
  return createHash('sha256').update(JSON.stringify(PRIVATE_IMPORT_MIGRATIONS)).digest('hex');
}
