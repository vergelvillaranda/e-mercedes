import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { readDatabaseEnvironment } from "./environment";
import * as schema from "./schema";

export function createDatabaseConnection(
  purpose: "runtime" | "administration",
) {
  const configuration = readDatabaseEnvironment(process.env, purpose);
  // max_pipeline is supported by installed Postgres.js but absent in its types.
  const options: postgres.Options<Record<string, postgres.PostgresType>> & {
    max_pipeline: number;
  } = {
    ssl: configuration.ssl,
    max: 1,
    max_pipeline: 1,
    prepare: false,
    fetch_types: false,
    idle_timeout: 20,
    connect_timeout: 10,
    max_lifetime: 60 * 30,
    onnotice: () => {},
    connection: { application_name: `e-peso-${purpose}`, TimeZone: "UTC" },
  };
  const client = postgres(configuration.connectionUrl, options);
  return { client, db: drizzle(client, { schema, logger: false }) };
}
export type DatabaseConnection = ReturnType<typeof createDatabaseConnection>;
export type Database = DatabaseConnection["db"];
