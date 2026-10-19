import "server-only";
import type { Database } from "@/db/connection";
import { OfwPersistenceError } from "./errors";

/** Deliberately disabled. No environment switch, live singleton or owner fallback. */
export async function getOfwActionDatabase(): Promise<Database> {
  throw new OfwPersistenceError("unavailable");
}
