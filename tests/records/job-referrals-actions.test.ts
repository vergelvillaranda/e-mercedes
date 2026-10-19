import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import type { Database } from "../../src/db/connection";
import { AccessError } from "../../src/lib/auth/policy";
import { jobReferralFormDefaults } from "../../src/features/job-referrals/form-validation";
import { jobReferralActionHarness } from "../job-referrals-persistence/action-harness";

const actor = randomUUID(), record = randomUUID();
const input = () => ({ submissionId: randomUUID(), values: { ...jobReferralFormDefaults(), applicantName: "Fictional Job Referral" } });
function harness(headers?: Headers) {
  const calls: string[] = [];
  const actions = jobReferralActionHarness({ headers, user: async () => { calls.push("identity"); return { id: actor }; }, database: async () => { calls.push("database"); return {} as Database; },
    factory: deps => ({ createApplication: async () => { calls.push((await deps.getVerifiedUser()).id); return { ok: true, data: { id: record, version: 1, privateCanary: "DO_NOT_RETURN" } }; },
      updateApplication: async () => { calls.push((await deps.getVerifiedUser()).id); return { ok: true, data: { id: record, version: 2, privateCanary: "DO_NOT_RETURN" } }; } }) });
  return { actions, calls };
}
test("JobReferral Create/Edit actions verify identity and return only id/version", async () => {
  const { actions, calls } = harness();
  assert.deepEqual(await actions.createJobReferral(input()), { ok: true, data: { id: record, version: 1 } });
  assert.deepEqual(await actions.editJobReferral({ id: record, expectedVersion: 1, values: input().values }), { ok: true, data: { id: record, version: 2 } });
  assert.deepEqual(calls, ["identity", "database", actor, "identity", "database", actor]);
});
for (const headers of [new Headers(), new Headers({ origin: "null", host: "127.0.0.1:4326" }),
  new Headers({ origin: "https://evil.invalid", host: "127.0.0.1:4326" }), new Headers({ origin: "http://127.0.0.1:4326/", host: "127.0.0.1:4326" }),
  new Headers({ origin: "http://127.0.0.1:4326", host: "127.0.0.1:4326", "sec-fetch-site": "cross-site" })]) {
  test("JobReferral unsafe Origin is denied before identity or database access", async () => {
    const { actions, calls } = harness(headers);
    assert.deepEqual(await actions.createJobReferral(input()), { ok: false, error: "denied" }); assert.deepEqual(calls, []);
  });
}
for (const extra of [{ actorId: actor }, { createdBy: actor }, { role: "SUPER_ADMIN" }, { permissions: ["job_referrals.create"] }, { sourceFile: "FORGED" }]) {
  test(`JobReferral forged action field rejected: ${Object.keys(extra)[0]}`, async () => {
    const { actions, calls } = harness();
    assert.deepEqual(await actions.createJobReferral({ ...input(), ...extra }), { ok: false, error: "validation" });
    assert.deepEqual(await actions.createJobReferral({ ...input(), values: { ...input().values, ...extra } }), { ok: false, error: "validation" });
    assert.ok(!calls.includes("database"));
  });
}
test("Job-referral invalid version, position and status fail before DB binding", async () => {
  const { actions, calls } = harness();
  for (const values of [{ ...input().values, applicantName: "" }, { ...input().values, position: "x".repeat(241) }, { ...input().values, status: "Paid" }]) assert.deepEqual(await actions.createJobReferral({ ...input(), values }), { ok: false, error: "validation" });
  assert.deepEqual(await actions.editJobReferral({ id: record, values: input().values }), { ok: false, error: "validation" });
  assert.ok(!calls.includes("database"));
});
test("JobReferral identity and unexpected provider errors never reach DB or disclose diagnostics", async () => {
  for (const error of [new AccessError("unauthenticated"), new Error("SYNTHETIC_TOKEN_PASSWORD_COOKIE")]) {
    let opened = false;
    const actions = jobReferralActionHarness({ user: async () => { throw error; }, database: async () => { opened = true; throw new Error(); } });
    assert.deepEqual(await actions.createJobReferral(input()), { ok: false, error: error instanceof AccessError ? "denied" : "unavailable" }); assert.equal(opened, false);
  }
});
test("JobReferral default action DB binding fails closed without connecting anywhere", async () => {
  const actions = jobReferralActionHarness({ user: async () => ({ id: actor }) });
  assert.deepEqual(await actions.createJobReferral(input()), { ok: false, error: "unavailable" });
});
