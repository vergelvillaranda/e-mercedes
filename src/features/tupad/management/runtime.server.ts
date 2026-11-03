import "server-only";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { readTupadRuntimeConfiguration } from "./runtime-configuration";
import { verifyTupadRuntimeRole } from "./runtime-policy.server";
import * as foundation from "@/db/schema";
import { TupadPersistenceError } from "../persistence/errors";

let connection: { client: ReturnType<typeof postgres>; db: ReturnType<typeof drizzle<typeof foundation>> } | undefined;

/** Dedicated application credentials only. Never fall back to owner/maintenance credentials. */
export async function getTupadRuntimeDatabase() {
  if (!process.env.TUPAD_DATABASE_URL) throw new TupadPersistenceError("unavailable");
  if (!connection) {
    const config = readTupadRuntimeConfiguration(process.env);
    const client = postgres(config.connectionUrl, { ssl: config.ssl, prepare: false, max: 2, connect_timeout: 10, idle_timeout: 20, onnotice() {} });
    connection = { client, db: drizzle(client, { schema: foundation, logger: false }) };
  }
  await verifyTupadRuntimeRole(connection.client);
  return connection.db;
}
