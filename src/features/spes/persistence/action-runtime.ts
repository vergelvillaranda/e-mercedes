import "server-only";
import type { Database } from "@/db/connection";
import { SpesPersistenceError } from "./errors";

/** Deliberately disabled. No environment switch, live singleton or owner fallback. */
export async function getSpesActionDatabase(): Promise<Database> {
  throw new SpesPersistenceError("unavailable");
}
