import { AccessError } from "@/lib/auth/policy";

export type PersistenceFailure = "validation" | "denied" | "duplicate" | "not_found" | "conflict" | "review_required" | "unavailable";
export class TupadPersistenceError extends Error {
  constructor(public readonly category: PersistenceFailure) { super("TUPAD operation could not be completed."); }
}
export type PersistenceResult<T> = { ok: true; data: T } | { ok: false; error: PersistenceFailure };
/** Never return/log messages, queries, parameters, constraints, causes or raw
 * driver objects. Unknown SQLSTATEs also collapse to a fixed category.
 */
export function sanitizeTupadFailure(error: unknown): PersistenceFailure {
  if (error instanceof TupadPersistenceError) return error.category;
  if (error instanceof AccessError) return error.reason === "unavailable" ? "unavailable" : "denied";
  const seen = new Set<unknown>();
  let current = error;
  for (let depth = 0; depth < 8 && current && typeof current === "object" && !seen.has(current); depth++) {
    seen.add(current);
    const value = current as { code?: unknown; cause?: unknown };
    if (value.code === "23505") return "duplicate";
    if (["40001", "40P01"].includes(String(value.code))) return "conflict";
    if (["23514", "22003", "22007", "22008", "22P02"].includes(String(value.code))) return "validation";
    current = value.cause;
  }
  return "unavailable";
}
