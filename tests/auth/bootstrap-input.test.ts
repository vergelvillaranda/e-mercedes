import assert from "node:assert/strict";
import test from "node:test";
import { collectBootstrapIdentity, confirmBootstrapPassword, validateBootstrapIdentity } from "../../scripts/bootstrap-input";
import { BootstrapFailure, sanitizeBootstrapFailure, withCleanupFailure, type BootstrapStage, type IdentityDiagnostic } from "../../scripts/bootstrap-diagnostics";

const identity = { email: "operator@example.invalid", username: "test.operator", fullName: "Test Operator", password: "synthetic-test-only-input" };
const failureCode = (field: string, code: string) => (error: unknown) => {
  assert.ok(error instanceof BootstrapFailure);
  assert.equal(error.stage, "identity_input_validation");
  assert.deepEqual(error.diagnostics, [{ field, code }]);
  return true;
};

test("valid identity is accepted without changing username or password", () => {
  assert.deepEqual(validateBootstrapIdentity(identity), identity);
});
for (const [name, value, code] of [
  ["invalid email", "not-an-email", "invalid_email"],
  ["email leading whitespace", " operator@example.invalid", "email_has_surrounding_whitespace"],
  ["email trailing whitespace", "operator@example.invalid\n", "email_has_surrounding_whitespace"],
  ["email length limit", `${"a".repeat(245)}@example.invalid`, "email_too_long"],
] as const) {
  test(name, () => assert.throws(() => validateBootstrapIdentity({ ...identity, email: value }), failureCode("email", code)));
}
for (const username of ["UPPER", "with space", " starts", "ends ", "ab", "a".repeat(65), ".starts", "usér"]) {
  test(`canonical username rejects ${JSON.stringify(username)}`, () => {
    assert.throws(() => validateBootstrapIdentity({ ...identity, username }), failureCode("username", "invalid_username_format"));
  });
}
for (const username of ["abc", "0.a_b-c", "a".repeat(64)]) {
  test(`canonical username boundary ${username.length} is accepted`, () => {
    assert.equal(validateBootstrapIdentity({ ...identity, username }).username, username);
  });
}
test("full name trims surrounding whitespace and preserves legitimate Unicode", () => {
  assert.equal(validateBootstrapIdentity({ ...identity, fullName: "  María 李 👩🏽‍💻  " }).fullName, "María 李 👩🏽‍💻");
});
test("full name cannot be empty after trim", () => {
  assert.throws(() => validateBootstrapIdentity({ ...identity, fullName: " \t\n " }), failureCode("fullName", "full_name_empty"));
});
test("full name length is measured after trim", () => {
  assert.equal(validateBootstrapIdentity({ ...identity, fullName: ` ${"a".repeat(200)} ` }).fullName.length, 200);
  assert.throws(() => validateBootstrapIdentity({ ...identity, fullName: "a".repeat(201) }), failureCode("fullName", "full_name_too_long"));
});
for (const length of [15, 16, 128, 129]) {
  test(`password boundary ${length}`, () => {
    const input = { ...identity, password: "a".repeat(length) };
    if (length === 15 || length === 129) assert.throws(() => validateBootstrapIdentity(input), failureCode("password", length === 15 ? "password_too_short" : "password_too_long"));
    else assert.equal(validateBootstrapIdentity(input).password, input.password);
  });
}
test("password whitespace, Unicode and BOM are not trimmed or normalized", () => {
  const password = "\ufeff  café e\u0301 🔐\t\n   ";
  assert.equal(validateBootstrapIdentity({ ...identity, password }).password, password);
  assert.doesNotThrow(() => confirmBootstrapPassword(password, password));
  assert.throws(() => confirmBootstrapPassword(password, password.trim()), (error: unknown) => error instanceof BootstrapFailure && error.code === "password_confirmation_mismatch");
});
test("invalid initial identity never requests password confirmation", async () => {
  const labels: string[] = [];
  const values = [identity.email, identity.username, identity.fullName, "short"];
  await assert.rejects(collectBootstrapIdentity(async (label) => { labels.push(label); return values.shift()!; }), failureCode("password", "password_too_short"));
  assert.equal(labels.length, 4);
  assert.ok(labels.every((label) => label !== "Confirm password"));
});
test("successful identity validation precedes hidden confirmation", async () => {
  const labels: string[] = [];
  const stages: BootstrapStage[] = [];
  const values = [identity.email, identity.username, identity.fullName, identity.password, identity.password];
  assert.deepEqual(await collectBootstrapIdentity(async (label, stage) => {
    labels.push(label); stages.push(stage); return values.shift()!;
  }), identity);
  assert.equal(labels.at(-1), "Confirm password");
  assert.equal(stages.at(-1), "password_confirmation");
});
test("password confirmation mismatch is a safe distinct failure", async () => {
  const values = [identity.email, identity.username, identity.fullName, identity.password, "different-hidden-value"];
  await assert.rejects(collectBootstrapIdentity(async () => values.shift()!), (error: unknown) => {
    assert.ok(error instanceof BootstrapFailure);
    assert.equal(error.stage, "password_confirmation");
    assert.match(error.message, /Password confirmation failed: passwords do not match/);
    assert.ok(!error.message.includes(identity.password));
    assert.ok(!error.message.includes("different-hidden-value"));
    return true;
  });
});
test("all invalid fields report only allowlisted field/reason data", () => {
  const secrets = { email: "private-email-sentinel", username: "PRIVATE_USERNAME_SENTINEL", fullName: " ", password: "PRIVATE_PW" };
  assert.throws(() => validateBootstrapIdentity(secrets), (error: unknown) => {
    assert.ok(error instanceof BootstrapFailure);
    assert.deepEqual(error.diagnostics.map(({ field }) => field), ["email", "username", "fullName", "password"]);
    const serialized = `${error.message} ${JSON.stringify(error)}`;
    for (const value of [secrets.email, secrets.username, secrets.password]) assert.ok(!serialized.includes(value));
    assert.match(error.message, /\^\[a-z0-9\]\[a-z0-9._-\]\{2,63\}\$/);
    return true;
  });
});
test("forged diagnostics cannot reflect credentials or raw errors", () => {
  const sentinel = "PRIVATE_KEY_URL_TOKEN_SENTINEL";
  const forged = [
    { field: "username", code: "invalid_username_format", value: sentinel },
    { field: sentinel, code: "invalid_email" },
    { field: "password", code: sentinel },
  ] as unknown as IdentityDiagnostic[];
  const failure = new BootstrapFailure(false, sentinel as BootstrapStage, sentinel as never, forged);
  assert.deepEqual(failure.diagnostics, [{ field: "username", code: "invalid_username_format" }]);
  assert.ok(!`${failure.message}${JSON.stringify(failure)}`.includes(sentinel));
  assert.equal("cause" in failure, false);
});
for (const stage of ["configuration_validation", "database_preconditions", "supabase_admin_authentication", "auth_identity_creation", "application_profile_creation", "database_commit", "auth_identity_activation", "rollback_cleanup"] as const) {
  test(`raw sensitive error sanitized at ${stage}`, () => {
    const sentinel = "PRIVATE_PASSWORD_KEY_DATABASE_TOKEN_SENTINEL";
    const failure = sanitizeBootstrapFailure(new Error(sentinel), true, stage);
    assert.equal(failure.stage, stage);
    assert.ok(!`${failure.message}${JSON.stringify(failure)}`.includes(sentinel));
    assert.equal("cause" in failure, false);
  });
}
test("cleanup diagnostics preserve original safe stage and recovery requirement", () => {
  const failure = withCleanupFailure(new BootstrapFailure(true, "application_profile_creation", "application_profile_creation_failed"));
  assert.equal(failure.stage, "application_profile_creation");
  assert.equal(failure.recoveryRequired, true);
  assert.match(failure.message, /rollback_cleanup\/connection_cleanup_failed/);
});
