/** Phase 3A: real disposable SQL; verified identities are mocked, never Supabase.
 * Reuses the existing independent container/socket/cluster checks. No env loader.
 */
import { randomBytes, randomUUID } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import * as foundation from "../../src/db/schema";
import { seedFoundation } from "../../src/db/seed";
import { SYSTEM_ROLES } from "../../src/db/catalog";
import { candidateMigrationPlan } from "../../src/db/integration/migration-plan";
import { spesRuntimeProvisioningPlan } from "../../src/db/integration/runtime-provisioning";
import { verifyIsolatedRuntime } from "../../src/db/integration/runtime-gate";
import { IntegrationReadinessError } from "../../src/db/integration/configuration";
import { isolatedSpesBinding } from "../../src/db/integration/spes-binding";
import { createSpesPersistenceService } from "../../src/features/spes/persistence/service";
import { spesFormDefaults } from "../../src/features/spes/form-validation";
import { createSpesFixture, closeSpesFixture } from "../spes-persistence/fixture";

const clients: postgres.Sql[] = [];
let assertions = 0, sqlAssertions = 0, scenarios = 0, stage = "isolation";
function check(value: unknown): asserts value { assertions++; if (!value) throw new Error("PROVISIONING_ASSERTION_FAILED"); }
function sqlCheck(value: unknown): asserts value { sqlAssertions++; check(value); }
function result(scenario: string) { scenarios++; process.stdout.write(JSON.stringify({ scenario, result: "passed" }) + "\n"); }
async function refused(run: () => Promise<unknown>, expected = "42501") {
  let code: unknown;
  try { await run(); } catch (error) { code = (error as { code?: unknown }).code; }
  if (code !== expected) process.stdout.write(JSON.stringify({ diagnostic: "SQLSTATE_ASSERTION", expected,
    received: typeof code === "string" && /^[A-Z0-9]{5}$/.test(code) ? code : "NO_EXPECTED_SQLSTATE" }) + "\n");
  sqlCheck(code === expected);
}
async function main() {
  const f = await createSpesFixture(check, sqlCheck); stage = "disposable-sql";
  const { maintenance, owner, database } = f;
  const ownerDb = drizzle(maintenance, { schema: foundation, logger: false });
  await maintenance.unsafe("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY)");
  await migrate(ownerDb, { migrationsFolder: "drizzle", migrationsSchema: "drizzle", migrationsTable: "__drizzle_migrations" });
  const candidate = candidateMigrationPlan(process.cwd()).find(item => item.module === "spes")!;
  await maintenance.begin(tx => tx.unsafe(candidate.sql));
  const seeded = await seedFoundation(ownerDb); sqlCheck(seeded.rolesCreated === 5 && seeded.grantsCreated === 219);
  const roleIds = Object.fromEntries((await maintenance`SELECT key,id FROM app.roles`).map(r => [r.key, r.id]));
  const ids = Object.fromEntries([...SYSTEM_ROLES.map(r => r.key), "DISABLED", "UNASSIGNED", "TUPAD_ONLY"].map(key => [key, randomUUID()]));
  for (const [key, id] of Object.entries(ids)) {
    await maintenance`INSERT INTO auth.users(id) VALUES (${id})`;
    await ownerDb.insert(foundation.profiles).values({ id, fullName: "Fictional provisioning operator", username: `provision.${key.toLowerCase()}`,
      roleId: roleIds[["DISABLED", "UNASSIGNED", "TUPAD_ONLY"].includes(key) ? "STAFF" : key], accountStatus: key === "DISABLED" ? "DISABLED" : "ACTIVE" });
    if (key !== "UNASSIGNED") await ownerDb.insert(foundation.userProgramAssignments).values({ userId: id, programKey: key === "TUPAD_ONLY" ? "TUPAD" : "SPES" });
  }
  const admin = postgres({ host: "/tmp/e-peso-lp-socket.H50yECIx/s", port: 5432, database, username: "postgres", password: "", ssl: false,
    prepare: false, max: 1, connect_timeout: 3, debug: false, onnotice() {} }); clients.push(admin);
  await f.guard(admin, database, "postgres");
  await admin.unsafe("SET log_statement='none'; SET log_min_error_statement='panic'; SET password_encryption='scram-sha-256'");
  const runtime = `sp_runtime_${randomBytes(5).toString("hex")}`;
  const plan = spesRuntimeProvisioningPlan(process.cwd(), { database, runtimeRole: runtime, maintenanceRole: owner });
  const apply = (sql: string) => admin.begin(tx => tx.unsafe(sql));
  const roleAbsent = async () => !(await admin`SELECT 1 FROM pg_roles WHERE rolname=${runtime}`).length;
  async function counts() {
    return (await maintenance`SELECT (SELECT count(*)::int FROM app.spes_applications) AS records,(SELECT count(*)::int FROM app.audit_logs) AS audits`)[0];
  }
  const foundationBefore = JSON.stringify(await maintenance`SELECT (SELECT jsonb_agg(r ORDER BY key) FROM app.roles r) AS roles,
    (SELECT jsonb_agg(p ORDER BY key) FROM app.permissions p) AS permissions,
    (SELECT jsonb_agg(g ORDER BY role_id,permission_id) FROM app.role_permissions g) AS grants,
    (SELECT jsonb_agg(p ORDER BY id) FROM app.profiles p) AS profiles,
    (SELECT jsonb_agg(a ORDER BY user_id,program_key) FROM app.user_program_assignments a) AS assignments,
    (SELECT jsonb_agg(m ORDER BY created_at) FROM drizzle.__drizzle_migrations m) AS migrations`);

  const wrong = spesRuntimeProvisioningPlan(process.cwd(), { database: "postgres", runtimeRole: runtime, maintenanceRole: owner });
  await refused(() => apply(wrong.prepareSql)); sqlCheck(await roleAbsent());
  await refused(() => apply(plan.prepareSql + "\nGRANT SELECT ON app.nonexistent_provisioning_canary TO " + runtime), "42P01");
  sqlCheck(await roleAbsent());
  await refused(() => admin.begin(async tx => {
    await tx.unsafe("UPDATE drizzle.__drizzle_migrations SET hash='synthetic-invalid-hash'");
    await tx.unsafe(plan.prepareSql);
  })); sqlCheck(await roleAbsent());
  await refused(() => admin.begin(async tx => {
    await tx.unsafe("ALTER TABLE app.audit_logs DISABLE TRIGGER audit_logs_no_truncate");
    await tx.unsafe(plan.prepareSql);
  })); sqlCheck(await roleAbsent());
  result("wrong target, migration drift, missing guard and partial provisioning fail atomically");

  // PUBLIC experiment is restricted to this fresh synthetic database only.
  await maintenance.unsafe(`GRANT TEMP ON DATABASE ${database} TO PUBLIC`);
  try {
    await maintenance.unsafe(`REVOKE TEMP ON DATABASE ${database} FROM ${f.runtime}`);
    sqlCheck((await maintenance`SELECT has_database_privilege(${f.runtime},current_database(),'TEMP') AS temp`)[0].temp);
    await refused(() => apply(plan.prepareSql)); sqlCheck(await roleAbsent());
  } finally { await maintenance.unsafe(`REVOKE TEMP ON DATABASE ${database} FROM PUBLIC`); }
  result("direct role REVOKE cannot cancel PUBLIC TEMP; provisioning refuses without changing PUBLIC");

  await apply(plan.prepareSql);
  const [dormant] = await admin`SELECT NOT rolcanlogin AS disabled,rolpassword IS NULL AS no_password FROM pg_authid WHERE rolname=${runtime}`;
  sqlCheck(dormant.disabled && dormant.no_password);
  await refused(() => apply(plan.prepareSql));
  await refused(() => apply(plan.activationSql));
  await refused(() => maintenance.begin(tx => tx.unsafe(`ALTER ROLE ${runtime} CREATEDB`)));
  sqlCheck((await maintenance`SELECT NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('app','drizzle') AND c.relowner<>(SELECT oid FROM pg_roles WHERE rolname=${owner})) AS owned`)[0].owned);
  result("exact SPES provisioning creates dormant credentialless runtime; ownership stays with maintenance");

  const password = randomBytes(32).toString("hex");
  // Synthetic secret exists in memory only; no process args, environment, logs or file.
  await admin.unsafe(`ALTER ROLE ${runtime} PASSWORD '${password}'`);
  await apply(plan.activationSql);
  function connect(secret = password) {
    const client = postgres({ host: "/tmp/e-peso-lp-socket.H50yECIx/s", port: 5432, database, username: runtime, password: secret, ssl: false,
      prepare: false, max: 1, connect_timeout: 3, debug: false, onnotice() {} }); clients.push(client); return client;
  }
  const a = connect(), b = connect(), approval = { database, role: runtime };
  await verifyIsolatedRuntime(a, approval, ["spes"]); sqlCheck(true);
  await refused(async () => { await connect(randomUUID())`SELECT 1`; }, "28P01");
  let elevated = false;
  try { await verifyIsolatedRuntime(maintenance, approval, ["spes"]); } catch (error) { elevated = error instanceof IntegrationReadinessError && error.category === "target"; }
  check(elevated); // Client-target rejection, not an executed SQL assertion.
  await admin.unsafe(`GRANT ${owner} TO ${runtime}`);
  try {
    let rejected = false;
    try { await verifyIsolatedRuntime(a, approval, ["spes"]); } catch (error) { rejected = error instanceof IntegrationReadinessError && error.category === "privileges"; }
    sqlCheck(rejected);
  } finally { await admin.unsafe(`REVOKE ${owner} FROM ${runtime}`); }
  await verifyIsolatedRuntime(a, approval, ["spes"]); sqlCheck(true);
  result("actual SCRAM rejection, strict catalog acceptance, maintenance rejection and membership drift denial");

  for (const statement of ["CREATE SCHEMA forbidden", "CREATE TEMP TABLE forbidden(id int)", "CREATE TABLE app.forbidden(id int)",
    "ALTER TABLE app.spes_applications ADD COLUMN forbidden text", "DELETE FROM app.spes_applications", "TRUNCATE app.spes_applications",
    "SELECT * FROM auth.users", "SELECT * FROM app.audit_logs", "SELECT * FROM drizzle.__drizzle_migrations",
    "UPDATE app.profiles SET account_status='DISABLED'", "UPDATE app.roles SET description='forged'", "CREATE ROLE forbidden", `SET ROLE ${owner}`,
    "UPDATE app.audit_logs SET action='UPDATE'", "DELETE FROM app.audit_logs", "TRUNCATE app.audit_logs"])
    await refused(() => a.begin(tx => tx.unsafe(statement)));
  const dbA = drizzle(a, { schema: foundation, logger: false }), dbB = drizzle(b, { schema: foundation, logger: false });
  const service = (id: string, db = dbA) => createSpesPersistenceService({ db, getVerifiedUser: async () => ({ id }) });
  const input = () => ({ submissionId: randomUUID(), values: { ...spesFormDefaults(), studentName: "Fictional provisioning student", allowance: "0.01" } });
  for (const key of ["SUPER_ADMIN", "ADMIN", "STAFF", "ENCODER"]) {
    const reply = await isolatedSpesBinding(a, approval, async () => ({ id: ids[key] })).createApplication(input()); sqlCheck(reply.ok);
  }
  const beforeDenied = await counts();
  for (const key of ["VIEWER", "DISABLED", "UNASSIGNED", "TUPAD_ONLY"]) {
    const reply = await service(ids[key]).createApplication(input()); sqlCheck(!reply.ok && reply.error === "denied");
  }
  sqlCheck(JSON.stringify(beforeDenied) === JSON.stringify(await counts()));
  const noIdentity = await isolatedSpesBinding(a, approval, async () => ({ id: "invalid" })).list({}); check(!noIdentity.ok && noIdentity.error === "denied");
  result("restricted create/read/update surface; DDL/deletion/escalation denied; ACTIVE and role/program boundaries enforced");

  const body = input(), created = await service(ids.STAFF).createApplication(body); sqlCheck(created.ok);
  const read = await service(ids.VIEWER).get(created.data.id); sqlCheck(read.ok && read.data.allowance === "0.01");
  const audit = (await maintenance`SELECT count(*)::int AS n FROM app.audit_logs WHERE entity_id=${created.data.id} AND actor_user_id=${ids.STAFF}`)[0]; sqlCheck(audit.n === 1);
  const beforeDuplicate = await counts();
  const duplicate = await service(ids.STAFF).createApplication(body); sqlCheck(!duplicate.ok && duplicate.error === "duplicate");
  sqlCheck(JSON.stringify(beforeDuplicate) === JSON.stringify(await counts()));
  const replies = await Promise.all([service(ids.STAFF).updateApplication({ id: created.data.id, expectedVersion: 1, values: body.values }),
    service(ids.STAFF, dbB).updateApplication({ id: created.data.id, expectedVersion: 1, values: body.values })]);
  sqlCheck(replies.filter(r => r.ok).length === 1 && replies.some(r => !r.ok && r.error === "conflict"));
  const stale = await service(ids.STAFF).updateApplication({ id: created.data.id, expectedVersion: 1, values: body.values }); sqlCheck(!stale.ok && stale.error === "conflict");
  result("exact decimals, read-after-write, duplicate submissions, concurrent edits and actor-bound audits");

  const beforeRollback = await counts();
  await maintenance.unsafe("ALTER TABLE app.audit_logs ADD CONSTRAINT provisioning_audit_canary CHECK(action<>'CREATE') NOT VALID");
  try {
    const reply = await service(ids.STAFF).createApplication(input()); sqlCheck(!reply.ok);
    sqlCheck(JSON.stringify(beforeRollback) === JSON.stringify(await counts()));
    sqlCheck(Object.keys(reply).sort().join(",") === "error,ok");
  } finally { await maintenance.unsafe("ALTER TABLE app.audit_logs DROP CONSTRAINT provisioning_audit_canary"); }
  result("audit failure rolls back record and emits only a sanitized category");

  const beforeDisable = await counts();
  const beforeDisableData = JSON.stringify(await maintenance`SELECT
    (SELECT jsonb_agg(s ORDER BY id) FROM app.spes_applications s) AS records,
    (SELECT jsonb_agg(a ORDER BY id) FROM app.audit_logs a) AS audits`);
  await refused(() => apply(plan.revokeSql));
  await apply(plan.disableSql);
  const [loginDisabled] = await admin`SELECT NOT rolcanlogin AS disabled,rolpassword IS NULL AS no_password FROM pg_authid WHERE rolname=${runtime}`;
  sqlCheck(loginDisabled.disabled && loginDisabled.no_password);
  // Password invalidation is checked by SCRAM before PostgreSQL's login-role
  // check, so a fresh connection receives 28P01, not necessarily 28000.
  await refused(async () => { await connect()`SELECT 1`; }, "28P01");
  // Existing sessions survive NOLOGIN. Demonstrate this limitation honestly.
  sqlCheck((await a`SELECT 1 AS n`)[0].n === 1);
  const oldSession = await service(ids.STAFF).get(created.data.id); sqlCheck(oldSession.ok);
  // A cleanup failure must not roll back the previously committed disablement.
  await refused(() => apply(plan.revokeSql + `\nREVOKE SELECT ON app.nonexistent_provisioning_canary FROM ${runtime}`), "42P01");
  sqlCheck((await admin`SELECT NOT rolcanlogin AND rolpassword IS NULL AS disabled FROM pg_authid WHERE rolname=${runtime}`)[0].disabled);
  await apply(plan.revokeSql); await apply(plan.revokeSql); // Narrow cleanup is repeatable.
  const stopped = await isolatedSpesBinding(a, approval, async () => ({ id: ids.STAFF })).createApplication(input());
  sqlCheck(!stopped.ok && stopped.error === "unavailable");
  await refused(() => a`SELECT student_name FROM app.spes_applications`);
  sqlCheck(JSON.stringify(beforeDisable) === JSON.stringify(await counts()));
  sqlCheck(beforeDisableData === JSON.stringify(await maintenance`SELECT
    (SELECT jsonb_agg(s ORDER BY id) FROM app.spes_applications s) AS records,
    (SELECT jsonb_agg(a ORDER BY id) FROM app.audit_logs a) AS audits`));
  const [disabled] = await admin`SELECT NOT rolcanlogin AS disabled,rolpassword IS NULL AS no_password FROM pg_authid WHERE rolname=${runtime}`;
  sqlCheck(disabled.disabled && disabled.no_password);
  const foundationAfter = JSON.stringify(await maintenance`SELECT (SELECT jsonb_agg(r ORDER BY key) FROM app.roles r) AS roles,
    (SELECT jsonb_agg(p ORDER BY key) FROM app.permissions p) AS permissions,
    (SELECT jsonb_agg(g ORDER BY role_id,permission_id) FROM app.role_permissions g) AS grants,
    (SELECT jsonb_agg(p ORDER BY id) FROM app.profiles p) AS profiles,
    (SELECT jsonb_agg(a ORDER BY user_id,program_key) FROM app.user_program_assignments a) AS assignments,
    (SELECT jsonb_agg(m ORDER BY created_at) FROM drizzle.__drizzle_migrations m) AS migrations`);
  sqlCheck(foundationBefore === foundationAfter);
  sqlCheck((await admin`SELECT count(*)::int AS n FROM pg_roles WHERE rolname IN (${f.runtime},${owner})`)[0].n === 2);
  result("disable blocks new logins; narrow revocation denies existing sessions without deleting records or unrelated identities");
  process.stdout.write(JSON.stringify({ scenariosPassed: scenarios, assertionsPassed: assertions, sqlAssertionsPassed: sqlAssertions,
    nonSqlAssertionsPassed: assertions - sqlAssertions, failed: 0, authentication: "mocked identities; real local SCRAM and SQL", hostedAccess: false }) + "\n");
}
void main().catch(error => {
  const code = (error as { code?: unknown }).code;
  process.stderr.write(JSON.stringify({ result: "failed", stage, assertionsPassed: assertions - 1, scenariosPassed: scenarios,
    code: typeof code === "string" && /^[A-Z0-9]{5}$/.test(code) ? code : "ISOLATED_PROVISIONING_STOPPED", hostedAccess: false }) + "\n");
  process.exitCode = 1;
}).finally(async () => {
  await Promise.allSettled(clients.map(client => client.end({ timeout: 3 })));
  await closeSpesFixture();
});
