import test from "node:test";
import assert from "node:assert/strict";
import type postgres from "postgres";
import { Operation1Error, verifyOperation1PrivateBoundary, type Operation1Wire } from "../../scripts/lib/tupad-operation1";
import { Operation1GrantPreflightError, verifyOperation1GrantPreflight } from "../../scripts/lib/tupad-operation1-grant-preflight";

test("grant probe uses explicitly typed text[] and an encoded fixed parameter, never a JS array", async () => {
  let probeSeen = false;
  const wire: Operation1Wire = { async query(text, parameters) {
    if (text.includes("SELECT nspname")) return { rows: [{ nspname: "app", owner: "postgres" }, { nspname: "drizzle", owner: "postgres" }], command: "SELECT" };
    if (text.includes("AS schema_acl")) {
      probeSeen = true; assert.match(text, /ANY\(\$1::text\[\]\)/);
      assert.deepEqual(parameters, ["{anon,authenticated,service_role,authenticator}", "postgres"]);
      return { rows: [{ schema_acl: false, api: false, defaults: false }], command: "SELECT" };
    }
    return { rows: [], command: "SELECT" };
  } };
  await verifyOperation1PrivateBoundary(wire, "postgres"); assert.equal(probeSeen, true);
});

test("missing, NULL and malformed grant verdicts fail closed instead of treating them as false", async () => {
  for (const bad of [undefined, {}, { schema_acl: false, api: null, defaults: false }, { schema_acl: false, api: false },
    { schema_acl: false, api: false, defaults: "false" }, { schema_acl: false, api: true, defaults: false }]) {
    const wire: Operation1Wire = { async query(text) {
      return text.includes("SELECT nspname")
        ? { rows: [{ owner: "postgres" }, { owner: "postgres" }], command: "SELECT" }
        : { rows: bad ? [bad] : [], command: "SELECT" };
    } };
    await assert.rejects(verifyOperation1PrivateBoundary(wire, "postgres"), (error: unknown) => error instanceof Operation1Error && error.code === "GRANTS_REFUSED");
  }
});

test("catalog/query errors remain unverified, sanitized and non-retried", async () => {
  let attempts = 0;
  const client = { begin: async () => { attempts++; throw Object.assign(new Error("SYNTHETIC-PRIVATE-DIAGNOSTIC"), { code: "22P02" }); } } as unknown as postgres.Sql;
  await assert.rejects(verifyOperation1GrantPreflight(client, "postgres"), (error: unknown) => error instanceof Operation1GrantPreflightError
    && error.code === "GRANTS_UNVERIFIED" && !error.message.includes("SYNTHETIC-PRIVATE-DIAGNOSTIC"));
  assert.equal(attempts, 1);
});
