import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { ARTA_DEMO_RECORDS } from "../../src/features/arta/demo-data.server";
import { ARTA_STATUSES, findArtaDemoRecord, artaSearchValues, artaDaysSortValue } from "../../src/features/arta/demo-records";
import { ARTA_FORM_SCHEMA, ARTA_VALIDATION_MATRIX, createArtaFormSchema, artaFormDefaults } from "../../src/features/arta/form-validation";
import { createArtaDemoStore } from "../../src/features/arta/demo-store";
import { getArtaDemoCapabilities } from "../../src/features/arta/demo-capabilities";
import { filterRecords } from "../../src/lib/records/search";
import { DEFAULT_ROLE_PERMISSIONS, SYSTEM_ROLES } from "../../src/db/catalog";
import type { AuthorizationContext } from "../../src/lib/auth/types";

const full = { view: true, create: true, update: true };
const valid = () => ({ ...artaFormDefaults(), serviceTransaction: "Fictional Transaction" });
const create = (store: ReturnType<typeof createArtaDemoStore>, input: unknown = valid(), capabilities = full, key: string = randomUUID()) => store.create(input, capabilities, key);
function context(role: AuthorizationContext["role"]["key"], assigned = true): AuthorizationContext {
  return { user: { id: "synthetic" }, profile: { id: "synthetic", username: "synthetic", fullName: "Fictional", roleId: "role", accountStatus: "ACTIVE" },
    role: { id: "role", name: role, key: role }, permissions: DEFAULT_ROLE_PERMISSIONS[role], programs: assigned ? ["ARTA"] : [] };
}
test("ARTA inventory preserves exact PDF fields/statuses and provisional requiredness", () => {
  assert.deepEqual(ARTA_STATUSES, ["Compliant", "Delayed", "Under Review"]);
  assert.deepEqual(ARTA_VALIDATION_MATRIX.map(f => f.name), ["serviceTransaction", "targetProcessingDays", "actualDays", "reportingMonth", "status"]);
  assert.deepEqual(ARTA_VALIDATION_MATRIX.filter(f => f.required).map(f => f.name), ["serviceTransaction", "status"]);
  for (const field of ARTA_VALIDATION_MATRIX) assert.equal(field.businessApproval, "pending owner approval");
  assert.ok(createArtaFormSchema({ serviceTransaction: false }).safeParse({ ...valid(), serviceTransaction: "" }).success);
});
test("fixtures are fictional, immutable, uniquely identified and cover all statuses", () => {
  assert.equal(ARTA_DEMO_RECORDS.length, 24);
  assert.equal(new Set(ARTA_DEMO_RECORDS.map(r => r.id)).size, 24);
  for (const row of ARTA_DEMO_RECORDS) {
    assert.equal(row.demonstration, true); assert.ok(Object.isFrozen(row));
    assert.match(row.serviceTransaction, /^Demonstration Transaction/);
    assert.deepEqual(Object.keys(row).sort(), ["id", "demonstration", "serviceTransaction", "targetProcessingDays", "actualDays", "reportingMonth", "status"].sort());
    assert.ok(ARTA_FORM_SCHEMA.safeParse(artaFormDefaults(row)).success);
  }
  assert.equal(new Set(ARTA_DEMO_RECORDS.map(r => r.status)).size, 3);
});
for (const query of ["transaction 24", "2026-02", "100", "compliant", "under review"]) {
  test(`search matches authorized ARTA field: ${query}`, () => assert.ok(filterRecords(ARTA_DEMO_RECORDS, query, artaSearchValues).length > 0));
}
test("search normalizes Unicode, combines filtering and never searches hidden IDs", () => {
  assert.equal(filterRecords(ARTA_DEMO_RECORDS, " ＴＲＡＮＳＡＣＴＩＯＮ ２４ ", artaSearchValues).length, 1);
  assert.equal(filterRecords(ARTA_DEMO_RECORDS, "2026-02", artaSearchValues, r => r.status === "Under Review").length, 4);
  for (const query of ["demo-arta-1", ".*"]) assert.equal(filterRecords(ARTA_DEMO_RECORDS, query, artaSearchValues).length, 0);
});
test("both day columns sort numerically with missing distinct from zero", () => {
  const values = ["100", "2", "10", "0", "2147483647", null];
  assert.deepEqual(values.sort((a, b) => artaDaysSortValue(a).localeCompare(artaDaysSortValue(b))), [null, "0", "2", "10", "100", "2147483647"]);
});
test("minimal input trims text, defaults to Under Review, preserves optional blanks", () => {
  const data = ARTA_FORM_SCHEMA.parse({ ...valid(), serviceTransaction: " Fictional Transaction " });
  assert.equal(data.serviceTransaction, "Fictional Transaction"); assert.equal(data.status, "Under Review");
  for (const field of ["targetProcessingDays", "actualDays", "reportingMonth"]) assert.equal(data[field], "");
});
for (const reportingMonth of ["2026-00", "2026-13", "2026-1", "2026-02-01", "2026-02-29", "01/2026", "February", "2026-01-01T00:00:00Z", "0000-01", "10000-01", "infinity"]) {
  test(`Month rejects invalid or ambiguous representation: ${reportingMonth}`, () => assert.equal(ARTA_FORM_SCHEMA.safeParse({ ...valid(), reportingMonth }).success, false));
}
for (const field of ["targetProcessingDays", "actualDays"]) {
  for (const value of ["-1", "1.5", "1.0", "1e3", "1,000", "NaN", "Infinity", "01", "+1", "2147483648", "99999999999"]) {
    test(`${field} rejects noncanonical/noninteger/out-of-range input: ${value}`, () => assert.equal(ARTA_FORM_SCHEMA.safeParse({ ...valid(), [field]: value }).success, false));
  }
  test(`${field} preserves blank, zero and PostgreSQL integer boundary`, () => {
    const store = createArtaDemoStore([]);
    for (const value of ["", "0", "1", "2147483647"]) {
      assert.ok(create(store, { ...valid(), [field]: value }).ok);
      assert.equal(store.getSnapshot().at(-1)![field as "actualDays"], value || null);
    }
  });
}
test("Month round trips without inventing a day, timezone or current-year rule", () => {
  const store = createArtaDemoStore([]);
  for (const reportingMonth of ["", "0001-01", "2024-02", "2099-12", "9999-12"]) {
    assert.ok(create(store, { ...valid(), reportingMonth }).ok);
    const row = store.getSnapshot().at(-1)!;
    assert.equal(row.reportingMonth, reportingMonth || null);
    assert.equal(artaFormDefaults(row).reportingMonth, reportingMonth);
  }
});
for (const status of ARTA_STATUSES) test(`accepts explicit ${status} independently from target/actual comparisons`, () => {
  for (const [targetProcessingDays, actualDays] of [["", ""], ["0", "0"], ["2", "10"], ["10", "2"]]) {
    assert.ok(ARTA_FORM_SCHEMA.safeParse({ ...valid(), targetProcessingDays, actualDays, status }).success);
  }
});
for (const [name, value] of [["serviceTransaction", " "], ["serviceTransaction", "x".repeat(241)], ["serviceTransaction", "a\u0001b"], ["status", "Approved"], ["status", "compliant"], ["status", ""]]) {
  test(`invalid ARTA text/status: ${name} ${JSON.stringify(value)}`, () => assert.equal(ARTA_FORM_SCHEMA.safeParse({ ...valid(), [name]: value }).success, false));
}
test("strict payload rejects actor/provenance/permission flags and other module fields", () => {
  for (const extra of [{ id: "forged" }, { actorId: "forged" }, { demonstration: false }, { sourceFile: "forged" }, { dailyWage: "1" }, { permissions: ["arta.create"] }, { actualDays: 5 }]) {
    assert.equal(ARTA_FORM_SCHEMA.safeParse({ ...valid(), ...extra }).success, false);
  }
});
test("duplicate UUID submissions fail but repeated service names remain legitimate", () => {
  const store = createArtaDemoStore([]), key = randomUUID();
  assert.equal(create(store, valid(), full, key).ok, true);
  assert.deepEqual(create(store, valid(), full, key.toUpperCase()), { ok: false, reason: "conflict" });
  assert.equal(create(store).ok, true); assert.equal(store.getSnapshot().length, 2);
  assert.deepEqual(create(store, valid(), full, "invalid"), { ok: false, reason: "invalid" });
  assert.equal(create(store, {}).ok, false);
});
test("updates preserve technical identity, optional zero and original fixture objects", () => {
  const store = createArtaDemoStore(ARTA_DEMO_RECORDS);
  assert.deepEqual(store.update("demo-arta-2", { ...valid(), targetProcessingDays: "0", actualDays: "2147483647" }, full), { ok: true, id: "demo-arta-2" });
  assert.equal(store.getSnapshot()[1].actualDays, "2147483647"); assert.equal(store.getSnapshot()[1].targetProcessingDays, "0");
  assert.equal(ARTA_DEMO_RECORDS[1].actualDays, "10");
  assert.deepEqual(store.update("../demo-tupad-1", valid(), full), { ok: false, reason: "missing" });
});
test("failed saves cannot mutate records or notify; stores are mount-local and immutable", () => {
  const store = createArtaDemoStore(ARTA_DEMO_RECORDS), original = store.getSnapshot(); let notifications = 0;
  const unsubscribe = store.subscribe(() => notifications++);
  for (const caps of [{ view: false, create: true, update: true }, { view: true, create: false, update: false }]) {
    assert.deepEqual(create(store, valid(), caps), { ok: false, reason: "forbidden" });
    assert.deepEqual(store.update("demo-arta-1", valid(), caps), { ok: false, reason: "forbidden" });
  }
  assert.equal(store.getSnapshot(), original); assert.equal(notifications, 0);
  create(store); assert.equal(notifications, 1); assert.ok(Object.isFrozen(store.getSnapshot()));
  assert.equal(store.getServerSnapshot(), original); unsubscribe(); create(store); assert.equal(notifications, 1);
  assert.equal(createArtaDemoStore(ARTA_DEMO_RECORDS).getSnapshot().length, 24);
});
test("invalid initial fixtures and unsafe identifiers fail closed", () => {
  for (const row of [{ ...ARTA_DEMO_RECORDS[0], demonstration: false }, { ...ARTA_DEMO_RECORDS[0], actualDays: "invalid" }, { ...ARTA_DEMO_RECORDS[0], id: "demo-tupad-1" }]) assert.throws(() => createArtaDemoStore([row as never]));
  assert.throws(() => createArtaDemoStore([ARTA_DEMO_RECORDS[0], ARTA_DEMO_RECORDS[0]]));
  assert.equal(findArtaDemoRecord(ARTA_DEMO_RECORDS, "demo-arta-1"), ARTA_DEMO_RECORDS[0]);
  for (const id of [null, {}, "../demo-arta-1", "demo-tupad-1", "demo-arta-01", "demo-arta-999"]) assert.equal(findArtaDemoRecord(ARTA_DEMO_RECORDS, id), null);
});
test("ARTA action grants never imply view; actual grants remain independent", () => {
  const base = context("STAFF");
  assert.deepEqual(getArtaDemoCapabilities({ ...base, permissions: ["arta.view", "arta.create"] }), { view: true, create: true, update: false });
  assert.deepEqual(getArtaDemoCapabilities({ ...base, permissions: ["arta.view", "arta.update"] }), { view: true, create: false, update: true });
  assert.deepEqual(getArtaDemoCapabilities({ ...base, permissions: ["arta.create", "arta.update"] }), { view: false, create: false, update: false });
});
for (const { key } of SYSTEM_ROLES) test(`ARTA actual role grants, status and program scope: ${key}`, () => {
  const assigned = context(key), caps = getArtaDemoCapabilities(assigned);
  assert.equal(caps.view, true); assert.equal(caps.create, assigned.permissions.includes("arta.create")); assert.equal(caps.update, assigned.permissions.includes("arta.update"));
  assert.equal(getArtaDemoCapabilities(context(key, false)).view, key === "SUPER_ADMIN");
  for (const permissions of [[], ["tupad.view", "tupad.create", "tupad.update"]]) assert.deepEqual(getArtaDemoCapabilities({ ...assigned, permissions: permissions as AuthorizationContext["permissions"] }), { view: false, create: false, update: false });
  assert.deepEqual(getArtaDemoCapabilities({ ...assigned, profile: { ...assigned.profile, accountStatus: "DISABLED" as never } }), { view: false, create: false, update: false });
  if (key !== "SUPER_ADMIN") assert.equal(getArtaDemoCapabilities({ ...assigned, programs: ["TUPAD"] }).view, false);
});
test("day comparisons and reporting months NEVER infer Compliant or Delayed", () => {
  const store = createArtaDemoStore([]);
  for (const [targetProcessingDays, actualDays] of [["", ""], ["0", "0"], ["2", "10"], ["10", "2"], ["10", "10"]]) {
    const saved = create(store, { ...valid(), reportingMonth: "1900-01", targetProcessingDays, actualDays }); assert.ok(saved.ok); if (!saved.ok) continue;
    assert.equal(store.getSnapshot().at(-1)!.status, "Under Review");
    assert.ok(store.update(saved.id, { ...valid(), reportingMonth: "2099-12", targetProcessingDays: "0", actualDays: "2147483647" }, full).ok);
    assert.equal(store.getSnapshot().at(-1)!.status, "Under Review");
  }
  for (const extra of [{ delayDuration: "8" }, { holidaysExcluded: true }, { deadline: "2026-01-01" }]) assert.equal(ARTA_FORM_SCHEMA.safeParse({ ...valid(), ...extra }).success, false);
});
test("leaf guard precedes serialization; demo has no endpoint, network or storage", () => {
  const page = readFileSync("src/app/(workspace)/arta/page.tsx", "utf8");
  assert.match(page, /await requirePageAccess\("\/arta"\)/);
  assert.ok(page.indexOf("await requirePageAccess") < page.indexOf("return <ArtaWorkspace"));
  for (const file of readdirSync("src/features/arta", { withFileTypes: true }).filter(entry => entry.isFile()).map(entry => entry.name)) {
    const source = readFileSync(`src/features/arta/${file}`, "utf8");
    assert.doesNotMatch(source, /\bfetch\s*\(|\b(?:localStorage|sessionStorage|indexedDB)\b|["']use server["']|from ["'](?:postgres|@\/db\/connection|@\/lib\/supabase)|features\/tupad/);
  }
});
