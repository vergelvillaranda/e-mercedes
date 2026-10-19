import "server-only";
import type { Database } from "@/db/connection";
import { CdspPersistenceError } from "./errors";

/** Deliberately disabled. No environment switch, live singleton or owner fallback. */
export async function getCdspActionDatabase(): Promise<Database> {
  throw new CdspPersistenceError("unavailable");
}
