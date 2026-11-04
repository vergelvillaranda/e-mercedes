import "server-only";
import { applicationTable } from "@/db/namespace-sql";
import { sql, type SQLWrapper } from "drizzle-orm";
import type { TupadTransaction } from "../persistence/repository";
import { TupadPersistenceError } from "../persistence/errors";
import { tupadLifecycleEnabled } from "./lifecycle";

export function activeTupadRecord(record: SQLWrapper = sql`r.id`) {
  return tupadLifecycleEnabled() ? sql`NOT EXISTS(SELECT 1 FROM ${applicationTable("tupad_applicant_trash")} trash WHERE trash.record_id=${record} AND trash.restored_at IS NULL)` : sql`true`;
}
export async function assertActiveTupadRecord(tx: TupadTransaction, id: string) {
  if (!tupadLifecycleEnabled()) return;
  const rows = await tx.execute(sql`SELECT 1 FROM ${applicationTable("tupad_applicant_trash")} WHERE record_id=${id} AND restored_at IS NULL`);
  if (rows.length) throw new TupadPersistenceError("conflict");
}
