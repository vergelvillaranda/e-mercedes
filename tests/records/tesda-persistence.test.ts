import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { getTableConfig } from "drizzle-orm/pg-core";
import { tesdaFormDefaults } from "../../src/features/tesda/form-validation";
import { tesdaApplications, tesdaStatus } from "../../src/features/tesda/persistence/schema";
import { TESDA_PERSISTENCE_FIELD_MODEL, createApplicationSchema, updateApplicationSchema, listSchema, applicationValues } from "../../src/features/tesda/persistence/validation";
import { TESDA_RUNTIME_COLUMNS } from "../../src/features/tesda/persistence/privileges";
import { TesdaPersistenceError, sanitizeTesdaFailure } from "../../src/features/tesda/persistence/errors";
import { AccessError } from "../../src/lib/auth/policy";

const values = () => ({ ...tesdaFormDefaults(), traineeName: "Fictional Trainee" });
test("TESDA persistence inventory preserves five provisional fields without extra business rules", () => {
  assert.equal(TESDA_PERSISTENCE_FIELD_MODEL.length, 5);
  for (const field of TESDA_PERSISTENCE_FIELD_MODEL) assert.equal(field.ownerApproval, "required before live activation");
  assert.deepEqual(TESDA_PERSISTENCE_FIELD_MODEL.filter(f => f.requiredness === "provisionally required").map(f => f.field), ["traineeName", "status"]);
  const config = getTableConfig(tesdaApplications);
  assert.equal(config.schema, "app"); assert.equal(config.name, "tesda_applications");
  assert.equal(tesdaApplications.schedule.getSQLType(), "varchar(240)");
  assert.deepEqual(tesdaStatus.enumValues, ["Enrolled", "Ongoing", "Completed", "Certified"]);
  assert.deepEqual(config.uniqueConstraints.map(c => c.columns.map(col => col.name)), [["submission_id"]]);
  assert.equal(tesdaApplications.traineeName.isUnique, false);
  assert.equal(config.foreignKeys.length, 2); assert.equal(config.indexes.length, 2);
});
test("create/edit validation retains exact strings, null optional fields and strict envelopes", () => {
  const parsed = createApplicationSchema.parse({ submissionId: randomUUID(), values: { ...values(), schedule: "09:00–12:00 · provisional" } });
  assert.equal(applicationValues(parsed.values).schedule, "09:00–12:00 · provisional");
  assert.deepEqual(applicationValues(values()), { traineeName: "Fictional Trainee", course: null, trainingProvider: null, schedule: null, status: "Enrolled" });
  for (const forged of [{ createdBy: randomUUID() }, { actorId: randomUUID() }, { role: "SUPER_ADMIN" }, { version: 10 }, { sourceFile: "forged" }]) {
    assert.equal(createApplicationSchema.safeParse({ ...parsed, ...forged }).success, false);
    assert.equal(createApplicationSchema.safeParse({ ...parsed, values: { ...values(), ...forged } }).success, false);
  }
  for (const expectedVersion of [0, -1, 1.5, 2147483647, "1"]) assert.equal(updateApplicationSchema.safeParse({ id: randomUUID(), expectedVersion, values: values() }).success, false);
  assert.ok(updateApplicationSchema.safeParse({ id: randomUUID(), expectedVersion: 1, values: values() }).success);
});
test("bounded list contract rejects arbitrary sorting, pagination and hidden fields", () => {
  assert.deepEqual(listSchema.parse({}), { page: 1, pageSize: 10, search: "", sort: "createdAt", direction: "desc" });
  for (const input of [{ page: 0 }, { page: 10001 }, { pageSize: 1000 }, { sort: "createdBy" }, { sort: "id; DROP TABLE app.profiles" }, { direction: "asc nulls first" }, { search: "x".repeat(241) }, { status: "Pending" }, { actorId: "forged" }]) assert.equal(listSchema.safeParse(input).success, false);
});
for (const [code, expected] of [["23505", "duplicate"], ["40001", "conflict"], ["40P01", "conflict"], ["23514", "validation"], ["22P02", "validation"], ["22001", "validation"], ["42501", "unavailable"], ["P0001", "unavailable"]]) {
  test(`TESDA diagnostic sanitization: ${code}`, () => assert.equal(sanitizeTesdaFailure({ message: "PRIVATE_CANARY", query: "PRIVATE_QUERY", cause: { code, detail: "PRIVATE_DATA" } }), expected));
}
test("error categories handle provider failures, cycles, hostile accessors and typed denial", () => {
  const cyclic: { cause?: unknown } = {}; cyclic.cause = cyclic;
  for (const error of [cyclic, new Error("TOKEN_PASSWORD_COOKIE"), { get code() { throw new Error("CANARY"); } }]) assert.equal(sanitizeTesdaFailure(error), "unavailable");
  assert.equal(sanitizeTesdaFailure(new AccessError("disabled")), "denied");
  assert.equal(sanitizeTesdaFailure(new AccessError("unavailable")), "unavailable");
  assert.equal(sanitizeTesdaFailure(new TesdaPersistenceError("not_found")), "not_found");
});
test("TESDA column grants match generated INSERT projection and deny immutable updates", () => {
  assert.deepEqual([...TESDA_RUNTIME_COLUMNS.insert].sort(), getTableConfig(tesdaApplications).columns.map(c => c.name).sort());
  assert.equal(TESDA_RUNTIME_COLUMNS.select.length, 8); assert.equal(TESDA_RUNTIME_COLUMNS.update.length, 6);
  for (const column of ["id", "submission_id", "version", "created_by", "created_at", "updated_at"]) assert.equal((TESDA_RUNTIME_COLUMNS.update as readonly string[]).includes(column), false);
});
test("TESDA migration remains inactive and no UI, live binding or raw logging is enabled", () => {
  for (const file of ["src/db/schema/index.ts", "drizzle/meta/_journal.json"]) assert.doesNotMatch(readFileSync(file, "utf8"), /tesda/);
  for (const file of ["src/features/tesda/tesda-workspace.tsx", "src/app/(workspace)/programs/tesda/page.tsx"]) assert.doesNotMatch(readFileSync(file, "utf8"), /persistence|createTesdaApplication/);
  for (const file of ["repository.ts", "service.ts", "action-runtime.ts"]) {
    const source = readFileSync(`src/features/tesda/persistence/${file}`, "utf8");
    assert.match(source, /import "server-only"/);
    assert.doesNotMatch(source, /getDatabase\(|process\.env|console\.|features\/tupad|["']use server["']/);
  }
});
