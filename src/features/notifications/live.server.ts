import "server-only";
import { applicationTable } from "@/db/namespace-sql";
import { sql } from "drizzle-orm";
import type { AuthorizationContext } from "@/lib/auth/types";
import { canPerformProgramOperation } from "@/lib/auth/policy";
import { getTupadRuntimeDatabase } from "@/features/tupad/management/runtime.server";
import { canManageTupadTrash, tupadLifecycleEnabled } from "@/features/tupad/management/lifecycle";
import type { TupadTransaction } from "@/features/tupad/persistence/repository";
import { LIVE_NOTIFICATION_PAYLOAD, type LiveNotification } from "./model";

export function notificationScope(context: AuthorizationContext) {
  if (!canPerformProgramOperation(context, "TUPAD", "tupad.view")) return sql`false`;
  return canManageTupadTrash(context, "archive") || canManageTupadTrash(context, "restore") ? sql`true` : sql`e.action NOT IN ('deleted','restored','permanently_deleted')`;
}
export async function readTupadNotifications(tx: TupadTransaction, context: AuthorizationContext): Promise<LiveNotification[]> {
  if (!canPerformProgramOperation(context, "TUPAD", "tupad.view")) return [];
  const rows=await tx.execute<{ id:string; event:string; actor:string; occurredAt:string; unread:boolean }>(sql`
    SELECT e.id,e.action AS event,p.full_name AS actor,e.created_at::text AS "occurredAt",n.event_id IS NULL AS unread
    FROM ${applicationTable("tupad_activity_events")} e JOIN ${applicationTable("profiles")} p ON p.id=e.actor_id
    LEFT JOIN ${applicationTable("tupad_notification_reads")} n ON n.event_id=e.id AND n.user_id=${context.user.id}
    WHERE ${notificationScope(context)} ORDER BY e.created_at DESC,e.id DESC LIMIT 50`);
  return Array.from(rows).map(row=>LIVE_NOTIFICATION_PAYLOAD.parse({...row,occurredAt:new Date(row.occurredAt).toISOString(),module:"TUPAD",source:"database"}));
}
export async function getTupadNotifications(context:AuthorizationContext) {
  if (!tupadLifecycleEnabled() || !canPerformProgramOperation(context,"TUPAD","tupad.view")) return [];
  const db=await getTupadRuntimeDatabase();
  return db.transaction(tx=>readTupadNotifications(tx,context),{accessMode:"read only",isolationLevel:"repeatable read"});
}

export async function markNotificationReads(tx:TupadTransaction,context:AuthorizationContext,ids:readonly string[]) {
  if(!canPerformProgramOperation(context,"TUPAD","tupad.view"))throw new Error("NOTIFICATION_ACCESS_DENIED");
  if(!ids.length)return;
  await tx.execute(sql`INSERT INTO ${applicationTable("tupad_notification_reads")}(user_id,event_id)
    SELECT ${context.user.id}::uuid,e.id FROM ${applicationTable("tupad_activity_events")} e WHERE e.id IN (${sql.join(ids.map(id=>sql`${id}::uuid`),sql`,` )}) AND ${notificationScope(context)}
    ON CONFLICT(user_id,event_id) DO NOTHING`);
}
