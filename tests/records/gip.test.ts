import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { GIP_DEMO_RECORDS } from "../../src/features/gip/demo-data.server";
import { GIP_STATUSES, findGipDemoRecord, gipSearchValues, gipAmountSortValue } from "../../src/features/gip/demo-records";
import { GIP_FORM_SCHEMA, GIP_VALIDATION_MATRIX, createGipFormSchema, gipFormDefaults } from "../../src/features/gip/form-validation";
import { createGipDemoStore } from "../../src/features/gip/demo-store";
import { getGipDemoCapabilities } from "../../src/features/gip/demo-capabilities";
import { filterRecords } from "../../src/lib/records/search";
import { DEFAULT_ROLE_PERMISSIONS, SYSTEM_ROLES } from "../../src/db/catalog";
import type { AuthorizationContext } from "../../src/lib/auth/types";

const full = { view: true, create: true, update: true };
const valid = () => ({ ...gipFormDefaults(), internName: "Fictional Intern" });
const create = (store: ReturnType<typeof createGipDemoStore>, input: unknown = valid(), capabilities = full, key: string = randomUUID()) => store.create(input, capabilities, key);
function context(role: AuthorizationContext["role"]["key"], assigned = true): AuthorizationContext {
  return { user: { id: "synthetic" }, profile: { id: "synthetic", username: "synthetic", fullName: "Fictional", roleId: "role", accountStatus: "ACTIVE" },
    role: { id: "role", name: role, key: role }, permissions: DEFAULT_ROLE_PERMISSIONS[role], programs: assigned ? ["GIP"] : [] };
}

test("GIP inventory contains only the five requested fields and exact PDF statuses", () => {
  assert.deepEqual(GIP_STATUSES, ["Onboarding", "Active", "Completed"]);
  assert.deepEqual(GIP_VALIDATION_MATRIX.map(f => f.name), ["internName", "assignedOffice", "monthlyAllowance", "startDate", "status"]);
  assert.deepEqual(GIP_VALIDATION_MATRIX.filter(f => f.required).map(f => f.name), ["internName", "status"]);
  for (const field of GIP_VALIDATION_MATRIX) assert.equal(field.businessApproval, "pending owner approval");
  assert.ok(createGipFormSchema({ internName: false }).safeParse({ ...valid(), internName: "" }).success);
});
test("fixtures are fictional, immutable, uniquely identified and cover all statuses", () => {
  assert.equal(GIP_DEMO_RECORDS.length, 24);
  assert.equal(new Set(GIP_DEMO_RECORDS.map(r => r.id)).size, 24);
  for (const row of GIP_DEMO_RECORDS) {
    assert.equal(row.demonstration, true); assert.ok(Object.isFrozen(row));
    assert.match(row.internName, /^Demonstration Intern/);
    assert.deepEqual(Object.keys(row).sort(), ["id", "demonstration", "internName", "assignedOffice", "startDate", "monthlyAllowance", "status"].sort());
    assert.ok(GIP_FORM_SCHEMA.safeParse(gipFormDefaults(row)).success);
  }
  assert.equal(new Set(GIP_DEMO_RECORDS.map(r => r.status)).size, 3);
});
for (const query of ["intern 24", "assigned office c", "2026-02-15", "9.99", "active"]) {
  test(`search matches authorized GIP field: ${query}`, () => assert.ok(filterRecords(GIP_DEMO_RECORDS, query, gipSearchValues).length > 0));
}
test("search normalizes Unicode and combines status filtering without raw-property searching", () => {
  assert.equal(filterRecords(GIP_DEMO_RECORDS, " ＩＮＴＥＲＮ ２４ ", gipSearchValues).length, 1);
  assert.equal(filterRecords(GIP_DEMO_RECORDS, "2026-02-15", gipSearchValues, r => r.status === "Onboarding").length, 4);
  assert.equal(filterRecords(GIP_DEMO_RECORDS, "demo-gip-1", gipSearchValues).length, 0);
  assert.equal(filterRecords(GIP_DEMO_RECORDS, ".*", gipSearchValues).length, 0);
});
test("monthlyAllowance sorts as exact decimals, not lexicographically or through floating point", () => {
  const amounts = ["100.00", "9.99", "10.00", "0.00", "999999999999.99", "0.01"];
  const rows = amounts.map(monthlyAllowance => ({ ...GIP_DEMO_RECORDS[0], monthlyAllowance }));
  rows.sort((a, b) => gipAmountSortValue(a).localeCompare(gipAmountSortValue(b)));
  assert.deepEqual(rows.map(r => r.monthlyAllowance), ["0.00", "0.01", "9.99", "10.00", "100.00", "999999999999.99"]);
  assert.notEqual(gipAmountSortValue(GIP_DEMO_RECORDS[0]), gipAmountSortValue(rows[0]));
});
test("minimal input trims text, defaults provisionally to Onboarding and preserves optional blanks", () => {
  const data = GIP_FORM_SCHEMA.parse({ ...valid(), internName: " Fictional Intern " });
  assert.equal(data.internName, "Fictional Intern"); assert.equal(data.status, "Onboarding");
  assert.equal(data.assignedOffice, ""); assert.equal(data.startDate, ""); assert.equal(data.monthlyAllowance, "");
});
for (const startDate of ["2026-02-29", "2024-02-30", "2026-13-01", "2026-00-10", "01/02/2026", "2026-01-01T00:00:00Z", "0000-01-01", "infinity"]) {
  test(`Start Date rejects invalid/non-date-only input: ${startDate}`, () => {
    assert.equal(GIP_FORM_SCHEMA.safeParse({ ...valid(), startDate }).success, false);
  });
}
test("Start Date preserves leap dates and optional blanks without timezone or deadline policies", () => {
  const store = createGipDemoStore([]);
  for (const startDate of ["", "0001-01-01", "2024-02-29", "2099-12-31", "9999-12-31"]) {
    const saved = create(store, { ...valid(), startDate, monthlyAllowance: "25.50" });
    assert.ok(saved.ok);
    const row = store.getSnapshot().at(-1)!;
    assert.equal(row.startDate, startDate || null); assert.equal(row.status, "Onboarding");
    assert.equal(gipFormDefaults(row).startDate, startDate);
  }
});
for (const status of GIP_STATUSES) test(`accepts exact GIP status ${status} independently of monthlyAllowance`, () => {
  assert.ok(GIP_FORM_SCHEMA.safeParse({ ...valid(), status }).success);
});
for (const [name, value] of [["internName", " "], ["status", "Applied"], ["status", "applied"], ["status", ""],
  ["assignedOffice", "x".repeat(241)], ["startDate", "a\u0001b"], ["monthlyAllowance", "-1"], ["monthlyAllowance", "1e3"], ["monthlyAllowance", "1,000"],
  ["monthlyAllowance", "NaN"], ["monthlyAllowance", "Infinity"], ["monthlyAllowance", "1.001"], ["monthlyAllowance", "1000000000000"], ["monthlyAllowance", "01.00"]]) {
  test(`invalid ${name}: ${JSON.stringify(value)}`, () => assert.equal(GIP_FORM_SCHEMA.safeParse({ ...valid(), [name]: value }).success, false));
}
test("zero and exact decimal strings survive creation, editing and optional-value round trips", () => {
  const store = createGipDemoStore([]);
  const result = create(store, { ...valid(), monthlyAllowance: "999999999999.99", status: "Completed" });
  assert.ok(result.ok); if (!result.ok) return;
  assert.equal(store.getSnapshot()[0].monthlyAllowance, "999999999999.99");
  assert.equal(store.getSnapshot()[0].status, "Completed");
  assert.deepEqual(store.update(result.id, { ...valid(), monthlyAllowance: "0.00" }, full), { ok: true, id: result.id });
  assert.equal(store.getSnapshot()[0].monthlyAllowance, "0.00");
  store.update(result.id, valid(), full); assert.equal(store.getSnapshot()[0].monthlyAllowance, null);
  assert.equal(gipFormDefaults(store.getSnapshot()[0]).monthlyAllowance, "");
});
test("strict payload rejects internal identities, provenance, TUPAD fields and permission flags", () => {
  for (const extra of [{ id: "forged" }, { actorId: "forged" }, { demonstration: false }, { sourceFile: "forged" }, { dailyWage: "1" }, { permissions: ["gip.create"] }, { monthlyAllowance: 5 }]) {
    assert.equal(GIP_FORM_SCHEMA.safeParse({ ...valid(), ...extra }).success, false);
  }
});
test("duplicate submission UUID is rejected, identical intern names are not globally unique", () => {
  const store = createGipDemoStore([]), key = randomUUID();
  assert.equal(create(store, valid(), full, key).ok, true);
  assert.deepEqual(create(store, valid(), full, key.toUpperCase()), { ok: false, reason: "conflict" });
  assert.equal(create(store).ok, true); assert.equal(store.getSnapshot().length, 2);
  assert.deepEqual(create(store, valid(), full, "invalid"), { ok: false, reason: "invalid" });
  assert.equal(create(store, {}, full, randomUUID()).ok, false);
});
test("update addresses internal IDs and preserves original fixture objects", () => {
  const store = createGipDemoStore(GIP_DEMO_RECORDS);
  assert.deepEqual(store.update("demo-gip-2", { ...valid(), assignedOffice: "Fictional Changed Assigned Office" }, full), { ok: true, id: "demo-gip-2" });
  assert.equal(store.getSnapshot()[1].assignedOffice, "Fictional Changed Assigned Office");
  assert.equal(GIP_DEMO_RECORDS[1].assignedOffice, "Fictional Assigned Office B");
  assert.deepEqual(store.update("../demo-tupad-1", valid(), full), { ok: false, reason: "missing" });
  assert.equal(store.getSnapshot().length, 24);
});
test("store operations recheck demo capabilities and never notify or mutate on failed saves", () => {
  const store = createGipDemoStore(GIP_DEMO_RECORDS), original = store.getSnapshot(); let notifications = 0;
  const unsubscribe = store.subscribe(() => notifications++);
  for (const caps of [{ view: false, create: true, update: true }, { view: true, create: false, update: false }]) {
    assert.deepEqual(create(store, valid(), caps), { ok: false, reason: "forbidden" });
    assert.deepEqual(store.update("demo-gip-1", valid(), caps), { ok: false, reason: "forbidden" });
  }
  assert.equal(store.getSnapshot(), original); assert.equal(notifications, 0);
  create(store); assert.equal(notifications, 1); assert.ok(Object.isFrozen(store.getSnapshot()));
  assert.equal(store.getServerSnapshot(), original); unsubscribe(); create(store); assert.equal(notifications, 1);
});
test("store state is local, resettable and refuses invalid or non-demo initial rows", () => {
  const first = createGipDemoStore(GIP_DEMO_RECORDS), second = createGipDemoStore(GIP_DEMO_RECORDS);
  create(first); assert.equal(second.getSnapshot().length, 24);
  assert.equal(createGipDemoStore(GIP_DEMO_RECORDS).getSnapshot().length, 24);
  for (const row of [{ ...GIP_DEMO_RECORDS[0], demonstration: false }, { ...GIP_DEMO_RECORDS[0], monthlyAllowance: "invalid" }, { ...GIP_DEMO_RECORDS[0], id: "demo-tupad-1" }]) assert.throws(() => createGipDemoStore([row as never]));
  assert.throws(() => createGipDemoStore([GIP_DEMO_RECORDS[0], GIP_DEMO_RECORDS[0]]));
});
test("safe detail lookup rejects nonexistent and cross-program identifiers", () => {
  assert.equal(findGipDemoRecord(GIP_DEMO_RECORDS, "demo-gip-1"), GIP_DEMO_RECORDS[0]);
  for (const id of [null, {}, "../demo-gip-1", "demo-tupad-1", "demo-gip-01", "demo-gip-999"]) assert.equal(findGipDemoRecord(GIP_DEMO_RECORDS, id), null);
});
test("GIP view/create/update grants are independent and operation grants never imply view", () => {
  const base = context("STAFF");
  assert.deepEqual(getGipDemoCapabilities({ ...base, permissions: ["gip.view", "gip.create"] }), { view: true, create: true, update: false });
  assert.deepEqual(getGipDemoCapabilities({ ...base, permissions: ["gip.view", "gip.update"] }), { view: true, create: false, update: true });
  assert.deepEqual(getGipDemoCapabilities({ ...base, permissions: ["gip.create", "gip.update"] }), { view: false, create: false, update: false });
});
for (const { key } of SYSTEM_ROLES) test(`GIP capabilities enforce actual grants and program scope: ${key}`, () => {
  const assigned = context(key), caps = getGipDemoCapabilities(assigned);
  assert.equal(caps.view, true); assert.equal(caps.create, assigned.permissions.includes("gip.create"));
  assert.equal(caps.update, assigned.permissions.includes("gip.update"));
  assert.equal(getGipDemoCapabilities(context(key, false)).view, key === "SUPER_ADMIN");
  assert.deepEqual(getGipDemoCapabilities({ ...assigned, permissions: [] }), { view: false, create: false, update: false });
  assert.deepEqual(getGipDemoCapabilities({ ...assigned, permissions: ["tupad.view", "tupad.create", "tupad.update"] }), { view: false, create: false, update: false });
  assert.deepEqual(getGipDemoCapabilities({ ...assigned, profile: { ...assigned.profile, accountStatus: "DISABLED" as never } }), { view: false, create: false, update: false });
  if (key !== "SUPER_ADMIN") assert.equal(getGipDemoCapabilities({ ...assigned, programs: ["TUPAD"] }).view, false);
});
test("past/future start dates and allowances never complete or activate internships", () => {
  const store = createGipDemoStore([]);
  for (const startDate of ["", "0001-01-01", "2000-01-01", "2099-12-31"]) {
    const saved = create(store, { ...valid(), startDate, monthlyAllowance: "12345.67" }); assert.ok(saved.ok); if (!saved.ok) continue;
    assert.equal(store.getSnapshot().at(-1)!.status, "Onboarding");
    assert.ok(store.update(saved.id, { ...valid(), startDate: "1900-01-01", monthlyAllowance: "0.00" }, full).ok);
    assert.equal(store.getSnapshot().at(-1)!.status, "Onboarding");
  }
  for (const extra of [{ payoutProcessed: true }, { endDate: "2026-01-01" }, { eligibilityVerified: true }]) assert.equal(GIP_FORM_SCHEMA.safeParse({ ...valid(), ...extra }).success, false);
});
test("GIP leaf guard precedes serialization and the demo surface has no network/storage/write endpoint", () => {
  const page = readFileSync("src/app/(workspace)/gip/page.tsx", "utf8");
  assert.match(page, /await requirePageAccess\("\/gip"\)/);
  assert.ok(page.indexOf("await requirePageAccess") < page.indexOf("return <GipWorkspace"));
  for (const file of readdirSync("src/features/gip", { withFileTypes: true }).filter(entry => entry.isFile()).map(entry => entry.name)) {
    const source = readFileSync(`src/features/gip/${file}`, "utf8");
    assert.doesNotMatch(source, /\bfetch\s*\(|\b(?:localStorage|sessionStorage|indexedDB)\b|["']use server["']|from ["'](?:postgres|@\/db\/connection|@\/lib\/supabase)|features\/tupad/);
  }
});
