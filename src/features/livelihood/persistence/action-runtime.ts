import "server-only";
import type { Database } from "@/db/connection";
import { LivelihoodPersistenceError } from "./errors";

/** Deliberately disabled. No environment switch, live singleton or owner fallback. */
export async function getLivelihoodActionDatabase(): Promise<Database> {
  throw new LivelihoodPersistenceError("unavailable");
}
