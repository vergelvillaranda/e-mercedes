import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { LIVELIHOOD_DEMO_RECORDS } from "../../src/features/livelihood/demo-data.server";
import { LIVELIHOOD_STATUSES, findLivelihoodDemoRecord, livelihoodSearchValues, livelihoodAmountSortValue } from "../../src/features/livelihood/demo-records";
import { LIVELIHOOD_FORM_SCHEMA, LIVELIHOOD_VALIDATION_MATRIX, createLivelihoodFormSchema, livelihoodFormDefaults } from "../../src/features/livelihood/form-validation";
import { createLivelihoodDemoStore } from "../../src/features/livelihood/demo-store";
import { getLivelihoodDemoCapabilities } from "../../src/features/livelihood/demo-capabilities";
import { filterRecords } from "../../src/lib/records/search";
import { DEFAULT_ROLE_PERMISSIONS, SYSTEM_ROLES } from "../../src/db/catalog";
import type { AuthorizationContext } from "../../src/lib/auth/types";

const full = { view: true, create: true, update: true };
const valid = () => ({ ...livelihoodFormDefaults(), applicantName: "Fictional Applicant" });
const create = (store: ReturnType<typeof createLivelihoodDemoStore>, input: unknown = valid(), capabilities = full, key: string = randomUUID()) => store.create(input, capabilities, key);
function context(role: AuthorizationContext["role"]["key"], assigned = true): AuthorizationContext {
  return { user: { id: "synthetic" }, profile: { id: "synthetic", username: "synthetic", fullName: "Fictional", roleId: "role", accountStatus: "ACTIVE" },
    role: { id: "role", name: role, key: role }, permissions: DEFAULT_ROLE_PERMISSIONS[role], programs: assigned ? ["LIVELIHOOD"] : [] };
}

test("Livelihood inventory contains only the five requested fields and exact PDF statuses", () => {
  assert.deepEqual(LIVELIHOOD_STATUSES, ["Pending", "Needs Review", "Approved", "Released"]);
  assert.deepEqual(LIVELIHOOD_VALIDATION_MATRIX.map(f => f.name), ["applicantName", "projectType", "assistanceAmount", "dateFiled", "status"]);
  assert.deepEqual(LIVELIHOOD_VALIDATION_MATRIX.filter(f => f.required).map(f => f.name), ["applicantName", "status"]);
  for (const field of LIVELIHOOD_VALIDATION_MATRIX) assert.equal(field.businessApproval, "pending owner approval");
  assert.ok(createLivelihoodFormSchema({ applicantName: false }).safeParse({ ...valid(), applicantName: "" }).success);
});
test("fixtures are fictional, immutable, uniquely identified and cover all statuses", () => {
  assert.equal(LIVELIHOOD_DEMO_RECORDS.length, 24);
  assert.equal(new Set(LIVELIHOOD_DEMO_RECORDS.map(r => r.id)).size, 24);
  for (const row of LIVELIHOOD_DEMO_RECORDS) {
    assert.equal(row.demonstration, true); assert.ok(Object.isFrozen(row));
    assert.match(row.applicantName, /^Demonstration Applicant/);
    assert.deepEqual(Object.keys(row).sort(), ["id", "demonstration", "applicantName", "projectType", "dateFiled", "assistanceAmount", "status"].sort());
    assert.ok(LIVELIHOOD_FORM_SCHEMA.safeParse(livelihoodFormDefaults(row)).success);
  }
  assert.equal(new Set(LIVELIHOOD_DEMO_RECORDS.map(r => r.status)).size, 4);
});
for (const query of ["applicant 24", "project type c", "2026-02-15", "9.99", "approved"]) {
  test(`search matches authorized Livelihood field: ${query}`, () => assert.ok(filterRecords(LIVELIHOOD_DEMO_RECORDS, query, livelihoodSearchValues).length > 0));
}
test("search normalizes Unicode and combines status filtering without raw-property searching", () => {
  assert.equal(filterRecords(LIVELIHOOD_DEMO_RECORDS, " ＡＰＰＬＩＣＡＮＴ ２４ ", livelihoodSearchValues).length, 1);
  assert.equal(filterRecords(LIVELIHOOD_DEMO_RECORDS, "2026-02-15", livelihoodSearchValues, r => r.status === "Pending").length, 3);
  assert.equal(filterRecords(LIVELIHOOD_DEMO_RECORDS, "demo-livelihood-1", livelihoodSearchValues).length, 0);
  assert.equal(filterRecords(LIVELIHOOD_DEMO_RECORDS, ".*", livelihoodSearchValues).length, 0);
});
test("assistanceAmount sorts as exact decimals, not lexicographically or through floating point", () => {
  const amounts = ["100.00", "9.99", "10.00", "0.00", "999999999999.99", "0.01"];
  const rows = amounts.map(assistanceAmount => ({ ...LIVELIHOOD_DEMO_RECORDS[0], assistanceAmount }));
  rows.sort((a, b) => livelihoodAmountSortValue(a).localeCompare(livelihoodAmountSortValue(b)));
  assert.deepEqual(rows.map(r => r.assistanceAmount), ["0.00", "0.01", "9.99", "10.00", "100.00", "999999999999.99"]);
  assert.notEqual(livelihoodAmountSortValue(LIVELIHOOD_DEMO_RECORDS[0]), livelihoodAmountSortValue(rows[0]));
});
test("minimal input trims text, defaults provisionally to Pending and preserves optional blanks", () => {
  const data = LIVELIHOOD_FORM_SCHEMA.parse({ ...valid(), applicantName: " Fictional Applicant " });
  assert.equal(data.applicantName, "Fictional Applicant"); assert.equal(data.status, "Pending");
  assert.equal(data.projectType, ""); assert.equal(data.dateFiled, ""); assert.equal(data.assistanceAmount, "");
});
for (const dateFiled of ["2026-02-29", "2024-02-30", "2026-13-01", "2026-00-10", "01/02/2026", "2026-01-01T00:00:00Z", "0000-01-01", "infinity"]) {
  test(`Date Filed rejects invalid/non-date-only input: ${dateFiled}`, () => {
    assert.equal(LIVELIHOOD_FORM_SCHEMA.safeParse({ ...valid(), dateFiled }).success, false);
  });
}
test("Date Filed preserves leap dates and optional blanks without timezone or deadline policies", () => {
  const store = createLivelihoodDemoStore([]);
  for (const dateFiled of ["", "0001-01-01", "2024-02-29", "2099-12-31", "9999-12-31"]) {
    const saved = create(store, { ...valid(), dateFiled, assistanceAmount: "25.50" });
    assert.ok(saved.ok);
    const row = store.getSnapshot().at(-1)!;
    assert.equal(row.dateFiled, dateFiled || null); assert.equal(row.status, "Pending");
    assert.equal(livelihoodFormDefaults(row).dateFiled, dateFiled);
  }
});
for (const status of LIVELIHOOD_STATUSES) test(`accepts exact Livelihood status ${status} independently of assistanceAmount`, () => {
  assert.ok(LIVELIHOOD_FORM_SCHEMA.safeParse({ ...valid(), status }).success);
});
for (const [name, value] of [["applicantName", " "], ["status", "Applied"], ["status", "applied"], ["status", ""],
  ["projectType", "x".repeat(241)], ["dateFiled", "a\u0001b"], ["assistanceAmount", "-1"], ["assistanceAmount", "1e3"], ["assistanceAmount", "1,000"],
  ["assistanceAmount", "NaN"], ["assistanceAmount", "Infinity"], ["assistanceAmount", "1.001"], ["assistanceAmount", "1000000000000"], ["assistanceAmount", "01.00"]]) {
  test(`invalid ${name}: ${JSON.stringify(value)}`, () => assert.equal(LIVELIHOOD_FORM_SCHEMA.safeParse({ ...valid(), [name]: value }).success, false));
}
test("zero and exact decimal strings survive creation, editing and optional-value round trips", () => {
  const store = createLivelihoodDemoStore([]);
  const result = create(store, { ...valid(), assistanceAmount: "999999999999.99", status: "Released" });
  assert.ok(result.ok); if (!result.ok) return;
  assert.equal(store.getSnapshot()[0].assistanceAmount, "999999999999.99");
  assert.equal(store.getSnapshot()[0].status, "Released");
  assert.deepEqual(store.update(result.id, { ...valid(), assistanceAmount: "0.00" }, full), { ok: true, id: result.id });
  assert.equal(store.getSnapshot()[0].assistanceAmount, "0.00");
  store.update(result.id, valid(), full); assert.equal(store.getSnapshot()[0].assistanceAmount, null);
  assert.equal(livelihoodFormDefaults(store.getSnapshot()[0]).assistanceAmount, "");
});
test("strict payload rejects internal identities, provenance, TUPAD fields and permission flags", () => {
  for (const extra of [{ id: "forged" }, { actorId: "forged" }, { demonstration: false }, { sourceFile: "forged" }, { dailyWage: "1" }, { permissions: ["livelihood.create"] }, { assistanceAmount: 5 }]) {
    assert.equal(LIVELIHOOD_FORM_SCHEMA.safeParse({ ...valid(), ...extra }).success, false);
  }
});
test("duplicate submission UUID is rejected, identical applicant names are not globally unique", () => {
  const store = createLivelihoodDemoStore([]), key = randomUUID();
  assert.equal(create(store, valid(), full, key).ok, true);
  assert.deepEqual(create(store, valid(), full, key.toUpperCase()), { ok: false, reason: "conflict" });
  assert.equal(create(store).ok, true); assert.equal(store.getSnapshot().length, 2);
  assert.deepEqual(create(store, valid(), full, "invalid"), { ok: false, reason: "invalid" });
  assert.equal(create(store, {}, full, randomUUID()).ok, false);
});
test("update addresses internal IDs and preserves original fixture objects", () => {
  const store = createLivelihoodDemoStore(LIVELIHOOD_DEMO_RECORDS);
  assert.deepEqual(store.update("demo-livelihood-2", { ...valid(), projectType: "Fictional Changed Project Type" }, full), { ok: true, id: "demo-livelihood-2" });
  assert.equal(store.getSnapshot()[1].projectType, "Fictional Changed Project Type");
  assert.equal(LIVELIHOOD_DEMO_RECORDS[1].projectType, "Fictional Project Type B");
  assert.deepEqual(store.update("../demo-tupad-1", valid(), full), { ok: false, reason: "missing" });
  assert.equal(store.getSnapshot().length, 24);
});
test("store operations recheck demo capabilities and never notify or mutate on failed saves", () => {
  const store = createLivelihoodDemoStore(LIVELIHOOD_DEMO_RECORDS), original = store.getSnapshot(); let notifications = 0;
  const unsubscribe = store.subscribe(() => notifications++);
  for (const caps of [{ view: false, create: true, update: true }, { view: true, create: false, update: false }]) {
    assert.deepEqual(create(store, valid(), caps), { ok: false, reason: "forbidden" });
    assert.deepEqual(store.update("demo-livelihood-1", valid(), caps), { ok: false, reason: "forbidden" });
  }
  assert.equal(store.getSnapshot(), original); assert.equal(notifications, 0);
  create(store); assert.equal(notifications, 1); assert.ok(Object.isFrozen(store.getSnapshot()));
  assert.equal(store.getServerSnapshot(), original); unsubscribe(); create(store); assert.equal(notifications, 1);
});
test("store state is local, resettable and refuses invalid or non-demo initial rows", () => {
  const first = createLivelihoodDemoStore(LIVELIHOOD_DEMO_RECORDS), second = createLivelihoodDemoStore(LIVELIHOOD_DEMO_RECORDS);
  create(first); assert.equal(second.getSnapshot().length, 24);
  assert.equal(createLivelihoodDemoStore(LIVELIHOOD_DEMO_RECORDS).getSnapshot().length, 24);
  for (const row of [{ ...LIVELIHOOD_DEMO_RECORDS[0], demonstration: false }, { ...LIVELIHOOD_DEMO_RECORDS[0], assistanceAmount: "invalid" }, { ...LIVELIHOOD_DEMO_RECORDS[0], id: "demo-tupad-1" }]) assert.throws(() => createLivelihoodDemoStore([row as never]));
  assert.throws(() => createLivelihoodDemoStore([LIVELIHOOD_DEMO_RECORDS[0], LIVELIHOOD_DEMO_RECORDS[0]]));
});
test("safe detail lookup rejects nonexistent and cross-program identifiers", () => {
  assert.equal(findLivelihoodDemoRecord(LIVELIHOOD_DEMO_RECORDS, "demo-livelihood-1"), LIVELIHOOD_DEMO_RECORDS[0]);
  for (const id of [null, {}, "../demo-livelihood-1", "demo-tupad-1", "demo-livelihood-01", "demo-livelihood-999"]) assert.equal(findLivelihoodDemoRecord(LIVELIHOOD_DEMO_RECORDS, id), null);
});
test("Livelihood view/create/update grants are independent and operation grants never imply view", () => {
  const base = context("STAFF");
  assert.deepEqual(getLivelihoodDemoCapabilities({ ...base, permissions: ["livelihood.view", "livelihood.create"] }), { view: true, create: true, update: false });
  assert.deepEqual(getLivelihoodDemoCapabilities({ ...base, permissions: ["livelihood.view", "livelihood.update"] }), { view: true, create: false, update: true });
  assert.deepEqual(getLivelihoodDemoCapabilities({ ...base, permissions: ["livelihood.create", "livelihood.update"] }), { view: false, create: false, update: false });
});
for (const { key } of SYSTEM_ROLES) test(`Livelihood capabilities enforce actual grants and program scope: ${key}`, () => {
  const assigned = context(key), caps = getLivelihoodDemoCapabilities(assigned);
  assert.equal(caps.view, true); assert.equal(caps.create, assigned.permissions.includes("livelihood.create"));
  assert.equal(caps.update, assigned.permissions.includes("livelihood.update"));
  assert.equal(getLivelihoodDemoCapabilities(context(key, false)).view, key === "SUPER_ADMIN");
  assert.deepEqual(getLivelihoodDemoCapabilities({ ...assigned, permissions: [] }), { view: false, create: false, update: false });
  assert.deepEqual(getLivelihoodDemoCapabilities({ ...assigned, permissions: ["tupad.view", "tupad.create", "tupad.update"] }), { view: false, create: false, update: false });
  assert.deepEqual(getLivelihoodDemoCapabilities({ ...assigned, profile: { ...assigned.profile, accountStatus: "DISABLED" as never } }), { view: false, create: false, update: false });
  if (key !== "SUPER_ADMIN") assert.equal(getLivelihoodDemoCapabilities({ ...assigned, programs: ["TUPAD"] }).view, false);
});
test("Livelihood leaf guard precedes serialization and the demo surface has no network/storage/write endpoint", () => {
  const page = readFileSync("src/app/(workspace)/programs/livelihood/page.tsx", "utf8");
  assert.match(page, /await requirePageAccess\("\/programs\/livelihood"\)/);
  assert.ok(page.indexOf("await requirePageAccess") < page.indexOf("return <LivelihoodWorkspace"));
  for (const file of readdirSync("src/features/livelihood", { withFileTypes: true }).filter(entry => entry.isFile()).map(entry => entry.name)) {
    const source = readFileSync(`src/features/livelihood/${file}`, "utf8");
    assert.doesNotMatch(source, /\bfetch\s*\(|\b(?:localStorage|sessionStorage|indexedDB)\b|["']use server["']|from ["'](?:postgres|@\/db\/connection|@\/lib\/supabase)|features\/tupad/);
  }
});
