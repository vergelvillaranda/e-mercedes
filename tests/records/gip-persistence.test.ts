import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { getTableConfig } from "drizzle-orm/pg-core";
import { gipFormDefaults } from "../../src/features/gip/form-validation";
import { gipInternships, gipStatus } from "../../src/features/gip/persistence/schema";
import { GIP_PERSISTENCE_FIELD_MODEL, createApplicationSchema, updateApplicationSchema, listSchema, applicationValues } from "../../src/features/gip/persistence/validation";
import { GIP_RUNTIME_COLUMNS } from "../../src/features/gip/persistence/privileges";
import { GipPersistenceError, sanitizeGipFailure } from "../../src/features/gip/persistence/errors";
import { AccessError } from "../../src/lib/auth/policy";

const values = () => ({ ...gipFormDefaults(), internName: "Fictional Intern" });
test("GIP persistence inventory preserves five provisional fields without extra business rules", () => {
  assert.equal(GIP_PERSISTENCE_FIELD_MODEL.length, 5);
  for (const field of GIP_PERSISTENCE_FIELD_MODEL) assert.equal(field.ownerApproval, "required before live activation");
  assert.deepEqual(GIP_PERSISTENCE_FIELD_MODEL.filter(f => f.requiredness === "provisionally required").map(f => f.field), ["internName", "status"]);
  const config = getTableConfig(gipInternships);
  assert.equal(config.schema, "app"); assert.equal(config.name, "gip_internships");
  assert.equal(gipInternships.monthlyAllowance.getSQLType(), "numeric");
  assert.deepEqual(gipStatus.enumValues, ["Onboarding", "Active", "Completed"]);
  assert.deepEqual(config.uniqueConstraints.map(c => c.columns.map(col => col.name)), [["submission_id"]]);
  assert.equal(gipInternships.internName.isUnique, false);
  assert.equal(config.foreignKeys.length, 2); assert.equal(config.indexes.length, 2);
});
test("create/edit validation retains exact strings, null optional fields and strict envelopes", () => {
  const parsed = createApplicationSchema.parse({ submissionId: randomUUID(), values: { ...values(), monthlyAllowance: "999999999999.99" } });
  assert.equal(applicationValues(parsed.values).monthlyAllowance, "999999999999.99");
  assert.deepEqual(applicationValues(values()), { internName: "Fictional Intern", assignedOffice: null, startDate: null, monthlyAllowance: null, status: "Onboarding" });
  for (const forged of [{ createdBy: randomUUID() }, { actorId: randomUUID() }, { role: "SUPER_ADMIN" }, { version: 10 }, { sourceFile: "forged" }]) {
    assert.equal(createApplicationSchema.safeParse({ ...parsed, ...forged }).success, false);
    assert.equal(createApplicationSchema.safeParse({ ...parsed, values: { ...values(), ...forged } }).success, false);
  }
  for (const expectedVersion of [0, -1, 1.5, 2147483647, "1"]) assert.equal(updateApplicationSchema.safeParse({ id: randomUUID(), expectedVersion, values: values() }).success, false);
  assert.ok(updateApplicationSchema.safeParse({ id: randomUUID(), expectedVersion: 1, values: values() }).success);
});
test("bounded list contract rejects arbitrary sorting, pagination and hidden fields", () => {
  assert.deepEqual(listSchema.parse({}), { page: 1, pageSize: 10, search: "", sort: "createdAt", direction: "desc" });
  for (const input of [{ page: 0 }, { page: 10001 }, { pageSize: 1000 }, { sort: "createdBy" }, { sort: "id; DROP TABLE app.profiles" }, { direction: "asc nulls first" }, { search: "x".repeat(241) }, { status: "Applied" }, { actorId: "forged" }]) assert.equal(listSchema.safeParse(input).success, false);
});
for (const [code, expected] of [["23505", "duplicate"], ["40001", "conflict"], ["40P01", "conflict"], ["23514", "validation"], ["22P02", "validation"], ["22001", "validation"], ["42501", "unavailable"], ["P0001", "unavailable"]]) {
  test(`GIP diagnostic sanitization: ${code}`, () => assert.equal(sanitizeGipFailure({ message: "PRIVATE_CANARY", query: "PRIVATE_QUERY", cause: { code, detail: "PRIVATE_DATA" } }), expected));
}
test("error categories handle provider failures, cycles, hostile accessors and typed denial", () => {
  const cyclic: { cause?: unknown } = {}; cyclic.cause = cyclic;
  for (const error of [cyclic, new Error("TOKEN_PASSWORD_COOKIE"), { get code() { throw new Error("CANARY"); } }]) assert.equal(sanitizeGipFailure(error), "unavailable");
  assert.equal(sanitizeGipFailure(new AccessError("disabled")), "denied");
  assert.equal(sanitizeGipFailure(new AccessError("unavailable")), "unavailable");
  assert.equal(sanitizeGipFailure(new GipPersistenceError("not_found")), "not_found");
});
test("GIP column grants match generated INSERT projection and deny immutable updates", () => {
  assert.deepEqual([...GIP_RUNTIME_COLUMNS.insert].sort(), getTableConfig(gipInternships).columns.map(c => c.name).sort());
  assert.equal(GIP_RUNTIME_COLUMNS.select.length, 8); assert.equal(GIP_RUNTIME_COLUMNS.update.length, 6);
  for (const column of ["id", "submission_id", "version", "created_by", "created_at", "updated_at"]) assert.equal((GIP_RUNTIME_COLUMNS.update as readonly string[]).includes(column), false);
});
test("GIP migration remains inactive and no UI, live binding or raw logging is enabled", () => {
  for (const file of ["src/db/schema/index.ts", "drizzle/meta/_journal.json"]) assert.doesNotMatch(readFileSync(file, "utf8"), /gip/);
  for (const file of ["src/features/gip/gip-workspace.tsx", "src/app/(workspace)/gip/page.tsx"]) assert.doesNotMatch(readFileSync(file, "utf8"), /persistence|createGipApplication/);
  for (const file of ["repository.ts", "service.ts", "action-runtime.ts"]) {
    const source = readFileSync(`src/features/gip/persistence/${file}`, "utf8");
    assert.match(source, /import "server-only"/);
    assert.doesNotMatch(source, /getDatabase\(|process\.env|console\.|features\/tupad|["']use server["']/);
  }
});
