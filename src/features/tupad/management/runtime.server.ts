import "server-only";
import { cache } from "react";
import { createHash } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { readTupadRuntimeConfiguration } from "./runtime-configuration";
import { verifyTupadRuntimeRole, verifyTupadLifecycleRole } from "./runtime-policy.server";
import { tupadLifecycleEnabled } from "./lifecycle";
import * as foundation from "@/db/schema";
import { TupadPersistenceError } from "../persistence/errors";

type RuntimeConnection={client:ReturnType<typeof postgres>;db:ReturnType<typeof drizzle<typeof foundation>>};
// Pool sockets may survive development HMR. No authorization or row data is stored.
const runtimeGlobal=globalThis as typeof globalThis&{ePesoTupadPool?:{key:string;connections:RuntimeConnection[]}};

/** Dedicated application credentials only. Never fall back to owner/maintenance credentials. */
export const getTupadRuntimeDatabase = cache(async () => {
  if (!process.env.TUPAD_DATABASE_URL) throw new TupadPersistenceError("unavailable");
  const config = readTupadRuntimeConfiguration(process.env);
  const key=createHash("sha256").update([config.connectionUrl,process.env.DATABASE_SSL_CA,process.env.APP_DATABASE_SCHEMA??"app"].join("\n")).digest("hex");
  if(runtimeGlobal.ePesoTupadPool&&runtimeGlobal.ePesoTupadPool.key!==key){
    for(const connection of runtimeGlobal.ePesoTupadPool.connections)void connection.client.end({timeout:5}).catch(()=>{});
    runtimeGlobal.ePesoTupadPool=undefined;
  }
  const pool=runtimeGlobal.ePesoTupadPool??= {key,connections:[]};
  // Let the driver reserve transactions on its native two-connection pool.
  const slot=0;
  if (!pool.connections[slot]) {
    const options: postgres.Options<Record<string, postgres.PostgresType>> = {
      ssl: config.ssl, prepare: false, fetch_types: false, max: 2, connect_timeout: 10, idle_timeout: 60, max_lifetime:60*30, onnotice() {},
    };
    const client = postgres(config.connectionUrl, options);
    pool.connections[slot] = {client, db: drizzle(client, { schema: foundation, logger: false }) };
  }
  const connection=pool.connections[slot];
  await verifyTupadRuntimeRole(connection.client);
  if(tupadLifecycleEnabled())await verifyTupadLifecycleRole(connection.client);
  return connection.db;
});
