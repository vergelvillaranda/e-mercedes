import "server-only";
import type { Database } from "@/db/connection";
import { GipPersistenceError } from "./errors";

/** Deliberately disabled. No environment switch, live singleton or owner fallback. */
export async function getGipActionDatabase(): Promise<Database> {
  throw new GipPersistenceError("unavailable");
}
