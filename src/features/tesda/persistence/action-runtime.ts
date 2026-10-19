import "server-only";
import type { Database } from "@/db/connection";
import { TesdaPersistenceError } from "./errors";

/** Deliberately disabled. No environment switch, live singleton or owner fallback. */
export async function getTesdaActionDatabase(): Promise<Database> {
  throw new TesdaPersistenceError("unavailable");
}
