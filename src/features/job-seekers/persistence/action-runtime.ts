import "server-only";
import type { Database } from "@/db/connection";
import { JobSeekerPersistenceError } from "./errors";

/** Deliberately disabled. No environment switch, live singleton or owner fallback. */
export async function getJobSeekerActionDatabase(): Promise<Database> {
  throw new JobSeekerPersistenceError("unavailable");
}
