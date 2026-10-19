import "server-only";
import type { Database } from "@/db/connection";
import { JobReferralPersistenceError } from "./errors";

/** Deliberately disabled. No environment switch, live singleton or owner fallback. */
export async function getJobReferralActionDatabase(): Promise<Database> {
  throw new JobReferralPersistenceError("unavailable");
}
