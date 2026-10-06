import { loadEnvConfig } from "@next/env";
import { defineConfig } from "drizzle-kit";
import { readDatabaseEnvironment } from "./src/db/environment";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production", {
  info() {},
  error() {},
});
// Generation/checking is offline. Only Studio needs a configured connection;
// applying migrations uses our redacting, TLS-verified CLI wrapper instead.
const needsConnection = process.argv.includes("studio");
const configuration = needsConnection
  ? readDatabaseEnvironment(process.env, "administration")
  : undefined;

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  schemaFilter: ["app"],
  migrations: { schema: "drizzle", table: "__drizzle_migrations" },
  ...(configuration
    ? {
        dbCredentials: { ...configuration.credentials, ssl: configuration.ssl },
      }
    : {}),
  strict: true,
  verbose: false,
});
