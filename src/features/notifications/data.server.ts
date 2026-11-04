import "server-only";
import type { AuthorizationContext } from "@/lib/auth/types";
import { canPerformProgramOperation, hasPermission } from "@/lib/auth/policy";
import { protectedRoutes } from "@/lib/auth/routes";
import { NOTIFICATION_DESTINATIONS, DEMO_NOTIFICATION_PAYLOAD, type DemoNotification } from "./model";

/** Caller supplies a verified server context. Unauthorized scopes are excluded
 * before payload creation/serialization, not merely hidden in a client list.
 * No audit query, employee identity, record data or provider connection.
 */
export function getDemoNotifications(context: AuthorizationContext, reference = new Date().toISOString()): DemoNotification[] {
  if (context.profile.accountStatus !== "ACTIVE" || context.profile.id !== context.user.id || !Number.isFinite(Date.parse(reference))) return [];
  return Object.entries(NOTIFICATION_DESTINATIONS).flatMap(([module, destination], index) => {
    const rule = protectedRoutes[destination.href];
    if (!rule || !(rule.program ? canPerformProgramOperation(context, rule.program, rule.permission) : hasPermission(context, rule.permission))) return [];
    return [DEMO_NOTIFICATION_PAYLOAD.parse({ id: `demo-activity-${module.toLowerCase()}`, module,
      event: index % 3 === 0 ? "created" : index % 3 === 1 ? "updated" : "status_changed",
      occurredAt: new Date(Date.parse(reference) - (index + 1) * 7 * 60000).toISOString(), unread: index % 3 !== 2, source: "synthetic" })];
  });
}
