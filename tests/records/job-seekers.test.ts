import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { JOB_SEEKERS_DEMO_RECORDS } from "../../src/features/job-seekers/demo-data.server";
import { JOB_SEEKERS_STATUSES, findJobSeekerDemoRecord, jobSeekerSearchValues } from "../../src/features/job-seekers/demo-records";
import { JOB_SEEKERS_FORM_SCHEMA, JOB_SEEKERS_VALIDATION_MATRIX, createJobSeekerFormSchema, jobSeekerFormDefaults } from "../../src/features/job-seekers/form-validation";
import { createJobSeekerDemoStore } from "../../src/features/job-seekers/demo-store";
import { getJobSeekerDemoCapabilities } from "../../src/features/job-seekers/demo-capabilities";
import { filterRecords } from "../../src/lib/records/search";
import { DEFAULT_ROLE_PERMISSIONS, SYSTEM_ROLES } from "../../src/db/catalog";
import type { AuthorizationContext } from "../../src/lib/auth/types";

const full = { view: true, create: true, update: true };
const valid = () => ({ ...jobSeekerFormDefaults(), fullName: "Fictional Job Seeker" });
const create = (store: ReturnType<typeof createJobSeekerDemoStore>, input: unknown = valid(), capabilities = full, key: string = randomUUID()) => store.create(input, capabilities, key);
function context(role: AuthorizationContext["role"]["key"], assigned = true): AuthorizationContext {
  return { user: { id: "synthetic" }, profile: { id: "synthetic", username: "synthetic", fullName: "Fictional", roleId: "role", accountStatus: "ACTIVE" },
    role: { id: "role", name: role, key: role }, permissions: DEFAULT_ROLE_PERMISSIONS[role], programs: assigned ? ["JOB_SEEKERS"] : [] };
}

test("JobSeeker inventory contains only the five requested fields and exact PDF statuses", () => {
  assert.deepEqual(JOB_SEEKERS_STATUSES, ["Registered", "Referred", "Placed", "Inactive"]);
  assert.deepEqual(JOB_SEEKERS_VALIDATION_MATRIX.map(f => f.name), ["fullName", "skillField", "contact", "dateRegistered", "status"]);
  assert.deepEqual(JOB_SEEKERS_VALIDATION_MATRIX.filter(f => f.required).map(f => f.name), ["fullName", "status"]);
  for (const field of JOB_SEEKERS_VALIDATION_MATRIX) assert.equal(field.businessApproval, "pending owner approval");
  assert.ok(createJobSeekerFormSchema({ fullName: false }).safeParse({ ...valid(), fullName: "" }).success);
});
test("fixtures are fictional, immutable, uniquely identified and cover all statuses", () => {
  assert.equal(JOB_SEEKERS_DEMO_RECORDS.length, 24);
  assert.equal(new Set(JOB_SEEKERS_DEMO_RECORDS.map(r => r.id)).size, 24);
  for (const row of JOB_SEEKERS_DEMO_RECORDS) {
    assert.equal(row.demonstration, true); assert.ok(Object.isFrozen(row));
    assert.match(row.fullName, /^Demonstration Job Seeker/);
    assert.deepEqual(Object.keys(row).sort(), ["id", "demonstration", "fullName", "skillField", "dateRegistered", "contact", "status"].sort());
    assert.ok(JOB_SEEKERS_FORM_SCHEMA.safeParse(jobSeekerFormDefaults(row)).success);
  }
  assert.equal(new Set(JOB_SEEKERS_DEMO_RECORDS.map(r => r.status)).size, 4);
});
for (const query of ["job seeker 24", "skill/field c", "2026-02-15", "DEMO-JS-CONTACT-0024", "placed"]) {
  test(`search matches authorized JobSeeker field: ${query}`, () => assert.ok(filterRecords(JOB_SEEKERS_DEMO_RECORDS, query, jobSeekerSearchValues).length > 0));
}
test("search normalizes Unicode and combines status filtering without raw-property searching", () => {
  assert.equal(filterRecords(JOB_SEEKERS_DEMO_RECORDS, " ＪＯＢ ＳＥＥＫＥＲ ２４ ", jobSeekerSearchValues).length, 1);
  assert.equal(filterRecords(JOB_SEEKERS_DEMO_RECORDS, "2026-02-15", jobSeekerSearchValues, r => r.status === "Registered").length, 3);
  assert.equal(filterRecords(JOB_SEEKERS_DEMO_RECORDS, JOB_SEEKERS_DEMO_RECORDS[0].id, jobSeekerSearchValues).length, 0);
  assert.equal(filterRecords(JOB_SEEKERS_DEMO_RECORDS, ".*", jobSeekerSearchValues).length, 0);
});
test("minimal input trims text, defaults provisionally to Registered and preserves optional blanks", () => {
  const data = JOB_SEEKERS_FORM_SCHEMA.parse({ ...valid(), fullName: " Fictional Job Seeker " });
  assert.equal(data.fullName, "Fictional Job Seeker"); assert.equal(data.status, "Registered");
  assert.equal(data.skillField, ""); assert.equal(data.dateRegistered, ""); assert.equal(data.contact, "");
});
for (const dateRegistered of ["2026-02-29", "2024-02-30", "2026-13-01", "2026-00-10", "01/02/2026", "2026-01-01T00:00:00Z", "0000-01-01", "infinity"]) {
  test(`Date Registered rejects invalid/non-date-only input: ${dateRegistered}`, () => {
    assert.equal(JOB_SEEKERS_FORM_SCHEMA.safeParse({ ...valid(), dateRegistered }).success, false);
  });
}
test("Date Registered preserves leap dates and optional blanks without timezone or deadline policies", () => {
  const store = createJobSeekerDemoStore([]);
  for (const dateRegistered of ["", "0001-01-01", "2024-02-29", "2099-12-31", "9999-12-31"]) {
    const saved = create(store, { ...valid(), dateRegistered, contact: "000-DATE-DEMO" });
    assert.ok(saved.ok);
    const row = store.getSnapshot().at(-1)!;
    assert.equal(row.dateRegistered, dateRegistered || null); assert.equal(row.status, "Registered");
    assert.equal(jobSeekerFormDefaults(row).dateRegistered, dateRegistered);
  }
});
for (const status of JOB_SEEKERS_STATUSES) test(`accepts exact JobSeeker status ${status} independently of contact`, () => {
  assert.ok(JOB_SEEKERS_FORM_SCHEMA.safeParse({ ...valid(), status }).success);
});
for (const [name, value] of [["fullName", " "], ["status", "Applied"], ["status", "applied"], ["status", ""],
  ["skillField", "x".repeat(241)], ["dateRegistered", "a\u0001b"], ["contact", "x".repeat(81)], ["contact", "a\u0001b"]]) {
  test(`invalid ${name}: ${JSON.stringify(value)}`, () => assert.equal(JOB_SEEKERS_FORM_SCHEMA.safeParse({ ...valid(), [name]: value }).success, false));
}
test("text contact values survive creation, editing and optional-value round trips", () => {
  const store = createJobSeekerDemoStore([]);
  const result = create(store, { ...valid(), contact: "+63-DEMO ext 00", status: "Inactive" });
  assert.ok(result.ok); if (!result.ok) return;
  assert.equal(store.getSnapshot()[0].contact, "+63-DEMO ext 00");
  assert.equal(store.getSnapshot()[0].status, "Inactive");
  assert.deepEqual(store.update(result.id, { ...valid(), contact: "000-EDIT-DEMO" }, full), { ok: true, id: result.id });
  assert.equal(store.getSnapshot()[0].contact, "000-EDIT-DEMO");
  store.update(result.id, valid(), full); assert.equal(store.getSnapshot()[0].contact, null);
  assert.equal(jobSeekerFormDefaults(store.getSnapshot()[0]).contact, "");
});
test("strict payload rejects internal identities, provenance, TUPAD fields and permission flags", () => {
  for (const extra of [{ id: "forged" }, { actorId: "forged" }, { demonstration: false }, { sourceFile: "forged" }, { dailyWage: "1" }, { permissions: ["job_seekers.create"] }, { contact: 5 }]) {
    assert.equal(JOB_SEEKERS_FORM_SCHEMA.safeParse({ ...valid(), ...extra }).success, false);
  }
});
test("duplicate submission UUID is rejected, identical job seeker names are not globally unique", () => {
  const store = createJobSeekerDemoStore([]), key = randomUUID();
  assert.equal(create(store, valid(), full, key).ok, true);
  assert.deepEqual(create(store, valid(), full, key.toUpperCase()), { ok: false, reason: "conflict" });
  assert.equal(create(store).ok, true); assert.equal(store.getSnapshot().length, 2);
  assert.deepEqual(create(store, valid(), full, "invalid"), { ok: false, reason: "invalid" });
  assert.equal(create(store, {}, full, randomUUID()).ok, false);
});
test("update addresses internal IDs and preserves original fixture objects", () => {
  const store = createJobSeekerDemoStore(JOB_SEEKERS_DEMO_RECORDS);
  assert.deepEqual(store.update(JOB_SEEKERS_DEMO_RECORDS[1].id, { ...valid(), skillField: "Fictional Changed Skill/Field" }, full), { ok: true, id: JOB_SEEKERS_DEMO_RECORDS[1].id });
  assert.equal(store.getSnapshot()[1].skillField, "Fictional Changed Skill/Field");
  assert.equal(JOB_SEEKERS_DEMO_RECORDS[1].skillField, "Fictional Skill/Field B");
  assert.deepEqual(store.update("../demo-tupad-1", valid(), full), { ok: false, reason: "missing" });
  assert.equal(store.getSnapshot().length, 24);
});
test("store operations recheck demo capabilities and never notify or mutate on failed saves", () => {
  const store = createJobSeekerDemoStore(JOB_SEEKERS_DEMO_RECORDS), original = store.getSnapshot(); let notifications = 0;
  const unsubscribe = store.subscribe(() => notifications++);
  for (const caps of [{ view: false, create: true, update: true }, { view: true, create: false, update: false }]) {
    assert.deepEqual(create(store, valid(), caps), { ok: false, reason: "forbidden" });
    assert.deepEqual(store.update(JOB_SEEKERS_DEMO_RECORDS[0].id, valid(), caps), { ok: false, reason: "forbidden" });
  }
  assert.equal(store.getSnapshot(), original); assert.equal(notifications, 0);
  create(store); assert.equal(notifications, 1); assert.ok(Object.isFrozen(store.getSnapshot()));
  assert.equal(store.getServerSnapshot(), original); unsubscribe(); create(store); assert.equal(notifications, 1);
});
test("store state is local, resettable and refuses invalid or non-demo initial rows", () => {
  const first = createJobSeekerDemoStore(JOB_SEEKERS_DEMO_RECORDS), second = createJobSeekerDemoStore(JOB_SEEKERS_DEMO_RECORDS);
  create(first); assert.equal(second.getSnapshot().length, 24);
  assert.equal(createJobSeekerDemoStore(JOB_SEEKERS_DEMO_RECORDS).getSnapshot().length, 24);
  for (const row of [{ ...JOB_SEEKERS_DEMO_RECORDS[0], demonstration: false }, { ...JOB_SEEKERS_DEMO_RECORDS[0], contact: "x".repeat(81) }, { ...JOB_SEEKERS_DEMO_RECORDS[0], id: "demo-tupad-1" }]) assert.throws(() => createJobSeekerDemoStore([row as never]));
  assert.throws(() => createJobSeekerDemoStore([JOB_SEEKERS_DEMO_RECORDS[0], JOB_SEEKERS_DEMO_RECORDS[0]]));
});
test("safe detail lookup rejects nonexistent and cross-program identifiers", () => {
  assert.equal(findJobSeekerDemoRecord(JOB_SEEKERS_DEMO_RECORDS, JOB_SEEKERS_DEMO_RECORDS[0].id), JOB_SEEKERS_DEMO_RECORDS[0]);
  for (const id of [null, {}, "../demo-job-seekers-1", "demo-tupad-1", "demo-job-seekers-01", "demo-job-seekers-999"]) assert.equal(findJobSeekerDemoRecord(JOB_SEEKERS_DEMO_RECORDS, id), null);
});
test("JobSeeker view/create/update grants are independent and operation grants never imply view", () => {
  const base = context("STAFF");
  assert.deepEqual(getJobSeekerDemoCapabilities({ ...base, permissions: ["job_seekers.view", "job_seekers.create"] }), { view: true, create: true, update: false });
  assert.deepEqual(getJobSeekerDemoCapabilities({ ...base, permissions: ["job_seekers.view", "job_seekers.update"] }), { view: true, create: false, update: true });
  assert.deepEqual(getJobSeekerDemoCapabilities({ ...base, permissions: ["job_seekers.create", "job_seekers.update"] }), { view: false, create: false, update: false });
});
for (const { key } of SYSTEM_ROLES) test(`JobSeeker capabilities enforce actual grants and program scope: ${key}`, () => {
  const assigned = context(key), caps = getJobSeekerDemoCapabilities(assigned);
  assert.equal(caps.view, true); assert.equal(caps.create, assigned.permissions.includes("job_seekers.create"));
  assert.equal(caps.update, assigned.permissions.includes("job_seekers.update"));
  assert.equal(getJobSeekerDemoCapabilities(context(key, false)).view, key === "SUPER_ADMIN");
  assert.deepEqual(getJobSeekerDemoCapabilities({ ...assigned, permissions: [] }), { view: false, create: false, update: false });
  assert.deepEqual(getJobSeekerDemoCapabilities({ ...assigned, permissions: ["tupad.view", "tupad.create", "tupad.update"] }), { view: false, create: false, update: false });
  assert.deepEqual(getJobSeekerDemoCapabilities({ ...assigned, profile: { ...assigned.profile, accountStatus: "DISABLED" as never } }), { view: false, create: false, update: false });
  if (key !== "SUPER_ADMIN") assert.equal(getJobSeekerDemoCapabilities({ ...assigned, programs: ["TUPAD"] }).view, false);
});
test("JobSeeker leaf guard precedes serialization and the demo surface has no network/storage/write endpoint", () => {
  const page = readFileSync("src/app/(workspace)/job-seekers/page.tsx", "utf8");
  assert.match(page, /await requirePageAccess\("\/job-seekers"\)/);
  assert.ok(page.indexOf("await requirePageAccess") < page.indexOf("return <JobSeekerWorkspace"));
  for (const file of readdirSync("src/features/job-seekers", { withFileTypes: true }).filter(entry => entry.isFile()).map(entry => entry.name)) {
    const source = readFileSync(`src/features/job-seekers/${file}`, "utf8");
    assert.doesNotMatch(source, /\bfetch\s*\(|\b(?:localStorage|sessionStorage|indexedDB)\b|["']use server["']|from ["'](?:postgres|@\/db\/connection|@\/lib\/supabase)|features\/tupad/);
  }
});

test("stable UUID is independent from name/contact and future referrals", () => { const store=createJobSeekerDemoStore([]); const first=create(store),second=create(store); assert.ok(first.ok&&second.ok); if(!first.ok||!second.ok)return; assert.notEqual(first.id,second.id); assert.match(first.id,/^[0-9a-f-]{36}$/); store.update(first.id,{...valid(),fullName:"Fictional Renamed",contact:"000-demo"},full); assert.equal(store.getSnapshot()[0].id,first.id); for(const extra of [{referralId:randomUUID()},{placed:true},{authUserId:randomUUID()}]) assert.equal(JOB_SEEKERS_FORM_SCHEMA.safeParse({...valid(),...extra}).success,false); assert.equal(store.getSnapshot()[0].status,"Registered"); });
