import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import type { Database } from "../../src/db/connection";
import { AccessError } from "../../src/lib/auth/policy";
import { cdspActionHarness } from "../cdsp-persistence/action-harness";

const actor = randomUUID(), record = randomUUID();
const values = () => ({ activityDate: "2026-02-11", school: "San Roque National High School", participants: "Grade 10" });
const createInput = () => ({ submissionId: randomUUID(), values: values() });
const actionInput = () => ({ id: record, expectedVersion: 1 });

function harness(headers?: Headers) {
  const calls: string[] = [];
  const result = (version: number) => ({ ok: true as const, data: { id: record, version, privateCanary: "DO_NOT_RETURN" } });
  const actions = cdspActionHarness({
    headers,
    user: async () => { calls.push("identity"); return { id: actor }; },
    database: async () => { calls.push("database"); return {} as Database; },
    factory: deps => ({
      createApplication: async () => { calls.push((await deps.getVerifiedUser()).id); return result(1); },
      updateApplication: async () => { calls.push((await deps.getVerifiedUser()).id); return result(2); },
      archive: async () => { calls.push((await deps.getVerifiedUser()).id); return result(3); },
      restore: async () => { calls.push((await deps.getVerifiedUser()).id); return result(4); },
    }),
  });
  return { actions, calls };
}

test("CDSP mutations verify identity and return only id/version", async () => {
  const { actions, calls } = harness();
  assert.deepEqual(await actions.createCdspApplication(createInput()), { ok: true, data: { id: record, version: 1 } });
  assert.deepEqual(await actions.editCdspApplication({ ...actionInput(), values: values() }), { ok: true, data: { id: record, version: 2 } });
  assert.deepEqual(await actions.archiveCdspActivity(actionInput()), { ok: true, data: { id: record, version: 3 } });
  assert.deepEqual(await actions.restoreCdspActivity(actionInput()), { ok: true, data: { id: record, version: 4 } });
  assert.equal(calls.filter(call => call === "database").length, 4);
});

for (const headers of [
  new Headers(),
  new Headers({ origin: "null", host: "127.0.0.1:4327" }),
  new Headers({ origin: "https://evil.invalid", host: "127.0.0.1:4327" }),
  new Headers({ origin: "http://127.0.0.1:4327/", host: "127.0.0.1:4327" }),
  new Headers({ origin: "http://127.0.0.1:4327", host: "127.0.0.1:4327", "sec-fetch-site": "cross-site" }),
]) {
  test("CDSP unsafe Origin is denied before identity or database access", async () => {
    const { actions, calls } = harness(headers);
    assert.deepEqual(await actions.createCdspApplication(createInput()), { ok: false, error: "denied" });
    assert.deepEqual(calls, []);
  });
}

for (const extra of [{ actorId: actor }, { createdBy: actor }, { role: "SUPER_ADMIN" }, { permissions: ["cdsp.create"] }, { sourceFile: "FORGED" }]) {
  test(`CDSP forged action field rejected: ${Object.keys(extra)[0]}`, async () => {
    const { actions, calls } = harness();
    assert.deepEqual(await actions.createCdspApplication({ ...createInput(), ...extra }), { ok: false, error: "validation" });
    assert.deepEqual(await actions.createCdspApplication({ ...createInput(), values: { ...values(), ...extra } }), { ok: false, error: "validation" });
    assert.ok(!calls.includes("database"));
  });
}

test("CDSP invalid dates, fields, and versions fail before database binding", async () => {
  const { actions, calls } = harness();
  for (const invalid of [
    { activityDate: "2026-02-29", school: "School", participants: "" },
    { activityDate: "2026-02-11", school: " ", participants: "" },
    { activityDate: "2026-02-11T00:00:00Z", school: "School", participants: "" },
    { activityDate: "2026-02-11", school: "School", participants: "x".repeat(121) },
  ]) {
    assert.deepEqual(await actions.createCdspApplication({ submissionId: randomUUID(), values: invalid }), { ok: false, error: "validation" });
  }
  assert.deepEqual(await actions.editCdspApplication({ id: record, values: values() }), { ok: false, error: "validation" });
  assert.deepEqual(await actions.archiveCdspActivity({ id: record, expectedVersion: 0 }), { ok: false, error: "validation" });
  assert.deepEqual(await actions.restoreCdspActivity({ ...actionInput(), extra: true }), { ok: false, error: "validation" });
  assert.deepEqual(calls, ["identity", "identity", "identity", "identity", "identity", "identity", "identity"]);
});

test("CDSP identity and unexpected provider failures are sanitized", async () => {
  for (const error of [new AccessError("unauthenticated"), new Error("SYNTHETIC_TOKEN_PASSWORD_COOKIE")]) {
    let opened = false;
    const actions = cdspActionHarness({
      user: async () => { throw error; },
      database: async () => { opened = true; throw new Error("DB_MUST_NOT_RUN"); },
    });
    assert.deepEqual(await actions.createCdspApplication(createInput()), {
      ok: false,
      error: error instanceof AccessError ? "denied" : "unavailable",
    });
    assert.equal(opened, false);
  }
});
