import { loadEnvConfig } from "@next/env";
import { DatabaseConfigurationError } from "../src/db/environment";

export function loadDatabaseEnvironment() {
  loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production", {
    info() {},
    error() {},
  });
}

export function reportDatabaseFailure(error: unknown, operation: string) {
  // PostgreSQL/Drizzle errors can embed SQL parameters and personal data.
  // Never dump raw errors or stack traces from maintenance commands.
  console.error(
    error instanceof DatabaseConfigurationError
      ? error.message
      : `${operation} failed. Check server configuration, connectivity, privileges and migration state. Raw database details were suppressed.`,
  );
  process.exitCode = 1;
}
