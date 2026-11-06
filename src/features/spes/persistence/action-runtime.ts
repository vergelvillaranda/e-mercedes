import "server-only";
import type { Database } from "@/db/connection";
import { SpesPersistenceError } from "./errors";
import { isSpesStagingEnabled } from "@/config/release";
import { getTupadRuntimeDatabase } from "@/features/tupad/management/runtime.server";
import { sql } from "drizzle-orm";
import { applicationTable } from "@/db/namespace-sql";

/** Staging only; reuse the verified restricted connection, never an owner fallback. */
export async function getSpesActionDatabase(): Promise<Database> {
  if (!isSpesStagingEnabled()) throw new SpesPersistenceError("unavailable");
  const db = await getTupadRuntimeDatabase();
  await db.execute(sql`SELECT id,student_name,school,assigned_employer,allowance,application_status,version FROM ${applicationTable("spes_applications")} LIMIT 0`);
  return db;
}
