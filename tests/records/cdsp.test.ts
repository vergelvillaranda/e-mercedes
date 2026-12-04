import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { CDSP_DEMO_RECORDS } from "../../src/features/cdsp/demo-data.server";
import { CDSP_STATUSES, findCdspDemoRecord, cdspSearchValues, cdspAmountSortValue } from "../../src/features/cdsp/demo-records";
import { CDSP_FORM_SCHEMA, CDSP_VALIDATION_MATRIX, createCdspFormSchema, cdspFormDefaults } from "../../src/features/cdsp/form-validation";
import { createCdspDemoStore } from "../../src/features/cdsp/demo-store";
import { getCdspDemoCapabilities } from "../../src/features/cdsp/demo-capabilities";
import { filterRecords } from "../../src/lib/records/search";
import { DEFAULT_ROLE_PERMISSIONS, SYSTEM_ROLES } from "../../src/db/catalog";
import type { AuthorizationContext } from "../../src/lib/auth/types";

const full = { view: true, create: true, update: true };
const valid = () => ({ ...cdspFormDefaults(), beneficiaryGroup: "Fictional Beneficiary" });
const create = (store: ReturnType<typeof createCdspDemoStore>, input: unknown = valid(), capabilities = full, key: string = randomUUID()) => store.create(input, capabilities, key);
function context(role: AuthorizationContext["role"]["key"], assigned = true): AuthorizationContext {
  return { user: { id: "synthetic" }, profile: { id: "synthetic", username: "synthetic", fullName: "Fictional", roleId: "role", accountStatus: "ACTIVE" },
    role: { id: "role", name: role, key: role }, permissions: DEFAULT_ROLE_PERMISSIONS[role], programs: assigned ? ["CDSP"] : [] };
}

test("CDSP inventory contains only the five requested fields and exact PDF statuses", () => {
  assert.deepEqual(CDSP_STATUSES, ["Proposed", "Approved", "Ongoing", "Completed"]);
  assert.deepEqual(CDSP_VALIDATION_MATRIX.map(f => f.name), ["beneficiaryGroup", "activity", "budget", "activityDate", "status"]);
  assert.deepEqual(CDSP_VALIDATION_MATRIX.filter(f => f.required).map(f => f.name), ["beneficiaryGroup", "status"]);
  for (const field of CDSP_VALIDATION_MATRIX) assert.equal(field.businessApproval, "pending owner approval");
  assert.ok(createCdspFormSchema({ beneficiaryGroup: false }).safeParse({ ...valid(), beneficiaryGroup: "" }).success);
});
test("fixtures are fictional, immutable, uniquely identified and cover all statuses", () => {
  assert.equal(CDSP_DEMO_RECORDS.length, 24);
  assert.equal(new Set(CDSP_DEMO_RECORDS.map(r => r.id)).size, 24);
  for (const row of CDSP_DEMO_RECORDS) {
    assert.equal(row.demonstration, true); assert.ok(Object.isFrozen(row));
    assert.match(row.beneficiaryGroup, /^Demonstration Beneficiary/);
    assert.deepEqual(Object.keys(row).sort(), ["id", "demonstration", "beneficiaryGroup", "activity", "activityDate", "budget", "status"].sort());
    assert.ok(CDSP_FORM_SCHEMA.safeParse(cdspFormDefaults(row)).success);
  }
  assert.equal(new Set(CDSP_DEMO_RECORDS.map(r => r.status)).size, 4);
});
for (const query of ["beneficiary 24", "activity c", "2026-02-15", "9.99", "approved"]) {
  test(`search matches authorized CDSP field: ${query}`, () => assert.ok(filterRecords(CDSP_DEMO_RECORDS, query, cdspSearchValues).length > 0));
}
test("search normalizes Unicode and combines status filtering without raw-property searching", () => {
  assert.equal(filterRecords(CDSP_DEMO_RECORDS, " ＢＥＮＥＦＩＣＩＡＲＹ ２４ ", cdspSearchValues).length, 1);
  assert.equal(filterRecords(CDSP_DEMO_RECORDS, "2026-02-15", cdspSearchValues, r => r.status === "Proposed").length, 3);
  assert.equal(filterRecords(CDSP_DEMO_RECORDS, "demo-cdsp-1", cdspSearchValues).length, 0);
  assert.equal(filterRecords(CDSP_DEMO_RECORDS, ".*", cdspSearchValues).length, 0);
});
test("budget sorts as exact decimals, not lexicographically or through floating point", () => {
  const amounts = ["100.00", "9.99", "10.00", "0.00", "999999999999.99", "0.01"];
  const rows = amounts.map(budget => ({ ...CDSP_DEMO_RECORDS[0], budget }));
  rows.sort((a, b) => cdspAmountSortValue(a).localeCompare(cdspAmountSortValue(b)));
  assert.deepEqual(rows.map(r => r.budget), ["0.00", "0.01", "9.99", "10.00", "100.00", "999999999999.99"]);
  assert.notEqual(cdspAmountSortValue(CDSP_DEMO_RECORDS[0]), cdspAmountSortValue(rows[0]));
});
test("minimal input trims text, defaults provisionally to Proposed and preserves optional blanks", () => {
  const data = CDSP_FORM_SCHEMA.parse({ ...valid(), beneficiaryGroup: " Fictional Beneficiary " });
  assert.equal(data.beneficiaryGroup, "Fictional Beneficiary"); assert.equal(data.status, "Proposed");
  assert.equal(data.activity, ""); assert.equal(data.activityDate, ""); assert.equal(data.budget, "");
});
for (const activityDate of ["2026-02-29", "2024-02-30", "2026-13-01", "2026-00-10", "01/02/2026", "2026-01-01T00:00:00Z", "0000-01-01", "infinity"]) {
  test(`Date rejects invalid/non-date-only input: ${activityDate}`, () => {
    assert.equal(CDSP_FORM_SCHEMA.safeParse({ ...valid(), activityDate }).success, false);
  });
}
test("Date preserves leap dates and optional blanks without timezone or deadline policies", () => {
  const store = createCdspDemoStore([]);
  for (const activityDate of ["", "0001-01-01", "2024-02-29", "2099-12-31", "9999-12-31"]) {
    const saved = create(store, { ...valid(), activityDate, budget: "25.50" });
    assert.ok(saved.ok);
    const row = store.getSnapshot().at(-1)!;
    assert.equal(row.activityDate, activityDate || null); assert.equal(row.status, "Proposed");
    assert.equal(cdspFormDefaults(row).activityDate, activityDate);
  }
});
for (const status of CDSP_STATUSES) test(`accepts exact CDSP status ${status} independently of budget`, () => {
  assert.ok(CDSP_FORM_SCHEMA.safeParse({ ...valid(), status }).success);
});
for (const [name, value] of [["beneficiaryGroup", " "], ["status", "Applied"], ["status", "applied"], ["status", ""],
  ["activity", "x".repeat(241)], ["activityDate", "a\u0001b"], ["budget", "-1"], ["budget", "1e3"], ["budget", "1,000"],
  ["budget", "NaN"], ["budget", "Infinity"], ["budget", "1.001"], ["budget", "1000000000000"], ["budget", "01.00"]]) {
  test(`invalid ${name}: ${JSON.stringify(value)}`, () => assert.equal(CDSP_FORM_SCHEMA.safeParse({ ...valid(), [name]: value }).success, false));
}
test("zero and exact decimal strings survive creation, editing and optional-value round trips", () => {
  const store = createCdspDemoStore([]);
  const result = create(store, { ...valid(), budget: "999999999999.99", status: "Completed" });
  assert.ok(result.ok); if (!result.ok) return;
  assert.equal(store.getSnapshot()[0].budget, "999999999999.99");
  assert.equal(store.getSnapshot()[0].status, "Completed");
  assert.deepEqual(store.update(result.id, { ...valid(), budget: "0.00" }, full), { ok: true, id: result.id });
  assert.equal(store.getSnapshot()[0].budget, "0.00");
  store.update(result.id, valid(), full); assert.equal(store.getSnapshot()[0].budget, null);
  assert.equal(cdspFormDefaults(store.getSnapshot()[0]).budget, "");
});
test("strict payload rejects internal identities, provenance, TUPAD fields and permission flags", () => {
  for (const extra of [{ id: "forged" }, { actorId: "forged" }, { demonstration: false }, { sourceFile: "forged" }, { dailyWage: "1" }, { permissions: ["cdsp.create"] }, { budget: 5 }]) {
    assert.equal(CDSP_FORM_SCHEMA.safeParse({ ...valid(), ...extra }).success, false);
  }
});
test("duplicate submission UUID is rejected, identical beneficiary names are not globally unique", () => {
  const store = createCdspDemoStore([]), key = randomUUID();
  assert.equal(create(store, valid(), full, key).ok, true);
  assert.deepEqual(create(store, valid(), full, key.toUpperCase()), { ok: false, reason: "conflict" });
  assert.equal(create(store).ok, true); assert.equal(store.getSnapshot().length, 2);
  assert.deepEqual(create(store, valid(), full, "invalid"), { ok: false, reason: "invalid" });
  assert.equal(create(store, {}, full, randomUUID()).ok, false);
});
test("update addresses internal IDs and preserves original fixture objects", () => {
  const store = createCdspDemoStore(CDSP_DEMO_RECORDS);
  assert.deepEqual(store.update("demo-cdsp-2", { ...valid(), activity: "Fictional Changed Activity" }, full), { ok: true, id: "demo-cdsp-2" });
  assert.equal(store.getSnapshot()[1].activity, "Fictional Changed Activity");
  assert.equal(CDSP_DEMO_RECORDS[1].activity, "Fictional Activity B");
  assert.deepEqual(store.update("../demo-tupad-1", valid(), full), { ok: false, reason: "missing" });
  assert.equal(store.getSnapshot().length, 24);
});
test("store operations recheck demo capabilities and never notify or mutate on failed saves", () => {
  const store = createCdspDemoStore(CDSP_DEMO_RECORDS), original = store.getSnapshot(); let notifications = 0;
  const unsubscribe = store.subscribe(() => notifications++);
  for (const caps of [{ view: false, create: true, update: true }, { view: true, create: false, update: false }]) {
    assert.deepEqual(create(store, valid(), caps), { ok: false, reason: "forbidden" });
    assert.deepEqual(store.update("demo-cdsp-1", valid(), caps), { ok: false, reason: "forbidden" });
  }
  assert.equal(store.getSnapshot(), original); assert.equal(notifications, 0);
  create(store); assert.equal(notifications, 1); assert.ok(Object.isFrozen(store.getSnapshot()));
  assert.equal(store.getServerSnapshot(), original); unsubscribe(); create(store); assert.equal(notifications, 1);
});
test("store state is local, resettable and refuses invalid or non-demo initial rows", () => {
  const first = createCdspDemoStore(CDSP_DEMO_RECORDS), second = createCdspDemoStore(CDSP_DEMO_RECORDS);
  create(first); assert.equal(second.getSnapshot().length, 24);
  assert.equal(createCdspDemoStore(CDSP_DEMO_RECORDS).getSnapshot().length, 24);
  for (const row of [{ ...CDSP_DEMO_RECORDS[0], demonstration: false }, { ...CDSP_DEMO_RECORDS[0], budget: "invalid" }, { ...CDSP_DEMO_RECORDS[0], id: "demo-tupad-1" }]) assert.throws(() => createCdspDemoStore([row as never]));
  assert.throws(() => createCdspDemoStore([CDSP_DEMO_RECORDS[0], CDSP_DEMO_RECORDS[0]]));
});
test("safe detail lookup rejects nonexistent and cross-program identifiers", () => {
  assert.equal(findCdspDemoRecord(CDSP_DEMO_RECORDS, "demo-cdsp-1"), CDSP_DEMO_RECORDS[0]);
  for (const id of [null, {}, "../demo-cdsp-1", "demo-tupad-1", "demo-cdsp-01", "demo-cdsp-999"]) assert.equal(findCdspDemoRecord(CDSP_DEMO_RECORDS, id), null);
});
test("CDSP view/create/update grants are independent and operation grants never imply view", () => {
  const base = context("STAFF");
  assert.deepEqual(getCdspDemoCapabilities({ ...base, permissions: ["cdsp.view", "cdsp.create"] }), { view: true, create: true, update: false });
  assert.deepEqual(getCdspDemoCapabilities({ ...base, permissions: ["cdsp.view", "cdsp.update"] }), { view: true, create: false, update: true });
  assert.deepEqual(getCdspDemoCapabilities({ ...base, permissions: ["cdsp.create", "cdsp.update"] }), { view: false, create: false, update: false });
});
for (const { key } of SYSTEM_ROLES) test(`CDSP capabilities enforce actual grants and program scope: ${key}`, () => {
  const assigned = context(key), caps = getCdspDemoCapabilities(assigned);
  assert.equal(caps.view, true); assert.equal(caps.create, assigned.permissions.includes("cdsp.create"));
  assert.equal(caps.update, assigned.permissions.includes("cdsp.update"));
  assert.equal(getCdspDemoCapabilities(context(key, false)).view, key === "SUPER_ADMIN");
  assert.deepEqual(getCdspDemoCapabilities({ ...assigned, permissions: [] }), { view: false, create: false, update: false });
  assert.deepEqual(getCdspDemoCapabilities({ ...assigned, permissions: ["tupad.view", "tupad.create", "tupad.update"] }), { view: false, create: false, update: false });
  assert.deepEqual(getCdspDemoCapabilities({ ...assigned, profile: { ...assigned.profile, accountStatus: "DISABLED" as never } }), { view: false, create: false, update: false });
  if (key !== "SUPER_ADMIN") assert.equal(getCdspDemoCapabilities({ ...assigned, programs: ["TUPAD"] }).view, false);
});
test("budget never approves an activity or disburses funds; group names remain unsplit and non-unique", () => {
  const store = createCdspDemoStore([]), name = "Fictional Group / Demonstration Beneficiary";
  for (const budget of ["", "0", "0.00", "10.01", "999999999999.99"]) {
    const saved = create(store, { ...valid(), beneficiaryGroup: name, budget }); assert.ok(saved.ok); if (!saved.ok) continue;
    const row = store.getSnapshot().at(-1)!;
    assert.equal(row.beneficiaryGroup, name); assert.equal(row.budget, budget || null); assert.equal(row.status, "Proposed");
    assert.ok(store.update(saved.id, { ...valid(), beneficiaryGroup: name, budget: "50.00" }, full).ok);
    assert.equal(store.getSnapshot().at(-1)!.status, "Proposed");
  }
  assert.equal(store.getSnapshot().length, 5);
  for (const extra of [{ disbursed: true }, { approvedBy: randomUUID() }, { eligibilityVerified: true }, { beneficiaryType: "PERSON" }]) assert.equal(CDSP_FORM_SCHEMA.safeParse({ ...valid(), ...extra }).success, false);
});
test("CDSP live route guards records and never falls back to fictional demo rows", () => {
  const page = readFileSync("src/app/(workspace)/cdsp/page.tsx", "utf8");
  assert.match(page, /await requirePageAccess\("\/cdsp"\)/);
  assert.ok(page.indexOf("await requirePageAccess") < page.indexOf("return <CdspScheduleWorkspace"));
  assert.match(page, /createCdspPersistenceService/);
  assert.doesNotMatch(page, /CDSP_DEMO_RECORDS|CdspWorkspace/);
  const liveWorkspace = readFileSync("src/features/cdsp/cdsp-schedule-workspace.tsx", "utf8");
  assert.match(liveWorkspace, /archiveCdspActivity/);
  assert.match(liveWorkspace, /restoreCdspActivity/);
  assert.match(liveWorkspace, /DirectoryExport/);
  assert.doesNotMatch(liveWorkspace, /CDSP_DEMO_RECORDS/);
  for (const file of readdirSync("src/features/cdsp", { withFileTypes: true }).filter(entry => entry.isFile()).map(entry => entry.name)) {
    const source = readFileSync(`src/features/cdsp/${file}`, "utf8");
    assert.doesNotMatch(source, /\bfetch\s*\(|\b(?:localStorage|sessionStorage|indexedDB)\b|["']use server["']|from ["'](?:postgres|@\/db\/connection|@\/lib\/supabase)|features\/tupad/);
  }
});
