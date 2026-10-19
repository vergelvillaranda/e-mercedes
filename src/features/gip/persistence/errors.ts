import { AccessError } from "@/lib/auth/policy";

export type GipPersistenceFailure = "validation" | "denied" | "duplicate" | "not_found" | "conflict" | "unavailable";
export class GipPersistenceError extends Error {
  constructor(public readonly category: GipPersistenceFailure) { super("GIP operation could not be completed."); }
}
export type GipPersistenceResult<T> = { ok: true; data: T } | { ok: false; error: GipPersistenceFailure };

/** Fixed categories only; no messages, SQL, parameters, causes or raw logging. */
export function sanitizeGipFailure(error: unknown): GipPersistenceFailure {
  if (error instanceof GipPersistenceError) return error.category;
  if (error instanceof AccessError) return error.reason === "unavailable" ? "unavailable" : "denied";
  const seen = new Set<unknown>();
  let current = error;
  try {
    for (let depth = 0; depth < 8 && current && typeof current === "object" && !seen.has(current); depth++) {
      seen.add(current);
      const value = current as { code?: unknown; cause?: unknown };
      if (value.code === "23505") return "duplicate";
      if (value.code === "40001" || value.code === "40P01") return "conflict";
      if (typeof value.code === "string" && ["23514", "22003", "22007", "22008", "22P02", "22001"].includes(value.code)) return "validation";
      current = value.cause;
    }
  } catch { /* Even malformed diagnostics fail closed. */ }
  return "unavailable";
}
