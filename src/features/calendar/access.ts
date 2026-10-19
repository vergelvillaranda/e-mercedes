import { assertPermission, hasPermission } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";
import type { CalendarCapabilities } from "./model";

export function getCalendarCapabilities(context: AuthorizationContext): CalendarCapabilities {
  const view = hasPermission(context, "calendar.view");
  return { view, manage: view && hasPermission(context, "calendar.manage") };
}
export function assertCalendarRead(context: AuthorizationContext) {
  return assertPermission(context, "calendar.view");
}
