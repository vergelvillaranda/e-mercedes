import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { getTableConfig } from "drizzle-orm/pg-core";
import { CDSP_SCHEDULE_FIELDS, CDSP_SCHEDULE_FORM_SCHEMA, cdspScheduleFormDefaults } from "../../src/features/cdsp/schedule-form-validation";
import { cdspActivities } from "../../src/features/cdsp/persistence/schema";
import { createApplicationSchema, updateApplicationSchema, recordActionSchema, listSchema, applicationValues } from "../../src/features/cdsp/persistence/validation";
import { CDSP_RUNTIME_COLUMNS } from "../../src/features/cdsp/persistence/privileges";
import { CdspPersistenceError, getCdspDiagnosticFields, getCdspPermissionTarget, getCdspSqlState, sanitizeCdspFailure } from "../../src/features/cdsp/persistence/errors";
import { DEFAULT_ROLE_PERMISSIONS } from "../../src/db/catalog";
import { AccessError } from "../../src/lib/auth/policy";

const valid = () => ({ activityDate: "2026-02-11", school: "San Roque National High School", participants: "Grade 10" });

test("CDSP form matches the source table and preserves unspecified participants", () => {
  assert.deepEqual(CDSP_SCHEDULE_FIELDS.map(field => field.name), ["activityDate", "school", "participants"]);
  assert.deepEqual(CDSP_SCHEDULE_FIELDS.filter(field => field.required).map(field => field.name), ["activityDate", "school"]);
  assert.equal(CDSP_SCHEDULE_FORM_SCHEMA.parse(valid()).school, "San Roque National High School");
  assert.deepEqual(applicationValues(CDSP_SCHEDULE_FORM_SCHEMA.parse({ ...valid(), participants: "" })), {
    activityDate: "2026-02-11", school: "San Roque National High School", participants: null,
  });
  assert.equal(cdspScheduleFormDefaults({ id: randomUUID(), recordNumber: 1, version: 1, ...valid(), participants: null }).participants, "");
});

test("schedule date and text validation reject malformed or extra fields", () => {
  for (const activityDate of ["2026-02-29", "2024-02-30", "2026-13-01", "11/02/2026", "2026-02-11T00:00:00Z", "0000-01-01"]) {
    assert.equal(CDSP_SCHEDULE_FORM_SCHEMA.safeParse({ ...valid(), activityDate }).success, false);
  }
  for (const data of [
    { ...valid(), school: " " },
    { ...valid(), school: "x".repeat(241) },
    { ...valid(), participants: "x".repeat(121) },
    { ...valid(), participants: "Grade 10\u0001" },
    { ...valid(), id: randomUUID() },
  ]) assert.equal(CDSP_SCHEDULE_FORM_SCHEMA.safeParse(data).success, false);
});

test("create and edit envelopes only accept user-editable schedule fields", () => {
  const parsed = createApplicationSchema.parse({ submissionId: randomUUID(), values: valid() });
  assert.deepEqual(applicationValues(parsed.values), valid());
  for (const extra of [{ actorId: randomUUID() }, { createdBy: randomUUID() }, { recordNumber: 99 }, { version: 9 }, { permissions: ["cdsp.create"] }]) {
    assert.equal(createApplicationSchema.safeParse({ ...parsed, ...extra }).success, false);
    assert.equal(createApplicationSchema.safeParse({ ...parsed, values: { ...valid(), ...extra } }).success, false);
  }
  assert.ok(updateApplicationSchema.safeParse({ id: randomUUID(), expectedVersion: 1, values: valid() }).success);
  for (const expectedVersion of [0, -1, 1.5, 2147483647, "1"]) {
    assert.equal(updateApplicationSchema.safeParse({ id: randomUUID(), expectedVersion, values: valid() }).success, false);
  }
});

test("archive, restore, and bounded list inputs reject forged fields", () => {
  assert.deepEqual(recordActionSchema.parse({ id: randomUUID(), expectedVersion: 1 }).expectedVersion, 1);
  assert.equal(recordActionSchema.safeParse({ id: randomUUID(), expectedVersion: 1, actorId: randomUUID() }).success, false);
  assert.deepEqual(listSchema.parse({}), { page: 1, pageSize: 50, search: "" });
  for (const input of [{ page: 0 }, { page: 10001 }, { pageSize: 1000 }, { search: "x".repeat(241) }, { sort: "createdBy" }, { status: "Completed" }]) {
    assert.equal(listSchema.safeParse(input).success, false);
  }
});

test("database schema stores schedule data, stable numbering, actors, and recoverable archives", () => {
  const config = getTableConfig(cdspActivities);
  assert.equal(config.schema, "app");
  assert.equal(config.name, "cdsp_activities");
  assert.deepEqual(config.columns.map(column => column.name), [
    "id", "submission_id", "record_number", "activity_date", "school", "participants", "version",
    "created_by", "updated_by", "deleted_at", "deleted_by", "created_at", "updated_at",
  ]);
  assert.ok(config.uniqueConstraints.some(constraint => constraint.name === "cdsp_submission_unique"));
  assert.ok(config.uniqueConstraints.some(constraint => constraint.name === "cdsp_record_number_unique"));
  assert.equal(config.foreignKeys.length, 3);
  assert.equal(config.indexes.length, 2);
  assert.ok(config.checks.some(constraint => constraint.name === "cdsp_deleted_actor_check"));
});

test("runtime rights are column-scoped and provide no direct DELETE", () => {
  assert.deepEqual([...CDSP_RUNTIME_COLUMNS.select].sort(), ["activity_date", "deleted_at", "id", "participants", "record_number", "school", "version"].sort());
  assert.deepEqual([...CDSP_RUNTIME_COLUMNS.insert].sort(), ["activity_date", "created_by", "participants", "record_number", "school", "submission_id", "updated_by"].sort());
  assert.ok(!("delete" in CDSP_RUNTIME_COLUMNS));
  assert.deepEqual(CDSP_RUNTIME_COLUMNS.update, ["activity_date", "school", "participants", "updated_by", "deleted_at", "deleted_by"]);
});

test("export and restore grants follow the program role defaults", () => {
  for (const role of ["SUPER_ADMIN", "ADMIN"] as const) {
    assert.ok(DEFAULT_ROLE_PERMISSIONS[role].includes("cdsp.export"));
    assert.ok(DEFAULT_ROLE_PERMISSIONS[role].includes("cdsp.restore"));
  }
  assert.ok(DEFAULT_ROLE_PERMISSIONS.STAFF.includes("cdsp.restore"));
  assert.ok(!DEFAULT_ROLE_PERMISSIONS.STAFF.includes("cdsp.export"));
  assert.ok(!DEFAULT_ROLE_PERMISSIONS.ENCODER.includes("cdsp.restore"));
});

for (const [code, expected] of [["23505", "duplicate"], ["40001", "conflict"], ["40P01", "conflict"], ["23514", "validation"], ["22P02", "validation"], ["22001", "validation"], ["42501", "unavailable"], ["P0001", "unavailable"]]) {
  test(`CDSP diagnostic sanitization: ${code}`, () => assert.equal(sanitizeCdspFailure({ message: "PRIVATE_CANARY", query: "PRIVATE_QUERY", cause: { code, detail: "PRIVATE_DATA" } }), expected));
}

test("CDSP SQLSTATE diagnostics expose only a standard code", () => {
  assert.equal(getCdspSqlState({ message: "PRIVATE_CANARY", cause: { code: "42501", detail: "PRIVATE_DATA" } }), "42501");
  assert.equal(getCdspSqlState({ code: "PRIVATE_DATA" }), undefined);
});

test("CDSP diagnostic fields allowlist database identifiers and omit raw details", () => {
  assert.deepEqual(getCdspDiagnosticFields({
    table_name: "cdsp_activities", column_name: "created_by", detail: "PRIVATE_DATA",
  }), { table: "cdsp_activities", column: "created_by" });
  assert.deepEqual(getCdspDiagnosticFields({ table_name: "PRIVATE DATA" }), {});
});

test("CDSP permission target logs only allowlisted object identifiers", () => {
  assert.deepEqual(getCdspPermissionTarget({ message: 'permission denied for table "app"."profiles"' }), {
    permissionKind: "table", permissionObject: "app.profiles",
  });
  assert.deepEqual(getCdspPermissionTarget({ message: "permission denied for table PRIVATE DATA" }), {
    permissionKind: "table",
  });
  assert.deepEqual(getCdspPermissionTarget({ message: "PRIVATE_DATA" }), {});
});

test("candidate migration remains outside the foundation journal and seeds the 2026 PDF rows", () => {
  const sql = readFileSync("src/features/cdsp/persistence/migrations/0000_cdsp_proposal.sql", "utf8");
  const candidates = readFileSync("src/db/integration/candidates.ts", "utf8");
  const schema = readFileSync("src/db/schema/index.ts", "utf8");
  const journal = readFileSync("drizzle/meta/_journal.json", "utf8");
  assert.match(sql, /CANDIDATE ONLY/);
  assert.match(sql, /2026-02-11/);
  assert.match(sql, /2026-11-26/);
  assert.match(sql, /'Colasi Integrated School',NULL/);
  assert.match(sql, /cdsp\.export/);
  assert.match(sql, /GRANT UPDATE \(last_login_at\) ON app\.profiles TO epeso_cdsp_runtime/);
  assert.match(sql, /GRANT UPDATE \(activity_date,school,participants,updated_by,deleted_at,deleted_by\)/);
  assert.match(sql, /REVOKE ALL ON TABLE app\.cdsp_activities FROM epeso_cdsp_runtime/);
  assert.doesNotMatch(sql, /GRANT DELETE|TRUNCATE|DROP TABLE/i);
  assert.doesNotMatch(schema, /features\/cdsp/);
  assert.doesNotMatch(journal, /cdsp/);
  assert.match(candidates, /module:"cdsp",table:"cdsp_activities"/);
  const hash = createHash("sha256").update(sql).digest("hex");
  assert.match(candidates, new RegExp(`module:"cdsp",table:"cdsp_activities",enum:null,dependsOn:\\[\\],columns:CDSP_RUNTIME_COLUMNS,hash:"${hash}"`));
});

test("production binding uses only the dedicated CDSP role and never falls back to owner credentials", () => {
  const source = readFileSync("src/features/cdsp/persistence/action-runtime.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(source, /process\.env\.CDSP_DATABASE_URL/);
  assert.doesNotMatch(source, /DATABASE_MIGRATION_URL|getDatabase\(|createDatabaseConnection\(/);
  assert.match(source, /verifyCdspRuntimeRole/);
  assert.equal(sanitizeCdspFailure(new AccessError("disabled")), "denied");
  assert.equal(sanitizeCdspFailure(new CdspPersistenceError("unavailable")), "unavailable");
});
