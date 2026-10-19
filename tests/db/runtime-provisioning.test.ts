import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runtimeRights } from "../../src/db/integration/candidates";
import { spesRuntimeProvisioningPlan } from "../../src/db/integration/runtime-provisioning";

const target = { database: "sp_fixture_0123456789", runtimeRole: "sp_runtime_0123456789", maintenanceRole: "sp_owner_0123456789" };
test("SPES provisioning is deterministic, scoped and does not activate credentials or migrations", () => {
  const journal = readFileSync("drizzle/meta/_journal.json");
  const plan = spesRuntimeProvisioningPlan(process.cwd(), target);
  assert.deepEqual(plan, spesRuntimeProvisioningPlan(process.cwd(), target));
  assert.equal(plan.foundationHashes.length, 2);
  assert.equal(plan.candidateHash, "68fb685b72c6b8e099a6cf554d52f5d804da23b0866e1ad1cd337d1cdeb3f893");
  assert.match(plan.prepareSql, /CREATE ROLE .* NOLOGIN PASSWORD NULL NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT/);
  for (const [table, matrix] of Object.entries(runtimeRights(["spes"]))) for (const [right, columns] of Object.entries(matrix)) {
    const projection = columns.map(column => `"${column}"`).join(", ");
    assert.ok(plan.prepareSql.includes(`GRANT ${right.toUpperCase()} (${projection}) ON TABLE app."${table}" TO "${target.runtimeRole}";`));
    assert.ok(plan.revokeSql.includes(`REVOKE ${right.toUpperCase()} (${projection}) ON TABLE app."${table}" FROM "${target.runtimeRole}" RESTRICT;`));
  }
  assert.doesNotMatch(plan.prepareSql, /GRANT (?:ALL|DELETE|TRUNCATE)|GRANT .*SEQUENCE|ALTER DEFAULT PRIVILEGES|CREATE TABLE|CREATE TYPE/);
  assert.deepEqual(readFileSync("drizzle/meta/_journal.json"), journal);
});
test("provisioning refuses injected, managed, duplicate and extra-field targets without exposing input", () => {
  for (const changes of [{ runtimeRole: "postgres" }, { runtimeRole: "service_role" }, { runtimeRole: target.maintenanceRole }, { database: "postgres'; --" }, { maintenanceRole: "untrusted\nname" }, { database: "x" }, { unexpectedPassword: "SYNTHETIC_SECRET" }]) {
    assert.throws(() => spesRuntimeProvisioningPlan(process.cwd(), { ...target, ...changes }), { message: "RUNTIME_PROVISIONING_TARGET_INVALID" });
  }
});
test("PUBLIC restrictions fail closed instead of global remediation; disable preserves records", () => {
  const plan = spesRuntimeProvisioningPlan(process.cwd(), target);
  assert.match(plan.prepareSql, /PUBLIC_OR_INHERITED_DDL_REVIEW_REQUIRED/);
  assert.match(plan.prepareSql, /has_database_privilege\([^;]+CREATE,TEMP/);
  assert.match(plan.activationSql, /SECURE_CREDENTIAL_INSTALLATION_REQUIRED/);
  assert.match(plan.activationSql, /rolpassword LIKE 'SCRAM-SHA-256\$%'/);
  assert.match(plan.disableSql, /NOLOGIN PASSWORD NULL/);
  assert.match(plan.revokeSql, /DISABLE_RUNTIME_FIRST/);
  for (const sql of [plan.prepareSql, plan.activationSql, plan.disableSql, plan.revokeSql]) {
    assert.doesNotMatch(sql, /(?:FROM|TO) PUBLIC|DROP (?:ROLE|TABLE|SCHEMA|DATABASE|OWNED)|DELETE FROM|TRUNCATE TABLE|pg_terminate_backend/);
  }
  assert.ok(plan.hostedBlockers.length > 0);
});
