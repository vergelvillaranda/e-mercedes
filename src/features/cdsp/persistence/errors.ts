import { AccessError } from "@/lib/auth/policy";

export type CdspPersistenceFailure = "validation" | "denied" | "duplicate" | "not_found" | "conflict" | "unavailable";
export class CdspPersistenceError extends Error {
  constructor(public readonly category: CdspPersistenceFailure) { super("CDSP operation could not be completed."); }
}
export type CdspPersistenceResult<T> = { ok: true; data: T } | { ok: false; error: CdspPersistenceFailure };

/** Fixed categories only; no messages, SQL, parameters, causes or raw logging. */
export function sanitizeCdspFailure(error: unknown): CdspPersistenceFailure {
  if (error instanceof CdspPersistenceError) return error.category;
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

export function getCdspSqlState(error: unknown): string | undefined {
  const seen = new Set<object>();
  let current = error;
  for (let depth = 0; depth < 8 && current && typeof current === "object" && !seen.has(current); depth++) {
    seen.add(current);
    const value = current as { code?: unknown; cause?: unknown };
    if (typeof value.code === "string" && /^[0-9A-Z]{5}$/.test(value.code)) return value.code;
    current = value.cause;
  }
  return undefined;
}

export function getCdspDiagnosticFields(error: unknown): Record<string, string> {
  const seen = new Set<object>();
  const fields: Record<string, string> = {};
  let current = error;
  for (let depth = 0; depth < 8 && current && typeof current === "object" && !seen.has(current); depth++) {
    seen.add(current);
    const value = current as Record<string, unknown> & { cause?: unknown };
    for (const [source, target] of [
      ["schema_name", "schema"],
      ["table_name", "table"],
      ["column_name", "column"],
      ["constraint_name", "constraint"],
      ["routine", "routine"],
    ] as const) {
      const field = value[source];
      if (!(target in fields) && typeof field === "string" && /^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(field)) {
        fields[target] = field;
      }
    }
    current = value.cause;
  }
  return fields;
}

export function getCdspPermissionTarget(error: unknown): Record<string, string> {
  const seen = new Set<object>();
  let current = error;
  for (let depth = 0; depth < 8 && current && typeof current === "object" && !seen.has(current); depth++) {
    seen.add(current);
    const value = current as { message?: unknown; cause?: unknown };
    if (typeof value.message === "string") {
      const match = /^permission denied for (schema|table|relation|sequence|column|function|type)(?:\s+(.+))?$/i.exec(value.message);
      if (match) {
        const target = match[2]?.replaceAll('"', "");
        const fields = { permissionKind: match[1].toLowerCase() };
        if (target && /^[A-Za-z_][A-Za-z0-9_]{0,62}(?:\.[A-Za-z_][A-Za-z0-9_]{0,62})?$/.test(target)) {
          return { ...fields, permissionObject: target };
        }
        return fields;
      }
    }
    current = value.cause;
  }
  return {};
}
