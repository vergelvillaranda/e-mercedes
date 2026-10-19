import "server-only";
import type { Database } from "@/db/connection";
import { TupadPersistenceError } from "./errors";

/** Deliberately unbound. No getDatabase(), URL/env switch or owner fallback.
 * ONLY the isolated Next fixture replaces this module at build time with its
 * verified private-socket adapter. A live binding requires separate approval.
 */
export async function getTupadActionDatabase(): Promise<Database> {
  throw new TupadPersistenceError("unavailable");
}
