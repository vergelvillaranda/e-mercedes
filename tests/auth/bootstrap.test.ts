import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { bootstrapIdentitySchema } from "../../scripts/bootstrap-input";
import { BootstrapFailure, runBootstrap } from "../../scripts/bootstrap-workflow";

const identity = { email: "operator@example.invalid", username: "test.operator", fullName: "Test Operator", password: "synthetic-test-only-input" };
test("bootstrap input uses canonical username and strong password bounds", () => {
  assert.ok(bootstrapIdentitySchema.safeParse(identity).success);
  assert.equal(bootstrapIdentitySchema.safeParse({ ...identity, username: "UPPER" }).success, false);
  assert.equal(bootstrapIdentitySchema.safeParse({ ...identity, password: "short" }).success, false);
});
test("bootstrap enables Auth only AFTER durable profile provision", async () => {
  const events: string[] = [];
  await runBootstrap(identity, { provision: async (_, mark) => { mark(); events.push("committed_profile"); },
    enableAuthIdentity: async () => { events.push("enabled_auth"); } });
  assert.deepEqual(events, ["committed_profile", "enabled_auth"]);
});
test("existing admin refusal does not create or enable an identity", async () => {
  let enabled = false;
  await assert.rejects(runBootstrap(identity, { provision: async () => { throw new Error("existing admin"); },
    enableAuthIdentity: async () => { enabled = true; } }), (error: unknown) => error instanceof BootstrapFailure && !error.recoveryRequired);
  assert.equal(enabled, false);
});
test("ambiguous creation or profile failure requires review; identity stays banned", async () => {
  let enabled = false;
  await assert.rejects(runBootstrap(identity, { provision: async (_, mark) => { mark(); throw new Error("synthetic sensitive provider error"); },
    enableAuthIdentity: async () => { enabled = true; } }), (error: unknown) => error instanceof BootstrapFailure && error.recoveryRequired && !error.message.includes("sensitive"));
  assert.equal(enabled, false);
});
test("unban failure explicitly reports cross-system recovery requirement", async () => {
  await assert.rejects(runBootstrap(identity, { provision: async (_, mark) => { mark(); },
    enableAuthIdentity: async () => { throw new Error("synthetic sensitive provider error"); } }),
  (error: unknown) => error instanceof BootstrapFailure && error.recoveryRequired);
});
test("Admin authentication preflight failure never reaches identity activation", async () => {
  let enabled = false;
  await assert.rejects(runBootstrap(identity, {
    provision: async (_, _mark, stage) => { stage("supabase_admin_authentication"); throw new Error("PRIVATE_KEY_SENTINEL"); },
    enableAuthIdentity: async () => { enabled = true; },
  }), (error: unknown) => {
    assert.ok(error instanceof BootstrapFailure);
    assert.equal(error.stage, "supabase_admin_authentication");
    assert.equal(error.code, "admin_api_authentication_failed");
    assert.equal(error.recoveryRequired, false);
    assert.ok(!error.message.includes("PRIVATE_KEY_SENTINEL"));
    return true;
  });
  assert.equal(enabled, false);
});
for (const stage of ["auth_identity_creation", "application_profile_creation", "database_commit", "rollback_cleanup"] as const) {
  test(`failure at ${stage} keeps identity banned and requires reconciliation`, async () => {
    let enabled = false;
    await assert.rejects(runBootstrap(identity, {
      provision: async (_, mark, setStage) => { mark(); setStage(stage); throw new Error("PRIVATE_PROVIDER_ERROR_SENTINEL"); },
      enableAuthIdentity: async () => { enabled = true; },
    }), (error: unknown) => {
      assert.ok(error instanceof BootstrapFailure);
      assert.equal(error.stage, stage);
      assert.equal(error.recoveryRequired, true);
      assert.ok(!error.message.includes("PRIVATE_PROVIDER_ERROR_SENTINEL"));
      return true;
    });
    assert.equal(enabled, false);
  });
}
test("typed failure cannot downgrade recovery after creation attempt", async () => {
  await assert.rejects(runBootstrap(identity, {
    provision: async (_, mark) => { mark(); throw new BootstrapFailure(false, "supabase_admin_authentication", "admin_api_authentication_failed"); },
    enableAuthIdentity: async () => { assert.fail("Must stay banned"); },
  }), (error: unknown) => error instanceof BootstrapFailure && error.stage === "supabase_admin_authentication" && error.recoveryRequired);
});
test("CLI provisioning contract keeps banned creation, commit ordering and no automatic deletion", () => {
  // Inspect source, never import the executable CLI or make a provider request.
  const source = readFileSync(new URL("../../scripts/auth-bootstrap.ts", import.meta.url), "utf8");
  assert.match(source, /ban_duration: "876000h"/);
  assert.match(source, /ban_duration: "none"/);
  assert.match(source, /database\.ssl\.rejectUnauthorized !== true/);
  assert.ok(source.indexOf("admin.auth.admin.listUsers") < source.indexOf("admin.auth.admin.createUser"));
  assert.ok(source.indexOf("markCreationAttempt();") < source.indexOf("admin.auth.admin.createUser"));
  assert.ok(source.indexOf("setStage(\"database_commit\")") < source.indexOf("enableAuthIdentity: async"));
  assert.match(source, /callbackFailed && error !== callbackFailure/);
  assert.match(source, /database_rollback_unconfirmed/);
  assert.match(source, /withCleanupFailure\(failure\)/);
  assert.doesNotMatch(source, /deleteUser|rejectUnauthorized:\s*false|writeFile|appendFile|NEXT_PUBLIC_.*SECRET/);
});
