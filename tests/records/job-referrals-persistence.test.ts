import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { getTableConfig } from "drizzle-orm/pg-core";
import { jobReferralFormDefaults } from "../../src/features/job-referrals/form-validation";
import { jobReferrals, jobReferralStatus } from "../../src/features/job-referrals/persistence/schema";
import { JOB_REFERRALS_PERSISTENCE_FIELD_MODEL, createApplicationSchema, updateApplicationSchema, listSchema, applicationValues } from "../../src/features/job-referrals/persistence/validation";
import { JOB_REFERRALS_RUNTIME_COLUMNS } from "../../src/features/job-referrals/persistence/privileges";
import { JobReferralPersistenceError, sanitizeJobReferralFailure } from "../../src/features/job-referrals/persistence/errors";
import { AccessError } from "../../src/lib/auth/policy";

const values = () => ({ ...jobReferralFormDefaults(), applicantName: "Fictional Job Referral" });
test("JobReferral persistence inventory preserves five provisional fields without extra business rules", () => {
  assert.equal(JOB_REFERRALS_PERSISTENCE_FIELD_MODEL.length, 5);
  for (const field of JOB_REFERRALS_PERSISTENCE_FIELD_MODEL) assert.equal(field.ownerApproval, "required before live activation");
  assert.deepEqual(JOB_REFERRALS_PERSISTENCE_FIELD_MODEL.filter(f => f.requiredness === "provisionally required").map(f => f.field), ["applicantName", "status"]);
  const config = getTableConfig(jobReferrals);
  assert.equal(config.schema, "app"); assert.equal(config.name, "job_referrals");
  assert.equal(jobReferrals.id.getSQLType(), "uuid"); assert.equal(jobReferrals.position.getSQLType(), "varchar(240)"); assert.equal(jobReferrals.dateIssued.getSQLType(), "date");
  assert.deepEqual(jobReferralStatus.enumValues, ["Issued", "Interviewed", "Hired", "Not Hired"]);
  assert.deepEqual(config.uniqueConstraints.map(c => c.columns.map(col => col.name)), [["submission_id"]]);
  assert.equal(jobReferrals.applicantName.isUnique, false);
  assert.equal(config.foreignKeys.length, 3); assert.equal(config.indexes.length, 3);
});
test("create/edit validation retains exact strings, null optional fields and strict envelopes", () => {
  const parsed = createApplicationSchema.parse({ submissionId: randomUUID(), values: { ...values(), position: "+63-DEMO ext 00" } });
  assert.equal(applicationValues(parsed.values).position, "+63-DEMO ext 00");
  assert.deepEqual(applicationValues(values()), { applicantName: "Fictional Job Referral", employer: null, dateIssued: null, position: null, status: "Issued" });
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
test("optional seeker link is a strict UUID envelope proposal, not a business field or name match", () => {
  for (const jobSeekerId of [undefined, null, randomUUID()]) {
    assert.ok(createApplicationSchema.safeParse({ submissionId: randomUUID(), values: values(), jobSeekerId }).success);
    assert.ok(updateApplicationSchema.safeParse({ id: randomUUID(), expectedVersion: 1, values: values(), jobSeekerId }).success);
  }
  for (const jobSeekerId of ["Fictional Applicant", "", 0, {}, "../id"]) assert.equal(createApplicationSchema.safeParse({ submissionId: randomUUID(), values: values(), jobSeekerId }).success, false);
  assert.equal(createApplicationSchema.safeParse({ submissionId: randomUUID(), values: { ...values(), jobSeekerId: randomUUID() } }).success, false);
  const relation = getTableConfig(jobReferrals).foreignKeys.find(key => key.reference().columns[0].name === "job_seeker_id")!;
  assert.equal(relation.reference().foreignColumns[0].name, "id"); assert.equal(relation.onDelete, "restrict");
  assert.equal(getTableConfig(relation.reference().foreignTable).name, "job_seekers");
  assert.equal(jobReferrals.jobSeekerId.notNull, false);
});
for (const [code, expected] of [["23505", "duplicate"], ["40001", "conflict"], ["40P01", "conflict"], ["23514", "validation"], ["22P02", "validation"], ["22001", "validation"], ["42501", "unavailable"], ["P0001", "unavailable"]]) {
  test(`JobReferral diagnostic sanitization: ${code}`, () => assert.equal(sanitizeJobReferralFailure({ message: "PRIVATE_CANARY", query: "PRIVATE_QUERY", cause: { code, detail: "PRIVATE_DATA" } }), expected));
}
test("error categories handle provider failures, cycles, hostile accessors and typed denial", () => {
  const cyclic: { cause?: unknown } = {}; cyclic.cause = cyclic;
  for (const error of [cyclic, new Error("TOKEN_PASSWORD_COOKIE"), { get code() { throw new Error("CANARY"); } }]) assert.equal(sanitizeJobReferralFailure(error), "unavailable");
  assert.equal(sanitizeJobReferralFailure(new AccessError("disabled")), "denied");
  assert.equal(sanitizeJobReferralFailure(new AccessError("unavailable")), "unavailable");
  assert.equal(sanitizeJobReferralFailure(new JobReferralPersistenceError("not_found")), "not_found");
});
test("JobReferral column grants match generated INSERT projection and deny immutable updates", () => {
  assert.deepEqual([...JOB_REFERRALS_RUNTIME_COLUMNS.insert].sort(), getTableConfig(jobReferrals).columns.map(c => c.name).sort());
  assert.equal(JOB_REFERRALS_RUNTIME_COLUMNS.select.length, 9); assert.equal(JOB_REFERRALS_RUNTIME_COLUMNS.update.length, 7);
  for (const column of ["id", "submission_id", "version", "created_by", "created_at", "updated_at"]) assert.equal((JOB_REFERRALS_RUNTIME_COLUMNS.update as readonly string[]).includes(column), false);
});
test("JobReferral migration remains inactive and no UI, live binding or raw logging is enabled", () => {
  for (const file of ["src/db/schema/index.ts", "drizzle/meta/_journal.json"]) assert.doesNotMatch(readFileSync(file, "utf8"), /job-referrals/);
  for (const file of ["src/features/job-referrals/job-referral-workspace.tsx", "src/app/(workspace)/job-referrals/page.tsx"]) assert.doesNotMatch(readFileSync(file, "utf8"), /persistence|createJobReferral\(/);
  for (const file of ["repository.ts", "service.ts", "action-runtime.ts"]) {
    const source = readFileSync(`src/features/job-referrals/persistence/${file}`, "utf8");
    assert.match(source, /import "server-only"/);
    assert.doesNotMatch(source, /getDatabase\(|process\.env|console\.|features\/tupad|["']use server["']/);
  }
});
