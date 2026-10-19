import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { SPES_DEMO_RECORDS } from "../../src/features/spes/demo-data.server";
import { SPES_STATUSES, findSpesDemoRecord, spesSearchValues, spesAllowanceSortValue } from "../../src/features/spes/demo-records";
import { SPES_FORM_SCHEMA, SPES_VALIDATION_MATRIX, createSpesFormSchema, spesFormDefaults } from "../../src/features/spes/form-validation";
import { createSpesDemoStore } from "../../src/features/spes/demo-store";
import { getSpesDemoCapabilities } from "../../src/features/spes/demo-capabilities";
import { filterRecords } from "../../src/lib/records/search";
import { DEFAULT_ROLE_PERMISSIONS, SYSTEM_ROLES } from "../../src/db/catalog";
import type { AuthorizationContext } from "../../src/lib/auth/types";

const full = { view: true, create: true, update: true };
const valid = () => ({ ...spesFormDefaults(), studentName: "Fictional Student" });
const create = (store: ReturnType<typeof createSpesDemoStore>, input: unknown = valid(), capabilities = full, key: string = randomUUID()) => store.create(input, capabilities, key);
function context(role: AuthorizationContext["role"]["key"], assigned = true): AuthorizationContext {
  return { user: { id: "synthetic" }, profile: { id: "synthetic", username: "synthetic", fullName: "Fictional", roleId: "role", accountStatus: "ACTIVE" },
    role: { id: "role", name: role, key: role }, permissions: DEFAULT_ROLE_PERMISSIONS[role], programs: assigned ? ["SPES"] : [] };
}

test("SPES inventory contains only the five requested fields and exact PDF statuses", () => {
  assert.deepEqual(SPES_STATUSES, ["Applied", "Endorsed", "Deployed", "Completed"]);
  assert.deepEqual(SPES_VALIDATION_MATRIX.map(f => f.name), ["studentName", "school", "assignedEmployer", "allowance", "applicationStatus"]);
  assert.deepEqual(SPES_VALIDATION_MATRIX.filter(f => f.required).map(f => f.name), ["studentName", "applicationStatus"]);
  for (const field of SPES_VALIDATION_MATRIX) assert.equal(field.businessApproval, "pending owner approval");
  assert.ok(createSpesFormSchema({ studentName: false }).safeParse({ ...valid(), studentName: "" }).success);
});
test("fixtures are fictional, immutable, uniquely identified and cover all statuses", () => {
  assert.equal(SPES_DEMO_RECORDS.length, 24);
  assert.equal(new Set(SPES_DEMO_RECORDS.map(r => r.id)).size, 24);
  for (const row of SPES_DEMO_RECORDS) {
    assert.equal(row.demonstration, true); assert.ok(Object.isFrozen(row));
    assert.match(row.studentName, /^Demonstration Student/);
    assert.deepEqual(Object.keys(row).sort(), ["id", "demonstration", "studentName", "school", "assignedEmployer", "allowance", "applicationStatus"].sort());
    assert.ok(SPES_FORM_SCHEMA.safeParse(spesFormDefaults(row)).success);
  }
  assert.equal(new Set(SPES_DEMO_RECORDS.map(r => r.applicationStatus)).size, 4);
});
for (const query of ["student 24", "school c", "employer b", "9.99", "deployed"]) {
  test(`search matches authorized SPES field: ${query}`, () => assert.ok(filterRecords(SPES_DEMO_RECORDS, query, spesSearchValues).length > 0));
}
test("search normalizes Unicode and combines status filtering without raw-property searching", () => {
  assert.equal(filterRecords(SPES_DEMO_RECORDS, " ＳＴＵＤＥＮＴ ２４ ", spesSearchValues).length, 1);
  assert.equal(filterRecords(SPES_DEMO_RECORDS, "employer b", spesSearchValues, r => r.applicationStatus === "Applied").length, 3);
  assert.equal(filterRecords(SPES_DEMO_RECORDS, "demo-spes-1", spesSearchValues).length, 0);
  assert.equal(filterRecords(SPES_DEMO_RECORDS, ".*", spesSearchValues).length, 0);
});
test("allowance sorts as exact decimals, not lexicographically or through floating point", () => {
  const amounts = ["100.00", "9.99", "10.00", "0.00", "999999999999.99", "0.01"];
  const rows = amounts.map(allowance => ({ ...SPES_DEMO_RECORDS[0], allowance }));
  rows.sort((a, b) => spesAllowanceSortValue(a).localeCompare(spesAllowanceSortValue(b)));
  assert.deepEqual(rows.map(r => r.allowance), ["0.00", "0.01", "9.99", "10.00", "100.00", "999999999999.99"]);
  assert.notEqual(spesAllowanceSortValue(SPES_DEMO_RECORDS[0]), spesAllowanceSortValue(rows[0]));
});
test("minimal input trims text, defaults provisionally to Applied and preserves optional blanks", () => {
  const data = SPES_FORM_SCHEMA.parse({ ...valid(), studentName: " Fictional Student " });
  assert.equal(data.studentName, "Fictional Student"); assert.equal(data.applicationStatus, "Applied");
  assert.equal(data.school, ""); assert.equal(data.assignedEmployer, ""); assert.equal(data.allowance, "");
});
for (const applicationStatus of SPES_STATUSES) test(`accepts exact SPES status ${applicationStatus} independently of allowance`, () => {
  assert.ok(SPES_FORM_SCHEMA.safeParse({ ...valid(), applicationStatus }).success);
});
for (const [name, value] of [["studentName", " "], ["applicationStatus", "Pending"], ["applicationStatus", "applied"], ["applicationStatus", ""],
  ["school", "x".repeat(241)], ["assignedEmployer", "a\u0001b"], ["allowance", "-1"], ["allowance", "1e3"], ["allowance", "1,000"],
  ["allowance", "NaN"], ["allowance", "Infinity"], ["allowance", "1.001"], ["allowance", "1000000000000"], ["allowance", "01.00"]]) {
  test(`invalid ${name}: ${JSON.stringify(value)}`, () => assert.equal(SPES_FORM_SCHEMA.safeParse({ ...valid(), [name]: value }).success, false));
}
test("zero and exact decimal strings survive creation, editing and optional-value round trips", () => {
  const store = createSpesDemoStore([]);
  const result = create(store, { ...valid(), allowance: "999999999999.99", applicationStatus: "Completed" });
  assert.ok(result.ok); if (!result.ok) return;
  assert.equal(store.getSnapshot()[0].allowance, "999999999999.99");
  assert.equal(store.getSnapshot()[0].applicationStatus, "Completed");
  assert.deepEqual(store.update(result.id, { ...valid(), allowance: "0.00" }, full), { ok: true, id: result.id });
  assert.equal(store.getSnapshot()[0].allowance, "0.00");
  store.update(result.id, valid(), full); assert.equal(store.getSnapshot()[0].allowance, null);
  assert.equal(spesFormDefaults(store.getSnapshot()[0]).allowance, "");
});
test("strict payload rejects internal identities, provenance, TUPAD fields and permission flags", () => {
  for (const extra of [{ id: "forged" }, { actorId: "forged" }, { demonstration: false }, { sourceFile: "forged" }, { dailyWage: "1" }, { permissions: ["spes.create"] }, { allowance: 5 }]) {
    assert.equal(SPES_FORM_SCHEMA.safeParse({ ...valid(), ...extra }).success, false);
  }
});
test("duplicate submission UUID is rejected, identical student names are not globally unique", () => {
  const store = createSpesDemoStore([]), key = randomUUID();
  assert.equal(create(store, valid(), full, key).ok, true);
  assert.deepEqual(create(store, valid(), full, key.toUpperCase()), { ok: false, reason: "conflict" });
  assert.equal(create(store).ok, true); assert.equal(store.getSnapshot().length, 2);
  assert.deepEqual(create(store, valid(), full, "invalid"), { ok: false, reason: "invalid" });
  assert.equal(create(store, {}, full, randomUUID()).ok, false);
});
test("update addresses internal IDs and preserves original fixture objects", () => {
  const store = createSpesDemoStore(SPES_DEMO_RECORDS);
  assert.deepEqual(store.update("demo-spes-2", { ...valid(), school: "Fictional Changed School" }, full), { ok: true, id: "demo-spes-2" });
  assert.equal(store.getSnapshot()[1].school, "Fictional Changed School");
  assert.equal(SPES_DEMO_RECORDS[1].school, "Fictional School B");
  assert.deepEqual(store.update("../demo-tupad-1", valid(), full), { ok: false, reason: "missing" });
  assert.equal(store.getSnapshot().length, 24);
});
test("store operations recheck demo capabilities and never notify or mutate on failed saves", () => {
  const store = createSpesDemoStore(SPES_DEMO_RECORDS), original = store.getSnapshot(); let notifications = 0;
  const unsubscribe = store.subscribe(() => notifications++);
  for (const caps of [{ view: false, create: true, update: true }, { view: true, create: false, update: false }]) {
    assert.deepEqual(create(store, valid(), caps), { ok: false, reason: "forbidden" });
    assert.deepEqual(store.update("demo-spes-1", valid(), caps), { ok: false, reason: "forbidden" });
  }
  assert.equal(store.getSnapshot(), original); assert.equal(notifications, 0);
  create(store); assert.equal(notifications, 1); assert.ok(Object.isFrozen(store.getSnapshot()));
  assert.equal(store.getServerSnapshot(), original); unsubscribe(); create(store); assert.equal(notifications, 1);
});
test("store state is local, resettable and refuses invalid or non-demo initial rows", () => {
  const first = createSpesDemoStore(SPES_DEMO_RECORDS), second = createSpesDemoStore(SPES_DEMO_RECORDS);
  create(first); assert.equal(second.getSnapshot().length, 24);
  assert.equal(createSpesDemoStore(SPES_DEMO_RECORDS).getSnapshot().length, 24);
  for (const row of [{ ...SPES_DEMO_RECORDS[0], demonstration: false }, { ...SPES_DEMO_RECORDS[0], allowance: "invalid" }, { ...SPES_DEMO_RECORDS[0], id: "demo-tupad-1" }]) assert.throws(() => createSpesDemoStore([row as never]));
  assert.throws(() => createSpesDemoStore([SPES_DEMO_RECORDS[0], SPES_DEMO_RECORDS[0]]));
});
test("safe detail lookup rejects nonexistent and cross-program identifiers", () => {
  assert.equal(findSpesDemoRecord(SPES_DEMO_RECORDS, "demo-spes-1"), SPES_DEMO_RECORDS[0]);
  for (const id of [null, {}, "../demo-spes-1", "demo-tupad-1", "demo-spes-01", "demo-spes-999"]) assert.equal(findSpesDemoRecord(SPES_DEMO_RECORDS, id), null);
});
test("SPES view/create/update grants are independent and operation grants never imply view", () => {
  const base = context("STAFF");
  assert.deepEqual(getSpesDemoCapabilities({ ...base, permissions: ["spes.view", "spes.create"] }), { view: true, create: true, update: false });
  assert.deepEqual(getSpesDemoCapabilities({ ...base, permissions: ["spes.view", "spes.update"] }), { view: true, create: false, update: true });
  assert.deepEqual(getSpesDemoCapabilities({ ...base, permissions: ["spes.create", "spes.update"] }), { view: false, create: false, update: false });
});
for (const { key } of SYSTEM_ROLES) test(`SPES capabilities enforce actual grants and program scope: ${key}`, () => {
  const assigned = context(key), caps = getSpesDemoCapabilities(assigned);
  assert.equal(caps.view, true); assert.equal(caps.create, assigned.permissions.includes("spes.create"));
  assert.equal(caps.update, assigned.permissions.includes("spes.update"));
  assert.equal(getSpesDemoCapabilities(context(key, false)).view, key === "SUPER_ADMIN");
  assert.deepEqual(getSpesDemoCapabilities({ ...assigned, permissions: [] }), { view: false, create: false, update: false });
  assert.deepEqual(getSpesDemoCapabilities({ ...assigned, permissions: ["tupad.view", "tupad.create", "tupad.update"] }), { view: false, create: false, update: false });
  assert.deepEqual(getSpesDemoCapabilities({ ...assigned, profile: { ...assigned.profile, accountStatus: "DISABLED" as never } }), { view: false, create: false, update: false });
  if (key !== "SUPER_ADMIN") assert.equal(getSpesDemoCapabilities({ ...assigned, programs: ["TUPAD"] }).view, false);
});
test("SPES leaf guard precedes serialization and the demo surface has no network/storage/write endpoint", () => {
  const page = readFileSync("src/app/(workspace)/programs/spes/page.tsx", "utf8");
  assert.match(page, /await requirePageAccess\("\/programs\/spes"\)/);
  assert.ok(page.indexOf("await requirePageAccess") < page.indexOf("return <SpesWorkspace"));
  for (const file of readdirSync("src/features/spes", { withFileTypes: true }).filter(entry => entry.isFile()).map(entry => entry.name)) {
    const source = readFileSync(`src/features/spes/${file}`, "utf8");
    assert.doesNotMatch(source, /\bfetch\s*\(|\b(?:localStorage|sessionStorage|indexedDB)\b|["']use server["']|from ["'](?:postgres|@\/db\/connection|@\/lib\/supabase)|features\/tupad/);
  }
});
