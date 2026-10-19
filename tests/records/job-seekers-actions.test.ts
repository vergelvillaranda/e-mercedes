import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import type { Database } from "../../src/db/connection";
import { AccessError } from "../../src/lib/auth/policy";
import { jobSeekerFormDefaults } from "../../src/features/job-seekers/form-validation";
import { jobSeekerActionHarness } from "../job-seekers-persistence/action-harness";

const actor = randomUUID(), record = randomUUID();
const input = () => ({ submissionId: randomUUID(), values: { ...jobSeekerFormDefaults(), fullName: "Fictional Job Seeker" } });
function harness(headers?: Headers) {
  const calls: string[] = [];
  const actions = jobSeekerActionHarness({ headers, user: async () => { calls.push("identity"); return { id: actor }; }, database: async () => { calls.push("database"); return {} as Database; },
    factory: deps => ({ createApplication: async () => { calls.push((await deps.getVerifiedUser()).id); return { ok: true, data: { id: record, version: 1, privateCanary: "DO_NOT_RETURN" } }; },
      updateApplication: async () => { calls.push((await deps.getVerifiedUser()).id); return { ok: true, data: { id: record, version: 2, privateCanary: "DO_NOT_RETURN" } }; } }) });
  return { actions, calls };
}
test("JobSeeker Create/Edit actions verify identity and return only id/version", async () => {
  const { actions, calls } = harness();
  assert.deepEqual(await actions.createJobSeeker(input()), { ok: true, data: { id: record, version: 1 } });
  assert.deepEqual(await actions.editJobSeeker({ id: record, expectedVersion: 1, values: input().values }), { ok: true, data: { id: record, version: 2 } });
  assert.deepEqual(calls, ["identity", "database", actor, "identity", "database", actor]);
});
for (const headers of [new Headers(), new Headers({ origin: "null", host: "127.0.0.1:4325" }),
  new Headers({ origin: "https://evil.invalid", host: "127.0.0.1:4325" }), new Headers({ origin: "http://127.0.0.1:4325/", host: "127.0.0.1:4325" }),
  new Headers({ origin: "http://127.0.0.1:4325", host: "127.0.0.1:4325", "sec-fetch-site": "cross-site" })]) {
  test("JobSeeker unsafe Origin is denied before identity or database access", async () => {
    const { actions, calls } = harness(headers);
    assert.deepEqual(await actions.createJobSeeker(input()), { ok: false, error: "denied" }); assert.deepEqual(calls, []);
  });
}
for (const extra of [{ actorId: actor }, { createdBy: actor }, { role: "SUPER_ADMIN" }, { permissions: ["job_seekers.create"] }, { sourceFile: "FORGED" }]) {
  test(`JobSeeker forged action field rejected: ${Object.keys(extra)[0]}`, async () => {
    const { actions, calls } = harness();
    assert.deepEqual(await actions.createJobSeeker({ ...input(), ...extra }), { ok: false, error: "validation" });
    assert.deepEqual(await actions.createJobSeeker({ ...input(), values: { ...input().values, ...extra } }), { ok: false, error: "validation" });
    assert.ok(!calls.includes("database"));
  });
}
test("Job-seeker invalid version, contact and status fail before DB binding", async () => {
  const { actions, calls } = harness();
  for (const values of [{ ...input().values, fullName: "" }, { ...input().values, contact: "x".repeat(81) }, { ...input().values, status: "Paid" }]) assert.deepEqual(await actions.createJobSeeker({ ...input(), values }), { ok: false, error: "validation" });
  assert.deepEqual(await actions.editJobSeeker({ id: record, values: input().values }), { ok: false, error: "validation" });
  assert.ok(!calls.includes("database"));
});
test("JobSeeker identity and unexpected provider errors never reach DB or disclose diagnostics", async () => {
  for (const error of [new AccessError("unauthenticated"), new Error("SYNTHETIC_TOKEN_PASSWORD_COOKIE")]) {
    let opened = false;
    const actions = jobSeekerActionHarness({ user: async () => { throw error; }, database: async () => { opened = true; throw new Error(); } });
    assert.deepEqual(await actions.createJobSeeker(input()), { ok: false, error: error instanceof AccessError ? "denied" : "unavailable" }); assert.equal(opened, false);
  }
});
test("JobSeeker default action DB binding fails closed without connecting anywhere", async () => {
  const actions = jobSeekerActionHarness({ user: async () => ({ id: actor }) });
  assert.deepEqual(await actions.createJobSeeker(input()), { ok: false, error: "unavailable" });
});
