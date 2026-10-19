import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import type { Database } from "../../src/db/connection";
import { AccessError } from "../../src/lib/auth/policy";
import { spesFormDefaults } from "../../src/features/spes/form-validation";
import { spesActionHarness } from "../spes-persistence/action-harness";

const actor = randomUUID(), record = randomUUID();
const input = () => ({ submissionId: randomUUID(), values: { ...spesFormDefaults(), studentName: "Fictional Student" } });
function harness(headers?: Headers) {
  const calls: string[] = [];
  const actions = spesActionHarness({ headers, user: async () => { calls.push("identity"); return { id: actor }; }, database: async () => { calls.push("database"); return {} as Database; },
    factory: deps => ({ createApplication: async () => { calls.push((await deps.getVerifiedUser()).id); return { ok: true, data: { id: record, version: 1, privateCanary: "DO_NOT_RETURN" } }; },
      updateApplication: async () => { calls.push((await deps.getVerifiedUser()).id); return { ok: true, data: { id: record, version: 2, privateCanary: "DO_NOT_RETURN" } }; } }) });
  return { actions, calls };
}
test("SPES Create/Edit actions verify identity and return only id/version", async () => {
  const { actions, calls } = harness();
  assert.deepEqual(await actions.createSpesApplication(input()), { ok: true, data: { id: record, version: 1 } });
  assert.deepEqual(await actions.editSpesApplication({ id: record, expectedVersion: 1, values: input().values }), { ok: true, data: { id: record, version: 2 } });
  assert.deepEqual(calls, ["identity", "database", actor, "identity", "database", actor]);
});
for (const headers of [new Headers(), new Headers({ origin: "null", host: "127.0.0.1:4320" }),
  new Headers({ origin: "https://evil.invalid", host: "127.0.0.1:4320" }), new Headers({ origin: "http://127.0.0.1:4320/", host: "127.0.0.1:4320" }),
  new Headers({ origin: "http://127.0.0.1:4320", host: "127.0.0.1:4320", "sec-fetch-site": "cross-site" })]) {
  test("SPES unsafe Origin is denied before identity or database access", async () => {
    const { actions, calls } = harness(headers);
    assert.deepEqual(await actions.createSpesApplication(input()), { ok: false, error: "denied" }); assert.deepEqual(calls, []);
  });
}
for (const extra of [{ actorId: actor }, { createdBy: actor }, { role: "SUPER_ADMIN" }, { permissions: ["spes.create"] }, { sourceFile: "FORGED" }]) {
  test(`SPES forged action field rejected: ${Object.keys(extra)[0]}`, async () => {
    const { actions, calls } = harness();
    assert.deepEqual(await actions.createSpesApplication({ ...input(), ...extra }), { ok: false, error: "validation" });
    assert.deepEqual(await actions.createSpesApplication({ ...input(), values: { ...input().values, ...extra } }), { ok: false, error: "validation" });
    assert.ok(!calls.includes("database"));
  });
}
test("SPES invalid version, amount and status fail before DB binding", async () => {
  const { actions, calls } = harness();
  for (const values of [{ ...input().values, studentName: "" }, { ...input().values, allowance: "1.001" }, { ...input().values, applicationStatus: "Paid" }]) assert.deepEqual(await actions.createSpesApplication({ ...input(), values }), { ok: false, error: "validation" });
  assert.deepEqual(await actions.editSpesApplication({ id: record, values: input().values }), { ok: false, error: "validation" });
  assert.ok(!calls.includes("database"));
});
test("SPES identity and unexpected provider errors never reach DB or disclose diagnostics", async () => {
  for (const error of [new AccessError("unauthenticated"), new Error("SYNTHETIC_TOKEN_PASSWORD_COOKIE")]) {
    let opened = false;
    const actions = spesActionHarness({ user: async () => { throw error; }, database: async () => { opened = true; throw new Error(); } });
    assert.deepEqual(await actions.createSpesApplication(input()), { ok: false, error: error instanceof AccessError ? "denied" : "unavailable" }); assert.equal(opened, false);
  }
});
test("SPES default action DB binding fails closed without connecting anywhere", async () => {
  const actions = spesActionHarness({ user: async () => ({ id: actor }) });
  assert.deepEqual(await actions.createSpesApplication(input()), { ok: false, error: "unavailable" });
});
