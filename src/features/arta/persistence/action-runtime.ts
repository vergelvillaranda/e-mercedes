import "server-only";
import type { Database } from "@/db/connection";
import { ArtaPersistenceError } from "./errors";

/** Deliberately disabled. No environment switch, live singleton or owner fallback. */
export async function getArtaActionDatabase(): Promise<Database> {
  throw new ArtaPersistenceError("unavailable");
}
