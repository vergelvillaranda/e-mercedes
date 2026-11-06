import "server-only";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { readTupadRuntimeConfiguration } from "./runtime-configuration";
import { verifyTupadRuntimeRole,verifyTupadLifecycleRole } from "./runtime-policy.server";
import { tupadLifecycleEnabled } from "./lifecycle";
import * as foundation from "@/db/schema";
import { TupadPersistenceError } from "../persistence/errors";

let connection: { client: ReturnType<typeof postgres>; db: ReturnType<typeof drizzle<typeof foundation>> } | undefined;

/** Dedicated application credentials only. Never fall back to owner/maintenance credentials. */
export async function getTupadRuntimeDatabase() {
  if (!process.env.TUPAD_DATABASE_URL) throw new TupadPersistenceError("unavailable");
  if (!connection) {
    const config = readTupadRuntimeConfiguration(process.env);
    // Supavisor transaction pooling must not interleave readiness queries and BEGIN.
    const options: postgres.Options<Record<string, postgres.PostgresType>> & { max_pipeline: number } = {
      ssl: config.ssl, prepare: false, fetch_types: false, max: 2, max_pipeline: 1, connect_timeout: 10, idle_timeout: 20, onnotice() {},
    };
    const client = postgres(config.connectionUrl, options);
    connection = { client, db: drizzle(client, { schema: foundation, logger: false }) };
  }
  await verifyTupadRuntimeRole(connection.client);
  if(tupadLifecycleEnabled())await verifyTupadLifecycleRole(connection.client);
  return connection.db;
}
