/** Explicit opt-in SQL + actual action-source tests. No live URL or .env loader.
 * Identity/request boundaries are mocked; SQL, RBAC, transactions and audits are real.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { getTableConfig } from "drizzle-orm/pg-core";
import * as foundation from "../../src/db/schema";
import { seedFoundation } from "../../src/db/seed";
import { SYSTEM_ROLES } from "../../src/db/catalog";
import { AccessError } from "../../src/lib/auth/policy";
import { jobSeekerFormDefaults } from "../../src/features/job-seekers/form-validation";
import { jobSeekers } from "../../src/features/job-seekers/persistence/schema";
import { JOB_SEEKERS_RUNTIME_COLUMNS } from "../../src/features/job-seekers/persistence/privileges";
import { createJobSeekerPersistenceService } from "../../src/features/job-seekers/persistence/service";
import type { JobSeekerPersistenceResult } from "../../src/features/job-seekers/persistence/errors";
import { createJobSeekerFixture, closeJobSeekerFixture } from "./fixture";
import { jobSeekerActionHarness } from "./action-harness";
import { runJobSeekerNextActionBrowser } from "./next-browser";

let assertions = 0;
const results: { scenario: string; result: "passed" | "failed"; assertions: number; code?: string }[] = [];
function check(value: unknown): asserts value { assertions++; if (!value) throw new Error("ASSERTION_FAILED"); }
function safeCode(error: unknown): string {
  let current = error;
  for (let depth = 0; depth < 8 && current && typeof current === "object"; depth++) {
    const value = current as { code?: string; cause?: unknown; message?: string };
    if (/^[A-Z0-9]{5}$/.test(value.code ?? "")) return value.code!;
    if (value.message === "ASSERTION_FAILED") return "ASSERTION_FAILED";
    current = value.cause;
  }
  return "FIXTURE_ERROR";
}
function success<T>(result: JobSeekerPersistenceResult<T>): T { check(result.ok); return result.data; }
function failure(result: JobSeekerPersistenceResult<unknown>, category: string) { check(!result.ok); check(result.error === category); }
const input = (overrides: Record<string, string> = {}) => ({ submissionId: randomUUID(), values: { ...jobSeekerFormDefaults(), fullName: "Fictional Job Seeker", ...overrides } });
async function scenario(name: string, run: () => Promise<void>) {
  const before = assertions;
  try { await run(); results.push({ scenario: name, result: "passed", assertions: assertions - before }); }
  catch (error) { results.push({ scenario: name, result: "failed", assertions: assertions - before, code: safeCode(error) }); }
  process.stdout.write(JSON.stringify(results.at(-1)) + "\n");
}
async function denied(client: ReturnType<typeof postgres>, statement: string, expected = "42501", params: postgres.ParameterOrJSON<never>[] = []) {
  let failure: unknown;
  try { await client.begin(async tx => { await tx.unsafe(statement, params); throw new Error("UNEXPECTED_ALLOWED"); }); }
  catch (error) { failure = error; }
  check(safeCode(failure) === expected);
}

async function main() {
  const fixture = await createJobSeekerFixture(check);
  const { bootstrap, maintenance, runtimeA, runtimeB, database, owner, runtime } = fixture;
  const ownerDb = drizzle(maintenance, { schema: foundation, logger: false });
  await maintenance.unsafe("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY)");
  await migrate(ownerDb, { migrationsFolder: "drizzle", migrationsSchema: "drizzle", migrationsTable: "__drizzle_migrations" });
  await maintenance.begin(tx => tx.unsafe(readFileSync("src/features/job-seekers/persistence/migrations/0000_job_seekers_proposal.sql", "utf8")));
  const seeded = await seedFoundation(ownerDb); check(seeded.rolesCreated === 5 && seeded.grantsCreated === 219);
  const roles = await maintenance`SELECT id,key FROM app.roles`, roleIds = Object.fromEntries(roles.map(role => [role.key, role.id]));
  const ids = Object.fromEntries([...SYSTEM_ROLES.map(role => role.key), "DISABLED", "UNASSIGNED", "TUPAD_ONLY", "SPES_ONLY"].map(key => [key, randomUUID()]));
  for (const [key, id] of Object.entries(ids)) {
    await maintenance`INSERT INTO auth.users(id) VALUES (${id})`;
    await ownerDb.insert(foundation.profiles).values({ id, fullName: "Fictional JobSeeker operator", username: `synthetic_${key.toLowerCase()}`,
      roleId: roleIds[["DISABLED", "UNASSIGNED", "TUPAD_ONLY", "SPES_ONLY"].includes(key) ? "STAFF" : key], accountStatus: key === "DISABLED" ? "DISABLED" : "ACTIVE" });
    if (key !== "UNASSIGNED") await ownerDb.insert(foundation.userProgramAssignments).values({ userId: id, programKey: key === "TUPAD_ONLY" ? "TUPAD" : key === "SPES_ONLY" ? "SPES" : "JOB_SEEKERS" });
  }
  const foundationSelect: Record<string, readonly string[]> = {
    profiles: ["id", "full_name", "username", "position_id", "role_id", "account_status", "last_login_at", "created_at", "updated_at"],
    roles: ["id", "key", "name", "description", "is_system", "created_at", "updated_at"], permissions: ["id", "key"],
    role_permissions: ["role_id", "permission_id"], user_program_assignments: ["user_id", "program_key"],
  };
  await maintenance.unsafe(`GRANT USAGE ON SCHEMA app TO ${runtime}; GRANT USAGE ON TYPE app.job_seekers_status TO ${runtime}`);
  for (const [table, columns] of Object.entries(foundationSelect)) await maintenance.unsafe(`GRANT SELECT (${columns.join(",")}) ON app.${table} TO ${runtime}`);
  await maintenance.unsafe(`GRANT UPDATE (last_login_at) ON app.profiles TO ${runtime}`);
  await maintenance.unsafe(`GRANT INSERT (${getTableConfig(foundation.auditLogs).columns.map(c => c.name).join(",")}) ON app.audit_logs TO ${runtime}`);
  for (const [right, columns] of Object.entries(JOB_SEEKERS_RUNTIME_COLUMNS)) await maintenance.unsafe(`GRANT ${right.toUpperCase()} (${columns.join(",")}) ON app.job_seekers TO ${runtime}`);
  const dbA = drizzle(runtimeA, { schema: foundation, logger: false }), dbB = drizzle(runtimeB, { schema: foundation, logger: false });
  const service = (id: string, db = dbA) => createJobSeekerPersistenceService({ db, getVerifiedUser: async () => ({ id }) });
  const actions = (id: string, headers?: Headers) => jobSeekerActionHarness({ user: async () => ({ id }), database: async () => dbA, headers });
  const admin = service(ids.SUPER_ADMIN), staff = service(ids.STAFF), viewer = service(ids.VIEWER);
  async function counts() { return (await maintenance`SELECT (SELECT count(*)::int FROM app.job_seekers) AS records,(SELECT count(*)::int FROM app.audit_logs) AS audits`)[0]; }
  async function unchanged(before: Awaited<ReturnType<typeof counts>>) { const after = await counts(); check(before.records === after.records && before.audits === after.audits); }
  let created: { id: string; version: number };

  await scenario("candidate columns, enum, migration history and maintenance ownership", async () => {
    const columns = await maintenance`SELECT column_name FROM information_schema.columns WHERE table_schema='app' AND table_name='job_seekers' ORDER BY ordinal_position`;
    check(JSON.stringify(columns.map(c => c.column_name)) === JSON.stringify(getTableConfig(jobSeekers).columns.map(c => c.name)));
    const installed = await maintenance`SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at`, expected = readMigrationFiles({ migrationsFolder: "drizzle" });
    check(installed.length === 2 && installed.every((row, i) => row.hash === expected[i].hash && Number(row.created_at) === expected[i].folderMillis));
    const tables = await maintenance`SELECT tableowner FROM pg_tables WHERE schemaname IN ('app','drizzle')`; check(tables.every(table => table.tableowner === owner));
    const [status] = await maintenance`SELECT array_agg(enumlabel ORDER BY enumsortorder) AS labels FROM pg_enum WHERE enumtypid='app.job_seekers_status'::regtype`;
    check(JSON.stringify(status.labels) === JSON.stringify(["Registered", "Referred", "Placed", "Inactive"]));
  });
  await scenario("exact column capabilities, no elevated attributes/memberships or DDL/TEMP", async () => {
    for (const column of getTableConfig(jobSeekers).columns) for (const [right, allow] of Object.entries(JOB_SEEKERS_RUNTIME_COLUMNS)) {
      const [row] = await maintenance`SELECT has_column_privilege(${runtime},'app.job_seekers',${column.name},${right.toUpperCase()}) AS allowed`;
      check(row.allowed === (allow as readonly string[]).includes(column.name));
    }
    const [role] = await bootstrap`SELECT NOT(rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit) AS safe FROM pg_roles WHERE rolname=${runtime}`; check(role.safe);
    const [members] = await bootstrap`SELECT count(*)::int AS n FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=${runtime})`; check(members.n === 0);
    const [rights] = await maintenance`SELECT has_database_privilege(${runtime},current_database(),'CREATE') AS ddl,has_database_privilege(${runtime},current_database(),'TEMP') AS temp,has_schema_privilege(${runtime},'app','CREATE') AS schema`;
    check(!rights.ddl && !rights.temp && !rights.schema);
    for (const statement of ["CREATE TABLE app.forbidden(id int)", "CREATE TEMP TABLE forbidden(id int)", "DELETE FROM app.job_seekers", "TRUNCATE app.job_seekers", "SELECT * FROM app.audit_logs", "SELECT * FROM auth.users", "SELECT * FROM drizzle.__drizzle_migrations", "SELECT submission_id FROM app.job_seekers", "UPDATE app.profiles SET account_status='DISABLED'"]) await denied(runtimeA, statement);
  });
  await scenario("API roles cannot access private JobSeeker table", async () => {
    for (const api of ["anon", "authenticated", "service_role", "authenticator"]) {
      const [row] = await maintenance`SELECT has_schema_privilege(${api},'app','USAGE') AS usage,has_table_privilege(${api},'app.job_seekers','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS rights`;
      check(!row.usage && !row.rights);
    }
  });
  await scenario("actual Create action inserts synthetic values and actor-bound atomic audit", async () => {
    created = success(await actions(ids.STAFF).createJobSeeker(input({ skillField: "Fictional Skill/Field", dateRegistered: "2026-01-15", contact: "000-CREATE-DEMO" })));
    check(created.version === 1 && Object.keys(created).sort().join(",") === "id,version");
    const row = success(await viewer.get(created.id)); check(row.fullName === "Fictional Job Seeker" && row.contact === "000-CREATE-DEMO" && row.status === "Registered");
    const [audit] = await maintenance`SELECT actor_user_id,metadata,old_values,new_values FROM app.audit_logs WHERE entity_id=${created.id}`;
    check(audit.actor_user_id === ids.STAFF && audit.metadata.source === "job_seekers_persistence" && audit.metadata.version === 1 && audit.old_values === null && audit.new_values === null);
    const [record] = await maintenance`SELECT created_by,updated_by FROM app.job_seekers WHERE id=${created.id}`; check(record.created_by === ids.STAFF && record.updated_by === ids.STAFF);
  });
  await scenario("all permitted role operations and optional values remain module-specific", async () => {
    for (const key of ["SUPER_ADMIN", "ADMIN", "STAFF", "ENCODER"]) {
      const fresh = success(await actions(ids[key]).createJobSeeker(input()));
      const row = success(await service(ids[key]).get(fresh.id)); check(row.skillField === null && row.dateRegistered === null && row.contact === null);
    }
    const before = await counts(); failure(await actions(ids.VIEWER).createJobSeeker(input()), "denied"); await unchanged(before);
  });
  await scenario("server and DB accept exactly four statuses without contact inference", async () => {
    for (const status of ["Registered", "Referred", "Placed", "Inactive"]) {
      const fresh = success(await staff.createApplication(input({ status })));
      const row = success(await staff.get(fresh.id)); check(row.status === status && row.contact === null);
    }
    const before = await counts(); failure(await actions(ids.STAFF).createJobSeeker(input({ status: "Applied" })), "validation");
    await denied(runtimeA, "UPDATE app.job_seekers SET status=$1 WHERE id=$2", "22P02", ["Paid", created.id]); await unchanged(before);
  });
  await scenario("forged actor, provenance, grants and technical properties are rejected", async () => {
    const before = await counts();
    for (const forged of [{ actorId: ids.SUPER_ADMIN }, { createdBy: ids.SUPER_ADMIN }, { permissions: ["job_seekers.create"] }, { sourceFile: "FORGED" }, { version: 90 }]) {
      failure(await actions(ids.STAFF).createJobSeeker({ ...input(), ...forged }), "validation");
      failure(await actions(ids.STAFF).createJobSeeker({ ...input(), values: { ...input().values, ...forged } }), "validation");
    }
    failure(await actions(ids.STAFF).createJobSeeker(input({ fullName: "", contact: "x".repeat(81) })), "validation"); await unchanged(before);
  });
  await scenario("duplicate submission UUID is atomic and repeated job seeker names are legitimate", async () => {
    const body = input(); success(await staff.createApplication(body)); const before = await counts();
    failure(await staff.createApplication(body), "duplicate"); await unchanged(before);
    success(await staff.createApplication(input())); const after = await counts(); check(after.records === before.records + 1 && after.audits === before.audits + 1);
  });
  await scenario("actual Edit action increments version and immutable creation identity survives", async () => {
    const result = success(await actions(ids.ENCODER).editJobSeeker({ id: created.id, expectedVersion: 1, values: input({ fullName: "Edited fictional job seeker", contact: "+63-EDIT-DEMO" }).values })); check(result.version === 2);
    const row = success(await staff.get(created.id)); check(row.contact === "+63-EDIT-DEMO" && row.fullName === "Edited fictional job seeker");
    const [record] = await maintenance`SELECT created_by,updated_by FROM app.job_seekers WHERE id=${created.id}`; check(record.created_by === ids.STAFF && record.updated_by === ids.ENCODER);
  });
  await scenario("record UUID remains stable across name/contact corrections without person matching or referral linkage", async () => {
    const first = success(await staff.createApplication(input({ fullName: "Fictional repeated identity", contact: "000-DEMO" })));
    const second = success(await staff.createApplication(input({ fullName: "Fictional repeated identity", contact: "000-DEMO" })));
    check(first.id !== second.id && first.id !== ids.STAFF);
    const edited = success(await staff.updateApplication({ id: first.id, expectedVersion: 1, values: input({ fullName: "Fictional corrected identity", contact: "001-DEMO", dateRegistered: "2024-02-29" }).values }));
    check(edited.id === first.id && edited.version === 2);
    check(success(await staff.get(second.id)).fullName === "Fictional repeated identity");
    check(success(await staff.get(first.id)).status === "Registered");
    await denied(maintenance, "UPDATE app.job_seekers SET id=gen_random_uuid() WHERE id=$1", "42501", [first.id]);
    const before = await counts();
    for (const extra of [{ referralId: second.id }, { authUserId: ids.STAFF }, { placed: true }]) failure(await actions(ids.STAFF).createJobSeeker({ ...input(), values: { ...input().values, ...extra } }), "validation");
    await unchanged(before);
  });
  await scenario("stale version, missing version and invalid IDs cannot alter records", async () => {
    const before = await counts();
    failure(await actions(ids.STAFF).editJobSeeker({ id: created.id, expectedVersion: 1, values: input().values }), "conflict");
    failure(await actions(ids.STAFF).editJobSeeker({ id: created.id, values: input().values }), "validation");
    failure(await staff.get("../invalid"), "validation"); failure(await staff.get(randomUUID()), "not_found");
    failure(await staff.updateApplication({ id: randomUUID(), expectedVersion: 1, values: input().values }), "not_found"); await unchanged(before);
  });
  await scenario("denied identities cannot write, read or disclose JobSeeker data", async () => {
    const before = await counts();
    for (const id of [ids.DISABLED, ids.UNASSIGNED, ids.TUPAD_ONLY, ids.SPES_ONLY, randomUUID()]) {
      for (const result of [await actions(id).createJobSeeker(input()), await actions(id).editJobSeeker({ id: created.id, expectedVersion: 2, values: input().values }), await service(id).get(created.id), await service(id).list({})]) {
        failure(result, "denied"); check(JSON.stringify(result) === '{"ok":false,"error":"denied"}');
      }
    }
    failure(await actions(ids.VIEWER).editJobSeeker({ id: created.id, expectedVersion: 2, values: input().values }), "denied"); await unchanged(before);
  });
  await scenario("anonymous and unexpected provider failures are sanitized before database work", async () => {
    const before = await counts();
    for (const error of [new AccessError("unauthenticated"), new Error("SYNTHETIC_PRIVATE_CANARY")]) {
      const boundary = jobSeekerActionHarness({ user: async () => { throw error; }, database: async () => { throw new Error("DB_MUST_NOT_RUN"); } });
      failure(await boundary.createJobSeeker(input()), error instanceof AccessError ? "denied" : "unavailable");
    }
    await unchanged(before);
  });
  await scenario("Origin checks reject crafted action requests before any writes", async () => {
    const before = await counts();
    for (const headers of [new Headers(), new Headers({ host: "127.0.0.1:4325", origin: "https://evil.invalid" }), new Headers({ host: "127.0.0.1:4325", origin: "http://127.0.0.1:4325", "sec-fetch-site": "cross-site" })]) failure(await actions(ids.SUPER_ADMIN, headers).createJobSeeker(input()), "denied");
    await unchanged(before);
  });
  await scenario("actual grants including view are rechecked even for SUPER_ADMIN", async () => {
    for (const key of ["job_seekers.view", "job_seekers.create", "job_seekers.update"]) {
      const [permission] = await maintenance`SELECT id FROM app.permissions WHERE key=${key}`;
      await maintenance`DELETE FROM app.role_permissions WHERE role_id=${roleIds.SUPER_ADMIN} AND permission_id=${permission.id}`;
      try {
        if (key !== "job_seekers.update") failure(await actions(ids.SUPER_ADMIN).createJobSeeker(input()), "denied");
        if (key !== "job_seekers.create") failure(await actions(ids.SUPER_ADMIN).editJobSeeker({ id: created.id, expectedVersion: 2, values: input().values }), "denied");
      } finally { await maintenance`INSERT INTO app.role_permissions(role_id,permission_id) VALUES (${roleIds.SUPER_ADMIN},${permission.id})`; }
    }
  });
  await scenario("program assignment revocation is rechecked on each operation", async () => {
    await maintenance`DELETE FROM app.user_program_assignments WHERE user_id=${ids.STAFF} AND program_key='JOB_SEEKERS'`;
    try { failure(await actions(ids.STAFF).createJobSeeker(input()), "denied"); failure(await staff.get(created.id), "denied"); }
    finally { await maintenance`INSERT INTO app.user_program_assignments(user_id,program_key) VALUES (${ids.STAFF},'JOB_SEEKERS')`; }
  });
  await scenario("audit permission failure rolls back both insertion and edit", async () => {
    const before = await counts(), record = success(await admin.get(created.id));
    await maintenance.unsafe(`REVOKE INSERT (id) ON app.audit_logs FROM ${runtime}`);
    try {
      failure(await actions(ids.STAFF).createJobSeeker(input()), "unavailable");
      failure(await actions(ids.STAFF).editJobSeeker({ id: created.id, expectedVersion: record.version, values: input({ fullName: "MUST ROLLBACK" }).values }), "unavailable");
      await unchanged(before); check(success(await admin.get(created.id)).fullName === record.fullName);
    } finally { await maintenance.unsafe(`GRANT INSERT (id) ON app.audit_logs TO ${runtime}`); }
  });
  await scenario("unexpected database errors are sanitized with transactional rollback", async () => {
    const before = await counts(), original = success(await admin.get(created.id));
    await maintenance.unsafe("CREATE FUNCTION app.js_canary() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_SECRET_CANARY'; END; $$; REVOKE ALL ON FUNCTION app.js_canary() FROM PUBLIC; CREATE TRIGGER js_canary BEFORE INSERT ON app.audit_logs FOR EACH ROW EXECUTE FUNCTION app.js_canary()");
    try {
      const result = await actions(ids.STAFF).editJobSeeker({ id: created.id, expectedVersion: original.version, values: input({ fullName: "MUST ROLLBACK" }).values });
      failure(result, "unavailable"); check(JSON.stringify(result) === '{"ok":false,"error":"unavailable"}'); await unchanged(before);
      check(success(await admin.get(created.id)).version === original.version);
    } finally { await maintenance.unsafe("DROP TRIGGER js_canary ON app.audit_logs; DROP FUNCTION app.js_canary()"); }
  });
  await scenario("contact text preserves leading zeroes and punctuation", async () => {
    for (const contact of ["0000-DEMO", "+63-DEMO ext 00", "synthetic@example.invalid", "x".repeat(80)]) {
      const fresh = success(await staff.createApplication(input({ contact })));
      check(success(await viewer.get(fresh.id)).contact === contact);
    }
  });
  await scenario("date-only SQL round trips, optional dates and calendar validation", async () => {
    for (const dateRegistered of ["", "0001-01-01", "2024-02-29", "2099-12-31", "9999-12-31"]) {
      const fresh = success(await staff.createApplication(input({ dateRegistered, contact: "000-DATE-DEMO" })));
      const row = success(await viewer.get(fresh.id)); check(row.dateRegistered === (dateRegistered || null) && row.status === "Registered");
    }
    const before = await counts();
    for (const dateRegistered of ["2026-02-29", "2024-13-01", "2026-01-01T00:00:00Z", "0000-01-01"]) failure(await staff.createApplication(input({ dateRegistered })), "validation");
    await unchanged(before);
    for (const dateRegistered of ["infinity", "-infinity", "10000-01-01"]) await denied(runtimeA, "UPDATE app.job_seekers SET date_registered=$1 WHERE id=$2", "23514", [dateRegistered, created.id]);
    await denied(runtimeA, "UPDATE app.job_seekers SET date_registered=$1 WHERE id=$2", "22008", ["2026-02-29", created.id]);
    const [column] = await maintenance`SELECT data_type FROM information_schema.columns WHERE table_schema='app' AND table_name='job_seekers' AND column_name='date_registered'`;
    check(column.data_type === "date");
  });
  await scenario("database constraints reject oversized contact and invalid text", async () => {
    await denied(runtimeA, "UPDATE app.job_seekers SET contact=$1 WHERE id=$2", "22001", ["x".repeat(81), created.id]);
    await denied(runtimeA, "UPDATE app.job_seekers SET full_name='' WHERE id=$1", "23514", [created.id]);
    await denied(runtimeA, "UPDATE app.job_seekers SET full_name=NULL WHERE id=$1", "23502", [created.id]);
    await denied(runtimeA, "UPDATE app.job_seekers SET skill_field=$1 WHERE id=$2", "22001", ["x".repeat(241), created.id]);
    const [constraints] = await maintenance`SELECT count(*)::int AS n FROM pg_constraint WHERE conrelid='app.job_seekers'::regclass AND contype='f' AND convalidated`; check(constraints.n === 2);
    await denied(runtimeA, "UPDATE app.job_seekers SET updated_by=$1 WHERE id=$2", "23503", [randomUUID(), created.id]);
  });
  await scenario("immutable identity, timestamps and version columns are protected", async () => {
    for (const statement of ["UPDATE app.job_seekers SET submission_id=gen_random_uuid()", "UPDATE app.job_seekers SET version=999", "UPDATE app.job_seekers SET created_at=now()", "ALTER TABLE app.job_seekers DISABLE TRIGGER job_seekers_guard_update"]) await denied(runtimeA, statement);
    await denied(maintenance, "UPDATE app.job_seekers SET submission_id=gen_random_uuid() WHERE id=$1", "42501", [created.id]);
  });
  await scenario("audit records remain append-only even to ordinary owner DML", async () => {
    for (const statement of ["UPDATE app.audit_logs SET metadata='{}'", "DELETE FROM app.audit_logs", "TRUNCATE app.audit_logs"]) await denied(maintenance, statement);
  });
  await scenario("genuine concurrent updates yield one winner and one conflict", async () => {
    const fresh = success(await staff.createApplication(input())), before = await counts();
    let release!: () => void, locked!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; }), ready = new Promise<void>(resolve => { locked = resolve; });
    const lock = maintenance.begin(async tx => { await tx`SELECT id FROM app.job_seekers WHERE id=${fresh.id} FOR UPDATE`; locked(); await held; });
    await ready;
    const first = staff.updateApplication({ id: fresh.id, expectedVersion: 1, values: input({ fullName: "Fictional concurrent A" }).values });
    const second = service(ids.STAFF, dbB).updateApplication({ id: fresh.id, expectedVersion: 1, values: input({ fullName: "Fictional concurrent B" }).values });
    try {
      let waiting = 0;
      for (let attempt = 0; attempt < 80; attempt++) {
        const [row] = await bootstrap`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=${database} AND application_name IN ('e-peso-job-seekers-runtime-a','e-peso-job-seekers-runtime-b') AND wait_event_type='Lock'`;
        waiting = row.n; if (waiting === 2) break; await new Promise(resolve => setTimeout(resolve, 25));
      }
      check(waiting === 2);
    } finally { release(); await lock; }
    const outcomes = await Promise.all([first, second]); check(outcomes.filter(result => result.ok).length === 1);
    check(outcomes.some(result => !result.ok && result.error === "conflict")); check(success(await staff.get(fresh.id)).version === 2);
    const after = await counts(); check(after.records === before.records && after.audits === before.audits + 1);
  });
  await scenario("concurrent duplicate submissions produce one record and one audit", async () => {
    const body = input(), before = await counts();
    const outcomes = await Promise.all([staff.createApplication(body), service(ids.STAFF, dbB).createApplication(body)]);
    check(outcomes.filter(result => result.ok).length === 1); check(outcomes.some(result => !result.ok && ["duplicate", "conflict"].includes(result.error)));
    const after = await counts(); check(after.records === before.records + 1 && after.audits === before.audits + 1);
  });
  await scenario("bounded pagination, five-field search and text contact sorting", async () => {
    for (let i = 0; i < 15; i++) success(await staff.createApplication(input({ fullName: `JS-PAGING-${String(i).padStart(2, "0")}`, contact: i % 2 ? "9.99" : "100.00", status: i % 2 ? "Referred" : "Registered" })));
    const first = success(await viewer.list({ search: "JS-PAGING-", sort: "fullName", direction: "asc" }));
    const second = success(await viewer.list({ search: "JS-PAGING-", sort: "fullName", direction: "asc", page: 2 }));
    check(first.total === 15 && first.rows.length === 10 && second.rows.length === 5);
    check(first.rows[0].fullName === "JS-PAGING-00" && second.rows[0].fullName === "JS-PAGING-10");
    check(new Set([...first.rows, ...second.rows].map(row => row.id)).size === 15);
    check(success(await viewer.list({ search: "JS-PAGING-", status: "Referred" })).total === 7);
    check(success(await viewer.list({ search: "JS-PAGING-", sort: "contact", direction: "asc" })).rows[0].contact === "100.00");
    check(success(await viewer.list({ search: "JS-PAGING-", sort: "contact", direction: "desc" })).rows[0].contact === "9.99");
    const literal = success(await staff.createApplication(input({ fullName: "Fictional literal%_", skillField: "Fictional Search Skill/Field", dateRegistered: "2026-03-21", contact: "876.54", status: "Placed" })));
    for (const search of ["literal%_", "Search Skill/Field", "2026-03-21", "876.54"]) check(success(await viewer.list({ search })).rows.some(row => row.id === literal.id));
    check(success(await viewer.list({ search: "Placed" })).rows.some(row => row.id === literal.id));
    check(success(await viewer.list({ search: "' OR 1=1 --" })).total === 0);
    failure(await viewer.list({ pageSize: 1000 }), "validation"); failure(await viewer.list({ sort: "createdBy" }), "validation");
    for (const field of ["submissionId", "createdBy", "updatedBy", "createdAt"]) check(!(field in first.rows[0]));
  });
  await scenario("future columns fail closed without changing explicit projections", async () => {
    await maintenance.unsafe("ALTER TABLE app.job_seekers ADD COLUMN private_canary text");
    for (const right of ["SELECT", "INSERT", "UPDATE"]) { const [row] = await maintenance`SELECT has_column_privilege(${runtime},'app.job_seekers','private_canary',${right}) AS allowed`; check(!row.allowed); }
    await denied(runtimeA, "SELECT private_canary FROM app.job_seekers"); success(await staff.createApplication(input())); success(await viewer.get(created.id));
  });
  const compiled = process.argv.slice(2).join(" ") === "--isolated-job-seekers --next-actions";
  if (compiled) await runJobSeekerNextActionBrowser({ database, runtime, password: fixture.runtimePassword, ids, maintenance, scenario, check,
    counts: async () => { const result = await counts(); return { records: result.records as number, audits: result.audits as number }; } });
  await fixture.guard(runtimeA, database, runtime);
  process.stdout.write(JSON.stringify({ isolation: "verified", transport: "private Unix socket; no TLS claim", authentication: "mocked", actionInvocation: compiled ? "actual compiled Next POST plus source/SQL regressions" : "actual action source; not compiled Next transport",
    scenarios: results.length, passed: results.filter(row => row.result === "passed").length, failed: results.filter(row => row.result === "failed").length, assertions,
    liveSupabaseAccess: false, retainedSyntheticDatabase: database, plaintextCredentialsPersisted: false }) + "\n");
  if (results.some(row => row.result === "failed")) process.exitCode = 1;
}
void main().catch(error => { process.stderr.write(JSON.stringify({ error: "ISOLATED_JOB_SEEKERS_VERIFICATION_STOPPED", code: safeCode(error) }) + "\n"); process.exitCode = 1; })
  .finally(async () => { try { await closeJobSeekerFixture(); } catch { process.stderr.write("ISOLATED_JOB_SEEKERS_CLOSE_FAILED\n"); process.exitCode = 1; } });
