import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { getTableConfig } from "drizzle-orm/pg-core";
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_KEYS,
  PROGRAM_KEYS,
  SYSTEM_ROLES,
} from "../../src/db/catalog";
import {
  accountStatus,
  auditLogs,
  permissions,
  positions,
  profiles,
  rolePermissions,
  roles,
  userProgramAssignments,
} from "../../src/db/schema";

const tables = [
  profiles,
  roles,
  permissions,
  rolePermissions,
  positions,
  userProgramAssignments,
  auditLogs,
];

test("only seven intended foundation tables exist, all in private app schema", () => {
  assert.deepEqual(tables.map((table) => getTableConfig(table).name).sort(), [
    "audit_logs",
    "permissions",
    "positions",
    "profiles",
    "role_permissions",
    "roles",
    "user_program_assignments",
  ]);
  for (const table of tables) {
    const configuration = getTableConfig(table);
    assert.equal(configuration.schema, "app");
    for (const column of configuration.columns) {
      assert.match(column.name, /^[a-z][a-z0-9_]*$/);
      if (column.name.endsWith("_at"))
        assert.equal(column.getSQLType(), "timestamp with time zone");
    }
  }
});

test("profile uses Auth UUID with no generated second identity or credentials", () => {
  assert.equal(profiles.id.getSQLType(), "uuid");
  assert.equal(profiles.id.primary, true);
  assert.equal(profiles.id.hasDefault, false);
  const identity = getTableConfig(profiles).foreignKeys.find(
    (key) => key.reference().columns[0] === profiles.id,
  );
  assert.ok(identity);
  assert.equal(
    getTableConfig(identity.reference().foreignTable).schema,
    "auth",
  );
  assert.equal(getTableConfig(identity.reference().foreignTable).name, "users");
  assert.equal(identity.onDelete, "restrict");
  assert.equal(profiles.accountStatus.default, "DISABLED");
  const names = getTableConfig(profiles).columns.map((column) => column.name);
  for (const forbidden of [
    "password",
    "password_hash",
    "salt",
    "email",
    "archived_at",
  ])
    assert.ok(!names.includes(forbidden));
  assert.deepEqual(accountStatus.enumValues, ["ACTIVE", "DISABLED"]);
});

test("unique keys and composite primary keys enforce duplication boundaries", () => {
  assert.ok(profiles.username.isUnique);
  assert.ok(roles.key.isUnique);
  assert.ok(permissions.key.isUnique);
  assert.ok(positions.key.isUnique);
  assert.deepEqual(
    getTableConfig(rolePermissions).primaryKeys[0].columns.map(
      (column) => column.name,
    ),
    ["role_id", "permission_id"],
  );
  assert.deepEqual(
    getTableConfig(userProgramAssignments).primaryKeys[0].columns.map(
      (column) => column.name,
    ),
    ["user_id", "program_key"],
  );
  assert.equal(getTableConfig(userProgramAssignments).checks.length, 1);
  assert.equal(PROGRAM_KEYS.length, 10);
});

test("audit is append-only shaped, actor history is retained, system actors explicit", () => {
  const configuration = getTableConfig(auditLogs);
  assert.ok(
    !configuration.columns.some((column) => column.name === "updated_at"),
  );
  assert.equal(configuration.foreignKeys[0].onDelete, "restrict");
  assert.ok(
    configuration.checks.some(
      (check) => check.name === "audit_logs_actor_consistent",
    ),
  );
  assert.equal(configuration.foreignKeys.length, 1); // no polymorphic entity FK
  assert.equal(auditLogs.oldValues.getSQLType(), "jsonb");
  assert.equal(auditLogs.ipAddress.getSQLType(), "inet");
});

test("default grants are canonical, unique and conservatively separate powers", () => {
  assert.equal(new Set(PERMISSION_KEYS).size, PERMISSION_KEYS.length);
  for (const key of PERMISSION_KEYS)
    assert.match(key, /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/);
  assert.deepEqual(
    Object.keys(DEFAULT_ROLE_PERMISSIONS).sort(),
    SYSTEM_ROLES.map((role) => role.key).sort(),
  );
  assert.deepEqual(DEFAULT_ROLE_PERMISSIONS.SUPER_ADMIN, PERMISSION_KEYS);
  for (const grants of Object.values(DEFAULT_ROLE_PERMISSIONS)) {
    assert.equal(new Set(grants).size, grants.length);
    for (const key of grants) assert.ok(PERMISSION_KEYS.includes(key));
  }
  for (const role of ["ADMIN", "STAFF", "ENCODER", "VIEWER"] as const) {
    for (const reserved of [
      "users.create",
      "users.update",
      "users.disable",
      "users.assign_role",
      "settings.manage",
    ] as const)
      assert.ok(!DEFAULT_ROLE_PERMISSIONS[role].includes(reserved));
  }
  assert.ok(DEFAULT_ROLE_PERMISSIONS.ADMIN.includes("users.view"));
  assert.ok(!DEFAULT_ROLE_PERMISSIONS.ENCODER.includes("tupad.archive"));
  assert.ok(!DEFAULT_ROLE_PERMISSIONS.STAFF.includes("tupad.export"));
  assert.ok(
    DEFAULT_ROLE_PERMISSIONS.VIEWER.every(
      (key) => key.endsWith(".view") || key === "search.use",
    ),
  );
});

test("committed migrations match foundation scope and include integrity guards", () => {
  const filenames = readdirSync("drizzle")
    .filter((name) => name.endsWith(".sql"))
    .sort();
  assert.equal(filenames.length, 2);
  const initial = readFileSync(`drizzle/${filenames[0]}`, "utf8");
  const guards = readFileSync(`drizzle/${filenames[1]}`, "utf8");
  assert.equal((initial.match(/CREATE TABLE /g) ?? []).length, 7);
  assert.match(
    initial,
    /REFERENCES "auth"\."users"\("id"\) ON DELETE restrict/,
  );
  assert.doesNotMatch(initial, /CREATE (?:SCHEMA|TABLE) "auth"/);
  assert.doesNotMatch(
    initial,
    /CREATE TABLE .*"(?:people|tupad_applicants|spes_applicants|records)"/,
  );
  assert.match(guards, /BEFORE UPDATE OR DELETE ON "app"\."audit_logs"/);
  assert.match(guards, /BEFORE TRUNCATE ON "app"\."audit_logs"/);
  assert.match(guards, /REVOKE ALL ON SCHEMA/);
  assert.match(guards, /touch_updated_at/);
  assert.match(guards, /protect_system_roles/);
  assert.doesNotMatch(initial + guards, /CREATE POLICY/);
});
