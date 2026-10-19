import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { JOB_REFERRALS_DEMO_RECORDS } from "../../src/features/job-referrals/demo-data.server";
import { JOB_REFERRALS_STATUSES, findJobReferralDemoRecord, jobReferralSearchValues } from "../../src/features/job-referrals/demo-records";
import { JOB_REFERRALS_FORM_SCHEMA, JOB_REFERRALS_VALIDATION_MATRIX, createJobReferralFormSchema, jobReferralFormDefaults } from "../../src/features/job-referrals/form-validation";
import { createJobReferralDemoStore } from "../../src/features/job-referrals/demo-store";
import { getJobReferralDemoCapabilities } from "../../src/features/job-referrals/demo-capabilities";
import { filterRecords } from "../../src/lib/records/search";
import { DEFAULT_ROLE_PERMISSIONS, SYSTEM_ROLES } from "../../src/db/catalog";
import type { AuthorizationContext } from "../../src/lib/auth/types";

const full = { view: true, create: true, update: true };
const valid = () => ({ ...jobReferralFormDefaults(), applicantName: "Fictional Job Referral" });
const create = (store: ReturnType<typeof createJobReferralDemoStore>, input: unknown = valid(), capabilities = full, key: string = randomUUID()) => store.create(input, capabilities, key);
function context(role: AuthorizationContext["role"]["key"], assigned = true): AuthorizationContext {
  return { user: { id: "synthetic" }, profile: { id: "synthetic", username: "synthetic", fullName: "Fictional", roleId: "role", accountStatus: "ACTIVE" },
    role: { id: "role", name: role, key: role }, permissions: DEFAULT_ROLE_PERMISSIONS[role], programs: assigned ? ["JOB_REFERRALS"] : [] };
}

test("JobReferral inventory contains only the five requested fields and exact PDF statuses", () => {
  assert.deepEqual(JOB_REFERRALS_STATUSES, ["Issued", "Interviewed", "Hired", "Not Hired"]);
  assert.deepEqual(JOB_REFERRALS_VALIDATION_MATRIX.map(f => f.name), ["applicantName", "employer", "position", "dateIssued", "status"]);
  assert.deepEqual(JOB_REFERRALS_VALIDATION_MATRIX.filter(f => f.required).map(f => f.name), ["applicantName", "status"]);
  for (const field of JOB_REFERRALS_VALIDATION_MATRIX) assert.equal(field.businessApproval, "pending owner approval");
  assert.ok(createJobReferralFormSchema({ applicantName: false }).safeParse({ ...valid(), applicantName: "" }).success);
});
test("fixtures are fictional, immutable, uniquely identified and cover all statuses", () => {
  assert.equal(JOB_REFERRALS_DEMO_RECORDS.length, 24);
  assert.equal(new Set(JOB_REFERRALS_DEMO_RECORDS.map(r => r.id)).size, 24);
  for (const row of JOB_REFERRALS_DEMO_RECORDS) {
    assert.equal(row.demonstration, true); assert.ok(Object.isFrozen(row));
    assert.match(row.applicantName, /^Demonstration Job Referral/);
    assert.deepEqual(Object.keys(row).sort(), ["id", "demonstration", "applicantName", "employer", "dateIssued", "position", "status"].sort());
    assert.ok(JOB_REFERRALS_FORM_SCHEMA.safeParse(jobReferralFormDefaults(row)).success);
  }
  assert.equal(new Set(JOB_REFERRALS_DEMO_RECORDS.map(r => r.status)).size, 4);
});
for (const query of ["job referral 24", "employer c", "2026-02-15", "DEMO-JR-POSITION-0024", "hired"]) {
  test(`search matches authorized JobReferral field: ${query}`, () => assert.ok(filterRecords(JOB_REFERRALS_DEMO_RECORDS, query, jobReferralSearchValues).length > 0));
}
test("search normalizes Unicode and combines status filtering without raw-property searching", () => {
  assert.equal(filterRecords(JOB_REFERRALS_DEMO_RECORDS, " ＪＯＢ ＲＥＦＥＲＲＡＬ ２４ ", jobReferralSearchValues).length, 1);
  assert.equal(filterRecords(JOB_REFERRALS_DEMO_RECORDS, "2026-02-15", jobReferralSearchValues, r => r.status === "Issued").length, 3);
  assert.equal(filterRecords(JOB_REFERRALS_DEMO_RECORDS, JOB_REFERRALS_DEMO_RECORDS[0].id, jobReferralSearchValues).length, 0);
  assert.equal(filterRecords(JOB_REFERRALS_DEMO_RECORDS, ".*", jobReferralSearchValues).length, 0);
});
test("minimal input trims text, defaults provisionally to Issued and preserves optional blanks", () => {
  const data = JOB_REFERRALS_FORM_SCHEMA.parse({ ...valid(), applicantName: " Fictional Job Referral " });
  assert.equal(data.applicantName, "Fictional Job Referral"); assert.equal(data.status, "Issued");
  assert.equal(data.employer, ""); assert.equal(data.dateIssued, ""); assert.equal(data.position, "");
});
for (const dateIssued of ["2026-02-29", "2024-02-30", "2026-13-01", "2026-00-10", "01/02/2026", "2026-01-01T00:00:00Z", "0000-01-01", "infinity"]) {
  test(`Date Issued rejects invalid/non-date-only input: ${dateIssued}`, () => {
    assert.equal(JOB_REFERRALS_FORM_SCHEMA.safeParse({ ...valid(), dateIssued }).success, false);
  });
}
test("Date Issued preserves leap dates and optional blanks without timezone or deadline policies", () => {
  const store = createJobReferralDemoStore([]);
  for (const dateIssued of ["", "0001-01-01", "2024-02-29", "2099-12-31", "9999-12-31"]) {
    const saved = create(store, { ...valid(), dateIssued, position: "000-DATE-DEMO" });
    assert.ok(saved.ok);
    const row = store.getSnapshot().at(-1)!;
    assert.equal(row.dateIssued, dateIssued || null); assert.equal(row.status, "Issued");
    assert.equal(jobReferralFormDefaults(row).dateIssued, dateIssued);
  }
});
for (const status of JOB_REFERRALS_STATUSES) test(`accepts exact JobReferral status ${status} independently of position`, () => {
  assert.ok(JOB_REFERRALS_FORM_SCHEMA.safeParse({ ...valid(), status }).success);
});
for (const [name, value] of [["applicantName", " "], ["status", "Applied"], ["status", "applied"], ["status", ""],
  ["employer", "x".repeat(241)], ["dateIssued", "a\u0001b"], ["position", "x".repeat(241)], ["position", "a\u0001b"]]) {
  test(`invalid ${name}: ${JSON.stringify(value)}`, () => assert.equal(JOB_REFERRALS_FORM_SCHEMA.safeParse({ ...valid(), [name]: value }).success, false));
}
test("text position values survive creation, editing and optional-value round trips", () => {
  const store = createJobReferralDemoStore([]);
  const result = create(store, { ...valid(), position: "+63-DEMO ext 00", status: "Not Hired" });
  assert.ok(result.ok); if (!result.ok) return;
  assert.equal(store.getSnapshot()[0].position, "+63-DEMO ext 00");
  assert.equal(store.getSnapshot()[0].status, "Not Hired");
  assert.deepEqual(store.update(result.id, { ...valid(), position: "000-EDIT-DEMO" }, full), { ok: true, id: result.id });
  assert.equal(store.getSnapshot()[0].position, "000-EDIT-DEMO");
  store.update(result.id, valid(), full); assert.equal(store.getSnapshot()[0].position, null);
  assert.equal(jobReferralFormDefaults(store.getSnapshot()[0]).position, "");
});
test("strict payload rejects internal identities, provenance, TUPAD fields, link injection and permission flags", () => {
  for (const extra of [{ id: "forged" }, { actorId: "forged" }, { demonstration: false }, { sourceFile: "forged" }, { dailyWage: "1" }, { permissions: ["job_referrals.create"] }, { position: 5 }]) {
    assert.equal(JOB_REFERRALS_FORM_SCHEMA.safeParse({ ...valid(), ...extra }).success, false);
  }
});
test("duplicate submission UUID is rejected, identical job referral names are not globally unique", () => {
  const store = createJobReferralDemoStore([]), key = randomUUID();
  assert.equal(create(store, valid(), full, key).ok, true);
  assert.deepEqual(create(store, valid(), full, key.toUpperCase()), { ok: false, reason: "conflict" });
  assert.equal(create(store).ok, true); assert.equal(store.getSnapshot().length, 2);
  assert.deepEqual(create(store, valid(), full, "invalid"), { ok: false, reason: "invalid" });
  assert.equal(create(store, {}, full, randomUUID()).ok, false);
});
test("update addresses internal IDs and preserves original fixture objects", () => {
  const store = createJobReferralDemoStore(JOB_REFERRALS_DEMO_RECORDS);
  assert.deepEqual(store.update(JOB_REFERRALS_DEMO_RECORDS[1].id, { ...valid(), employer: "Fictional Changed Employer" }, full), { ok: true, id: JOB_REFERRALS_DEMO_RECORDS[1].id });
  assert.equal(store.getSnapshot()[1].employer, "Fictional Changed Employer");
  assert.equal(JOB_REFERRALS_DEMO_RECORDS[1].employer, "Fictional Employer B");
  assert.deepEqual(store.update("../demo-tupad-1", valid(), full), { ok: false, reason: "missing" });
  assert.equal(store.getSnapshot().length, 24);
});
test("store operations recheck demo capabilities and never notify or mutate on failed saves", () => {
  const store = createJobReferralDemoStore(JOB_REFERRALS_DEMO_RECORDS), original = store.getSnapshot(); let notifications = 0;
  const unsubscribe = store.subscribe(() => notifications++);
  for (const caps of [{ view: false, create: true, update: true }, { view: true, create: false, update: false }]) {
    assert.deepEqual(create(store, valid(), caps), { ok: false, reason: "forbidden" });
    assert.deepEqual(store.update(JOB_REFERRALS_DEMO_RECORDS[0].id, valid(), caps), { ok: false, reason: "forbidden" });
  }
  assert.equal(store.getSnapshot(), original); assert.equal(notifications, 0);
  create(store); assert.equal(notifications, 1); assert.ok(Object.isFrozen(store.getSnapshot()));
  assert.equal(store.getServerSnapshot(), original); unsubscribe(); create(store); assert.equal(notifications, 1);
});
test("store state is local, resettable and refuses invalid or non-demo initial rows", () => {
  const first = createJobReferralDemoStore(JOB_REFERRALS_DEMO_RECORDS), second = createJobReferralDemoStore(JOB_REFERRALS_DEMO_RECORDS);
  create(first); assert.equal(second.getSnapshot().length, 24);
  assert.equal(createJobReferralDemoStore(JOB_REFERRALS_DEMO_RECORDS).getSnapshot().length, 24);
  for (const row of [{ ...JOB_REFERRALS_DEMO_RECORDS[0], demonstration: false }, { ...JOB_REFERRALS_DEMO_RECORDS[0], position: "x".repeat(241) }, { ...JOB_REFERRALS_DEMO_RECORDS[0], id: "demo-tupad-1" }]) assert.throws(() => createJobReferralDemoStore([row as never]));
  assert.throws(() => createJobReferralDemoStore([JOB_REFERRALS_DEMO_RECORDS[0], JOB_REFERRALS_DEMO_RECORDS[0]]));
});
test("safe detail lookup rejects nonexistent and cross-program identifiers", () => {
  assert.equal(findJobReferralDemoRecord(JOB_REFERRALS_DEMO_RECORDS, JOB_REFERRALS_DEMO_RECORDS[0].id), JOB_REFERRALS_DEMO_RECORDS[0]);
  for (const id of [null, {}, "../demo-job-referrals-1", "demo-tupad-1", "demo-job-referrals-01", "demo-job-referrals-999"]) assert.equal(findJobReferralDemoRecord(JOB_REFERRALS_DEMO_RECORDS, id), null);
});
test("JobReferral view/create/update grants are independent and operation grants never imply view", () => {
  const base = context("STAFF");
  assert.deepEqual(getJobReferralDemoCapabilities({ ...base, permissions: ["job_referrals.view", "job_referrals.create"] }), { view: true, create: true, update: false });
  assert.deepEqual(getJobReferralDemoCapabilities({ ...base, permissions: ["job_referrals.view", "job_referrals.update"] }), { view: true, create: false, update: true });
  assert.deepEqual(getJobReferralDemoCapabilities({ ...base, permissions: ["job_referrals.create", "job_referrals.update"] }), { view: false, create: false, update: false });
});
for (const { key } of SYSTEM_ROLES) test(`JobReferral capabilities enforce actual grants and program scope: ${key}`, () => {
  const assigned = context(key), caps = getJobReferralDemoCapabilities(assigned);
  assert.equal(caps.view, true); assert.equal(caps.create, assigned.permissions.includes("job_referrals.create"));
  assert.equal(caps.update, assigned.permissions.includes("job_referrals.update"));
  assert.equal(getJobReferralDemoCapabilities(context(key, false)).view, key === "SUPER_ADMIN");
  assert.deepEqual(getJobReferralDemoCapabilities({ ...assigned, permissions: [] }), { view: false, create: false, update: false });
  assert.deepEqual(getJobReferralDemoCapabilities({ ...assigned, permissions: ["tupad.view", "tupad.create", "tupad.update"] }), { view: false, create: false, update: false });
  assert.deepEqual(getJobReferralDemoCapabilities({ ...assigned, profile: { ...assigned.profile, accountStatus: "DISABLED" as never } }), { view: false, create: false, update: false });
  if (key !== "SUPER_ADMIN") assert.equal(getJobReferralDemoCapabilities({ ...assigned, programs: ["TUPAD"] }).view, false);
});
test("JobReferral leaf guard precedes serialization and the demo surface has no network/storage/write endpoint", () => {
  const page = readFileSync("src/app/(workspace)/job-referrals/page.tsx", "utf8");
  assert.match(page, /await requirePageAccess\("\/job-referrals"\)/);
  assert.ok(page.indexOf("await requirePageAccess") < page.indexOf("return <JobReferralWorkspace"));
  for (const file of readdirSync("src/features/job-referrals", { withFileTypes: true }).filter(entry => entry.isFile()).map(entry => entry.name)) {
    const source = readFileSync(`src/features/job-referrals/${file}`, "utf8");
    assert.doesNotMatch(source, /\bfetch\s*\(|\b(?:localStorage|sessionStorage|indexedDB)\b|["']use server["']|from ["'](?:postgres|@\/db\/connection|@\/lib\/supabase)|features\/tupad/);
  }
});

test("stable referral UUID is independent from applicant name and position", () => { const store=createJobReferralDemoStore([]); const first=create(store),second=create(store); assert.ok(first.ok&&second.ok); if(!first.ok||!second.ok)return; assert.notEqual(first.id,second.id); assert.match(first.id,/^[0-9a-f-]{36}$/); store.update(first.id,{...valid(),applicantName:"Fictional Renamed",position:"000-demo"},full); assert.equal(store.getSnapshot()[0].id,first.id); for(const extra of [{jobSeekerId:randomUUID()},{placed:true},{authUserId:randomUUID()}]) assert.equal(JOB_REFERRALS_FORM_SCHEMA.safeParse({...valid(),...extra}).success,false); assert.equal(store.getSnapshot()[0].status,"Issued"); });
