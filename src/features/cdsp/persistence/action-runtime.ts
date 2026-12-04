import "server-only";
import { createHash } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "@/db/schema";
import { readDatabaseEnvironment } from "@/db/environment";
import { applicationNamespace, cdspRuntimeRole } from "@/db/namespace";
import type { Database } from "@/db/connection";
import { CdspPersistenceError } from "./errors";
import { verifyCdspRuntimeRole } from "./runtime-policy.server";

type RuntimeConnection = { client: ReturnType<typeof postgres>; db: Database };
const runtimeGlobal = globalThis as typeof globalThis & {
  ePesoCdspPool?: { key: string; connection: RuntimeConnection };
};

/** Uses only the dedicated CDSP runtime login; never the migration or owner URL. */
export async function getCdspActionDatabase(): Promise<Database> {
  try {
    if (applicationNamespace !== "app" || !process.env.CDSP_DATABASE_URL) throw new Error();
    const config = readDatabaseEnvironment({
      DATABASE_URL: process.env.CDSP_DATABASE_URL,
      DATABASE_SSL_CA: process.env.DATABASE_SSL_CA,
      NODE_ENV: process.env.NODE_ENV,
    });
    const user = config.credentials.user;
    if (!(user === cdspRuntimeRole || new RegExp(`^${cdspRuntimeRole}\\.[a-z0-9_-]+$`).test(user)) || !config.credentials.password) {
      throw new Error();
    }
    const key = createHash("sha256").update([config.connectionUrl, process.env.DATABASE_SSL_CA, applicationNamespace].join("\n")).digest("hex");
    if (runtimeGlobal.ePesoCdspPool && runtimeGlobal.ePesoCdspPool.key !== key) {
      void runtimeGlobal.ePesoCdspPool.connection.client.end({ timeout: 5 }).catch(() => {});
      runtimeGlobal.ePesoCdspPool = undefined;
    }
    const pool = runtimeGlobal.ePesoCdspPool ??= {
      key,
      connection: (() => {
        const client = postgres(config.connectionUrl, {
          ssl: config.ssl,
          max: 2,
          prepare: false,
          fetch_types: false,
          idle_timeout: 60,
          connect_timeout: 10,
          max_lifetime: 60 * 30,
          onnotice: () => {},
          connection: { application_name: "e-peso-cdsp", TimeZone: "UTC" },
        });
        return { client, db: drizzle(client, { schema, logger: false }) };
      })(),
    };
    await verifyCdspRuntimeRole(pool.connection.client);
    return pool.connection.db;
  } catch (error) {
    if (error instanceof CdspPersistenceError) throw error;
    throw new CdspPersistenceError("unavailable");
  }
}
