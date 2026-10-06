import assert from "node:assert/strict";
import test from "node:test";
import {
  DatabaseConfigurationError,
  readDatabaseEnvironment,
} from "../../src/db/environment";
import { getDatabase } from "../../src/db";

// Syntactic fixtures only. These are never used to open a connection.
const fixture = "postgresql://test_user:fixture_only@localhost/test_database";

test("database import is lazy; invoking it without runtime configuration fails clearly", () => {
  const original = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  try {
    assert.throws(() => getDatabase(), /DATABASE_URL is required/);
  } finally {
    if (original !== undefined) process.env.DATABASE_URL = original;
  }
});

test("administration requires its own URL, never runtime credential fallback", () => {
  assert.throws(
    () => readDatabaseEnvironment({ DATABASE_URL: fixture }, "administration"),
    /DATABASE_MIGRATION_URL is required/,
  );
});

test("invalid configuration errors never echo credentials", () => {
  for (const value of [
    "https://test_user:secret_fixture@localhost/db",
    "postgresql://test_user:secret_fixture@/db",
    "postgresql://test_user:secret_fixture@localhost",
  ]) {
    assert.throws(
      () => readDatabaseEnvironment({ DATABASE_URL: value }),
      (error: unknown) => {
        assert.ok(error instanceof DatabaseConfigurationError);
        assert.ok(!error.message.includes("secret_fixture"));
        assert.ok(!error.message.includes(value));
        return true;
      },
    );
  }
});

test("TLS verifies certificates by default and supports an explicit CA", () => {
  const configuration = readDatabaseEnvironment({
    DATABASE_URL: fixture,
    DATABASE_SSL_CA: "fixture CA",
  });
  assert.deepEqual(configuration.ssl, {
    rejectUnauthorized: true,
    ca: "fixture CA",
  });
});

test("plaintext is allowed only by explicit opt-in on non-production loopback", () => {
  assert.equal(
    readDatabaseEnvironment({ DATABASE_URL: `${fixture}?sslmode=disable` }).ssl,
    false,
  );
  assert.throws(
    () =>
      readDatabaseEnvironment({
        DATABASE_URL: `${fixture}?sslmode=disable`,
        NODE_ENV: "production",
      }),
    /sslmode/,
  );
  assert.throws(
    () =>
      readDatabaseEnvironment({
        DATABASE_URL:
          "postgresql://test_user@remote.invalid/db?sslmode=disable",
      }),
    /sslmode/,
  );
  assert.throws(
    () =>
      readDatabaseEnvironment({ DATABASE_URL: `${fixture}?sslmode=require` }),
    /sslmode/,
  );
  assert.throws(
    () =>
      readDatabaseEnvironment({
        DATABASE_URL: `${fixture}?sslrootcert=ignored`,
      }),
    /only sslmode/,
  );
});

test("CLI credentials preserve percent-encoded user, password and database", () => {
  const configuration = readDatabaseEnvironment(
    {
      DATABASE_MIGRATION_URL:
        "postgresql://test%40user:fixture%2Fonly@localhost:5433/test%20database",
    },
    "administration",
  );
  assert.deepEqual(configuration.credentials, {
    host: "localhost",
    port: 5433,
    user: "test@user",
    password: "fixture/only",
    database: "test database",
  });
});
