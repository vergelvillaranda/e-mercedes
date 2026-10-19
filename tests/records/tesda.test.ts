import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { TESDA_DEMO_RECORDS } from "../../src/features/tesda/demo-data.server";
import { TESDA_STATUSES, findTesdaDemoRecord, tesdaSearchValues } from "../../src/features/tesda/demo-records";
import { TESDA_FORM_SCHEMA, TESDA_VALIDATION_MATRIX, createTesdaFormSchema, tesdaFormDefaults } from "../../src/features/tesda/form-validation";
import { createTesdaDemoStore } from "../../src/features/tesda/demo-store";
import { getTesdaDemoCapabilities } from "../../src/features/tesda/demo-capabilities";
import { filterRecords } from "../../src/lib/records/search";
import { DEFAULT_ROLE_PERMISSIONS, SYSTEM_ROLES } from "../../src/db/catalog";
import type { AuthorizationContext } from "../../src/lib/auth/types";

const full = { view: true, create: true, update: true };
const valid = () => ({ ...tesdaFormDefaults(), traineeName: "Fictional Trainee" });
function context(role: AuthorizationContext["role"]["key"], assigned = true): AuthorizationContext {
  return { user: { id: "synthetic" }, profile: { id: "synthetic", username: "synthetic", fullName: "Fictional", roleId: "role", accountStatus: "ACTIVE" },
    role: { id: "role", name: role, key: role }, permissions: DEFAULT_ROLE_PERMISSIONS[role], programs: assigned ? ["TESDA"] : [] };
}
test("TESDA contains exactly the five PDF fields and statuses, with provisional requiredness", () => {
  assert.deepEqual(TESDA_STATUSES, ["Enrolled", "Ongoing", "Completed", "Certified"]);
  assert.deepEqual(TESDA_VALIDATION_MATRIX.map(f => f.name), ["traineeName", "course", "trainingProvider", "schedule", "status"]);
  assert.deepEqual(TESDA_VALIDATION_MATRIX.filter(f => f.required).map(f => f.name), ["traineeName", "status"]);
  for (const f of TESDA_VALIDATION_MATRIX) assert.equal(f.businessApproval, "pending owner approval");
  assert.ok(createTesdaFormSchema({ traineeName: false }).safeParse({ ...valid(), traineeName: "" }).success);
});
test("TESDA fixtures are immutable, fictional, isolated from client bundles and cover every status", () => {
  assert.equal(TESDA_DEMO_RECORDS.length, 24); assert.equal(new Set(TESDA_DEMO_RECORDS.map(r => r.id)).size, 24);
  assert.equal(new Set(TESDA_DEMO_RECORDS.map(r => r.status)).size, 4);
  for (const r of TESDA_DEMO_RECORDS) {
    assert.ok(Object.isFrozen(r)); assert.equal(r.demonstration, true); assert.match(r.traineeName, /^Demonstration Trainee/);
    assert.ok(TESDA_FORM_SCHEMA.safeParse(tesdaFormDefaults(r)).success);
    if (r.schedule !== null) assert.match(r.schedule, /^DEMO-SCHEDULE-/);
    assert.deepEqual(Object.keys(r).sort(), ["id", "demonstration", "traineeName", "course", "trainingProvider", "schedule", "status"].sort());
  }
});
for (const term of ["trainee 24", "course c", "provider b", "DEMO-SCHEDULE-0024", "ongoing"]) {
  test(`TESDA authorized visible-field search: ${term}`, () => assert.ok(filterRecords(TESDA_DEMO_RECORDS, term, tesdaSearchValues).length));
}
test("TESDA search normalizes Unicode, combines status and never searches hidden identifiers", () => {
  assert.equal(filterRecords(TESDA_DEMO_RECORDS, "ＴＲＡＩＮＥＥ ２４", tesdaSearchValues).length, 1);
  assert.equal(filterRecords(TESDA_DEMO_RECORDS, "provider b", tesdaSearchValues, r => r.status === "Enrolled").length, 3);
  for (const term of ["demo-tesda-1", ".*", "' OR 1=1 --"]) assert.equal(filterRecords(TESDA_DEMO_RECORDS, term, tesdaSearchValues).length, 0);
});
test("TESDA optional blanks stay missing and defaults do not imply verification", () => {
  const data = TESDA_FORM_SCHEMA.parse({ ...valid(), traineeName: " Fictional Trainee " });
  assert.equal(data.traineeName, "Fictional Trainee"); assert.equal(data.status, "Enrolled");
  for (const field of ["course", "trainingProvider", "schedule"]) assert.equal(data[field], "");
});
for (const status of TESDA_STATUSES) test(`TESDA permits exact status ${status} without other required fields`, () => {
  assert.ok(TESDA_FORM_SCHEMA.safeParse({ ...valid(), status }).success);
});
for (const [field, value] of [["traineeName", " "], ["status", "Pending"], ["status", "pre-departure"], ["status", ""],
  ["course", "x".repeat(241)], ["trainingProvider", "x".repeat(241)], ["traineeName", "x\u0001y"],
  ["schedule", "x".repeat(241)], ["schedule", "x\ny"], ["schedule", "x\ty"], ["schedule", "x\u2028y"], ["trainingProvider", "x\u007fy"]]) {
  test(`TESDA rejects invalid ${field}: ${JSON.stringify(value)}`, () => assert.equal(TESDA_FORM_SCHEMA.safeParse({ ...valid(), [field]: value }).success, false));
}
for (const schedule of ["Dates to be confirmed", "09:00–12:00 · provisional", "2026-11 (tentative)", "Morning / afternoon", "Weekends, subject to approval", "No schedule confirmed", "x".repeat(240)]) {
  test(`TESDA Schedule is bounded TEXT, preserving format: ${schedule}`, () => {
    const store = createTesdaDemoStore([]), saved = store.create({ ...valid(), schedule }, full, randomUUID());
    assert.ok(saved.ok); assert.equal(store.getSnapshot()[0].schedule, schedule);
    assert.equal(tesdaFormDefaults(store.getSnapshot()[0]).schedule, schedule);
    assert.equal(store.getSnapshot()[0].status, "Enrolled");
  });
}
test("TESDA strict payloads reject forged identity, permissions, provenance and unrelated program fields", () => {
  for (const extra of [{ id: randomUUID() }, { actorId: randomUUID() }, { role: "SUPER_ADMIN" }, { permissions: ["tesda.create"] },
    { demonstration: false }, { certificateNumber: "FORGED" }, { attendanceDays: 99 }, { certificationAuthority: "FORGED" }, { sourceFile: "FORGED" }, { dailyWage: "1" }, { assistanceAmount: "1" }, { schedule: 123 }, { schedule: new Date("2026-01-01") }]) {
    assert.equal(TESDA_FORM_SCHEMA.safeParse({ ...valid(), ...extra }).success, false);
  }
});
test("TESDA technical submission replay fails without globally merging trainee names", () => {
  const store = createTesdaDemoStore([]), key = randomUUID();
  assert.ok(store.create(valid(), full, key).ok);
  assert.deepEqual(store.create(valid(), full, key.toUpperCase()), { ok: false, reason: "conflict" });
  assert.ok(store.create(valid(), full, randomUUID()).ok); assert.equal(store.getSnapshot().length, 2);
  assert.equal(store.create(valid(), full, "bad").ok, false);
});
test("TESDA edits preserve immutable fixture objects and support clearing optional fields", () => {
  const store = createTesdaDemoStore(TESDA_DEMO_RECORDS);
  assert.deepEqual(store.update("demo-tesda-2", { ...valid(), schedule: "Dates to be confirmed", status: "Completed" }, full), { ok: true, id: "demo-tesda-2" });
  assert.equal(store.getSnapshot()[1].schedule, "Dates to be confirmed"); assert.equal(TESDA_DEMO_RECORDS[1].schedule, "DEMO-SCHEDULE-0002");
  assert.equal(store.getSnapshot()[1].status, "Completed");
  assert.ok(store.update("demo-tesda-2", valid(), full).ok); assert.equal(store.getSnapshot()[1].schedule, null);
  assert.deepEqual(store.update("demo-spes-1", valid(), full), { ok: false, reason: "missing" });
});
test("TESDA memory store is per-workspace, resettable and rejects invalid fixtures", () => {
  const first = createTesdaDemoStore(TESDA_DEMO_RECORDS), second = createTesdaDemoStore(TESDA_DEMO_RECORDS);
  first.create(valid(), full, randomUUID()); assert.equal(second.getSnapshot().length, 24);
  assert.equal(createTesdaDemoStore(TESDA_DEMO_RECORDS).getSnapshot().length, 24);
  for (const row of [{ ...TESDA_DEMO_RECORDS[0], demonstration: false }, { ...TESDA_DEMO_RECORDS[0], id: "demo-tupad-1" }, { ...TESDA_DEMO_RECORDS[0], status: "Paid" }]) assert.throws(() => createTesdaDemoStore([row as never]));
  assert.throws(() => createTesdaDemoStore([TESDA_DEMO_RECORDS[0], TESDA_DEMO_RECORDS[0]]));
});
test("TESDA failed operations never publish changed state and permitted saves notify once", () => {
  const store = createTesdaDemoStore(TESDA_DEMO_RECORDS), original = store.getSnapshot(); let count = 0;
  const unsubscribe = store.subscribe(() => count++);
  for (const caps of [{ view: false, create: true, update: true }, { view: true, create: false, update: false }]) {
    assert.deepEqual(store.create(valid(), caps, randomUUID()), { ok: false, reason: "forbidden" });
    assert.deepEqual(store.update("demo-tesda-1", valid(), caps), { ok: false, reason: "forbidden" });
  }
  assert.equal(store.getSnapshot(), original); assert.equal(count, 0);
  store.create(valid(), full, randomUUID()); assert.equal(count, 1); assert.equal(store.getServerSnapshot(), original);
  unsubscribe(); store.create(valid(), full, randomUUID()); assert.equal(count, 1);
});
test("TESDA safe detail lookup rejects malformed, missing and cross-program IDs", () => {
  assert.equal(findTesdaDemoRecord(TESDA_DEMO_RECORDS, "demo-tesda-1"), TESDA_DEMO_RECORDS[0]);
  for (const id of [null, {}, "../demo-tesda-1", "demo-tesda-01", "demo-tesda-999", "demo-spes-1", "demo-livelihood-1"]) assert.equal(findTesdaDemoRecord(TESDA_DEMO_RECORDS, id), null);
});
for (const { key } of SYSTEM_ROLES) test(`TESDA actual permissions and program boundaries: ${key}`, () => {
  const assigned = context(key), caps = getTesdaDemoCapabilities(assigned);
  assert.equal(caps.view, true); assert.equal(caps.create, assigned.permissions.includes("tesda.create"));
  assert.equal(caps.update, assigned.permissions.includes("tesda.update"));
  assert.equal(getTesdaDemoCapabilities(context(key, false)).view, key === "SUPER_ADMIN");
  for (const permissions of [[], ["spes.view", "spes.create"], ["tesda.create", "tesda.update"]]) assert.deepEqual(getTesdaDemoCapabilities({ ...assigned, permissions: permissions as AuthorizationContext["permissions"] }), { view: false, create: false, update: false });
  assert.deepEqual(getTesdaDemoCapabilities({ ...assigned, profile: { ...assigned.profile, accountStatus: "DISABLED" as never } }), { view: false, create: false, update: false });
  for (const program of ["TUPAD", "SPES", "LIVELIHOOD", "OFW"] as const) if (key !== "SUPER_ADMIN") assert.equal(getTesdaDemoCapabilities({ ...assigned, programs: [program] }).view, false);
});
test("TESDA leaf authorization precedes serialization and synthetic UI never imports persistence", () => {
  const page = readFileSync("src/app/(workspace)/programs/tesda/page.tsx", "utf8");
  assert.match(page, /await requirePageAccess\("\/programs\/tesda"\)/);
  assert.ok(page.indexOf("await requirePageAccess") < page.indexOf("return <TesdaWorkspace"));
  for (const file of readdirSync("src/features/tesda", { withFileTypes: true }).filter(f => f.isFile())) {
    assert.doesNotMatch(readFileSync(`src/features/tesda/${file.name}`, "utf8"), /\bfetch\s*\(|\b(?:localStorage|sessionStorage|indexedDB)\b|["']use server["']|from ["'](?:postgres|@\/db\/connection|@\/lib\/supabase)|features\/(?:tupad|spes|livelihood)/);
  }
});
