import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { OFW_DEMO_RECORDS } from "../../src/features/ofw/demo-data.server";
import { OFW_STATUSES, findOfwDemoRecord, ofwSearchValues } from "../../src/features/ofw/demo-records";
import { OFW_FORM_SCHEMA, OFW_VALIDATION_MATRIX, createOfwFormSchema, ofwFormDefaults } from "../../src/features/ofw/form-validation";
import { createOfwDemoStore } from "../../src/features/ofw/demo-store";
import { getOfwDemoCapabilities } from "../../src/features/ofw/demo-capabilities";
import { filterRecords } from "../../src/lib/records/search";
import { DEFAULT_ROLE_PERMISSIONS, SYSTEM_ROLES } from "../../src/db/catalog";
import type { AuthorizationContext } from "../../src/lib/auth/types";

const full = { view: true, create: true, update: true };
const valid = () => ({ ...ofwFormDefaults(), applicantName: "Fictional Applicant" });
function context(role: AuthorizationContext["role"]["key"], assigned = true): AuthorizationContext {
  return { user: { id: "synthetic" }, profile: { id: "synthetic", username: "synthetic", fullName: "Fictional", roleId: "role", accountStatus: "ACTIVE" },
    role: { id: "role", name: role, key: role }, permissions: DEFAULT_ROLE_PERMISSIONS[role], programs: assigned ? ["OFW"] : [] };
}
test("OFW contains exactly the five PDF fields and statuses, with provisional requiredness", () => {
  assert.deepEqual(OFW_STATUSES, ["Pre-departure", "Documentation", "Deployed", "Returned"]);
  assert.deepEqual(OFW_VALIDATION_MATRIX.map(f => f.name), ["applicantName", "destinationCountry", "recruitmentAgency", "contact", "status"]);
  assert.deepEqual(OFW_VALIDATION_MATRIX.filter(f => f.required).map(f => f.name), ["applicantName", "status"]);
  for (const f of OFW_VALIDATION_MATRIX) assert.equal(f.businessApproval, "pending owner approval");
  assert.ok(createOfwFormSchema({ applicantName: false }).safeParse({ ...valid(), applicantName: "" }).success);
});
test("OFW fixtures are immutable, fictional, isolated from client bundles and cover every status", () => {
  assert.equal(OFW_DEMO_RECORDS.length, 24); assert.equal(new Set(OFW_DEMO_RECORDS.map(r => r.id)).size, 24);
  assert.equal(new Set(OFW_DEMO_RECORDS.map(r => r.status)).size, 4);
  for (const r of OFW_DEMO_RECORDS) {
    assert.ok(Object.isFrozen(r)); assert.equal(r.demonstration, true); assert.match(r.applicantName, /^Demonstration Applicant/);
    assert.ok(OFW_FORM_SCHEMA.safeParse(ofwFormDefaults(r)).success);
    if (r.contact !== null) assert.match(r.contact, /^DEMO-CONTACT-/);
    assert.deepEqual(Object.keys(r).sort(), ["id", "demonstration", "applicantName", "destinationCountry", "recruitmentAgency", "contact", "status"].sort());
  }
});
for (const term of ["applicant 24", "destination country c", "agency b", "DEMO-CONTACT-0024", "documentation"]) {
  test(`OFW authorized visible-field search: ${term}`, () => assert.ok(filterRecords(OFW_DEMO_RECORDS, term, ofwSearchValues).length));
}
test("OFW search normalizes Unicode, combines status and never searches hidden identifiers", () => {
  assert.equal(filterRecords(OFW_DEMO_RECORDS, "ＡＰＰＬＩＣＡＮＴ ２４", ofwSearchValues).length, 1);
  assert.equal(filterRecords(OFW_DEMO_RECORDS, "agency b", ofwSearchValues, r => r.status === "Pre-departure").length, 3);
  for (const term of ["demo-ofw-1", ".*", "' OR 1=1 --"]) assert.equal(filterRecords(OFW_DEMO_RECORDS, term, ofwSearchValues).length, 0);
});
test("OFW optional blanks stay missing and defaults do not imply verification", () => {
  const data = OFW_FORM_SCHEMA.parse({ ...valid(), applicantName: " Fictional Applicant " });
  assert.equal(data.applicantName, "Fictional Applicant"); assert.equal(data.status, "Pre-departure");
  for (const field of ["destinationCountry", "recruitmentAgency", "contact"]) assert.equal(data[field], "");
});
for (const status of OFW_STATUSES) test(`OFW permits exact status ${status} without other required fields`, () => {
  assert.ok(OFW_FORM_SCHEMA.safeParse({ ...valid(), status }).success);
});
for (const [field, value] of [["applicantName", " "], ["status", "Pending"], ["status", "pre-departure"], ["status", ""],
  ["destinationCountry", "x".repeat(241)], ["recruitmentAgency", "x".repeat(241)], ["applicantName", "x\u0001y"],
  ["contact", "x".repeat(81)], ["contact", "x\ny"], ["contact", "x\ty"], ["contact", "x\u2028y"], ["recruitmentAgency", "x\u007fy"]]) {
  test(`OFW rejects invalid ${field}: ${JSON.stringify(value)}`, () => assert.equal(OFW_FORM_SCHEMA.safeParse({ ...valid(), [field]: value }).success, false));
}
for (const contact of ["000-DEMO-000", "+0 (000) 000-0000 ext 01", "contact@example.invalid", "0000123", "0", "1.001", "x".repeat(80)]) {
  test(`OFW Contact is bounded TEXT, preserving format: ${contact}`, () => {
    const store = createOfwDemoStore([]), saved = store.create({ ...valid(), contact }, full, randomUUID());
    assert.ok(saved.ok); assert.equal(store.getSnapshot()[0].contact, contact);
    assert.equal(ofwFormDefaults(store.getSnapshot()[0]).contact, contact);
    assert.equal(store.getSnapshot()[0].status, "Pre-departure");
  });
}
test("OFW strict payloads reject forged identity, permissions, provenance and unrelated program fields", () => {
  for (const extra of [{ id: randomUUID() }, { actorId: randomUUID() }, { role: "SUPER_ADMIN" }, { permissions: ["ofw.create"] },
    { demonstration: false }, { passportNumber: "FORGED" }, { sourceFile: "FORGED" }, { dailyWage: "1" }, { assistanceAmount: "1" }, { contact: 123 }]) {
    assert.equal(OFW_FORM_SCHEMA.safeParse({ ...valid(), ...extra }).success, false);
  }
});
test("OFW technical submission replay fails without globally merging applicant names", () => {
  const store = createOfwDemoStore([]), key = randomUUID();
  assert.ok(store.create(valid(), full, key).ok);
  assert.deepEqual(store.create(valid(), full, key.toUpperCase()), { ok: false, reason: "conflict" });
  assert.ok(store.create(valid(), full, randomUUID()).ok); assert.equal(store.getSnapshot().length, 2);
  assert.equal(store.create(valid(), full, "bad").ok, false);
});
test("OFW edits preserve immutable fixture objects and support clearing optional fields", () => {
  const store = createOfwDemoStore(OFW_DEMO_RECORDS);
  assert.deepEqual(store.update("demo-ofw-2", { ...valid(), contact: "contact@example.invalid", status: "Returned" }, full), { ok: true, id: "demo-ofw-2" });
  assert.equal(store.getSnapshot()[1].contact, "contact@example.invalid"); assert.equal(OFW_DEMO_RECORDS[1].contact, "DEMO-CONTACT-0002");
  assert.ok(store.update("demo-ofw-2", valid(), full).ok); assert.equal(store.getSnapshot()[1].contact, null);
  assert.deepEqual(store.update("demo-spes-1", valid(), full), { ok: false, reason: "missing" });
});
test("OFW memory store is per-workspace, resettable and rejects invalid fixtures", () => {
  const first = createOfwDemoStore(OFW_DEMO_RECORDS), second = createOfwDemoStore(OFW_DEMO_RECORDS);
  first.create(valid(), full, randomUUID()); assert.equal(second.getSnapshot().length, 24);
  assert.equal(createOfwDemoStore(OFW_DEMO_RECORDS).getSnapshot().length, 24);
  for (const row of [{ ...OFW_DEMO_RECORDS[0], demonstration: false }, { ...OFW_DEMO_RECORDS[0], id: "demo-tupad-1" }, { ...OFW_DEMO_RECORDS[0], status: "Paid" }]) assert.throws(() => createOfwDemoStore([row as never]));
  assert.throws(() => createOfwDemoStore([OFW_DEMO_RECORDS[0], OFW_DEMO_RECORDS[0]]));
});
test("OFW failed operations never publish changed state and permitted saves notify once", () => {
  const store = createOfwDemoStore(OFW_DEMO_RECORDS), original = store.getSnapshot(); let count = 0;
  const unsubscribe = store.subscribe(() => count++);
  for (const caps of [{ view: false, create: true, update: true }, { view: true, create: false, update: false }]) {
    assert.deepEqual(store.create(valid(), caps, randomUUID()), { ok: false, reason: "forbidden" });
    assert.deepEqual(store.update("demo-ofw-1", valid(), caps), { ok: false, reason: "forbidden" });
  }
  assert.equal(store.getSnapshot(), original); assert.equal(count, 0);
  store.create(valid(), full, randomUUID()); assert.equal(count, 1); assert.equal(store.getServerSnapshot(), original);
  unsubscribe(); store.create(valid(), full, randomUUID()); assert.equal(count, 1);
});
test("OFW safe detail lookup rejects malformed, missing and cross-program IDs", () => {
  assert.equal(findOfwDemoRecord(OFW_DEMO_RECORDS, "demo-ofw-1"), OFW_DEMO_RECORDS[0]);
  for (const id of [null, {}, "../demo-ofw-1", "demo-ofw-01", "demo-ofw-999", "demo-spes-1", "demo-livelihood-1"]) assert.equal(findOfwDemoRecord(OFW_DEMO_RECORDS, id), null);
});
for (const { key } of SYSTEM_ROLES) test(`OFW actual permissions and program boundaries: ${key}`, () => {
  const assigned = context(key), caps = getOfwDemoCapabilities(assigned);
  assert.equal(caps.view, true); assert.equal(caps.create, assigned.permissions.includes("ofw.create"));
  assert.equal(caps.update, assigned.permissions.includes("ofw.update"));
  assert.equal(getOfwDemoCapabilities(context(key, false)).view, key === "SUPER_ADMIN");
  for (const permissions of [[], ["spes.view", "spes.create"], ["ofw.create", "ofw.update"]]) assert.deepEqual(getOfwDemoCapabilities({ ...assigned, permissions: permissions as AuthorizationContext["permissions"] }), { view: false, create: false, update: false });
  assert.deepEqual(getOfwDemoCapabilities({ ...assigned, profile: { ...assigned.profile, accountStatus: "DISABLED" as never } }), { view: false, create: false, update: false });
  for (const program of ["TUPAD", "SPES", "LIVELIHOOD"] as const) if (key !== "SUPER_ADMIN") assert.equal(getOfwDemoCapabilities({ ...assigned, programs: [program] }).view, false);
});
test("OFW leaf authorization precedes serialization and synthetic UI never imports persistence", () => {
  const page = readFileSync("src/app/(workspace)/programs/ofw/page.tsx", "utf8");
  assert.match(page, /await requirePageAccess\("\/programs\/ofw"\)/);
  assert.ok(page.indexOf("await requirePageAccess") < page.indexOf("return <OfwWorkspace"));
  for (const file of readdirSync("src/features/ofw", { withFileTypes: true }).filter(f => f.isFile())) {
    assert.doesNotMatch(readFileSync(`src/features/ofw/${file.name}`, "utf8"), /\bfetch\s*\(|\b(?:localStorage|sessionStorage|indexedDB)\b|["']use server["']|from ["'](?:postgres|@\/db\/connection|@\/lib\/supabase)|features\/(?:tupad|spes|livelihood)/);
  }
});
