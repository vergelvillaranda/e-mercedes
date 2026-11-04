import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageAccess } from "@/lib/auth/server";
import { canPerformProgramOperation, hasPermission } from "@/lib/auth/policy";
import { protectedRoutes } from "@/lib/auth/routes";
import { isReleaseRouteEnabled, isTupadOnlyRelease } from "@/config/release";
import { tupadLifecycleEnabled } from "@/features/tupad/management/lifecycle";
import { getTupadNotifications } from "@/features/notifications/live.server";
import { getDemoNotifications } from "@/features/notifications/data.server";

export const dynamic = "force-dynamic";
export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const context = await requirePageAccess();
  const allowedHrefs = Object.entries(protectedRoutes).filter(([href, rule]) =>
    isReleaseRouteEnabled(href) && (rule.program ? canPerformProgramOperation(context, rule.program, rule.permission) : hasPermission(context, rule.permission))
  ).map(([href]) => href);
  const reference = new Date().toISOString();
  return <AppShell tupadOnly={isTupadOnlyRelease()} user={{ fullName: context.profile.fullName, username: context.profile.username, roleName: context.role.name }} allowedHrefs={allowedHrefs}
    notificationsLive={tupadLifecycleEnabled()} notifications={[...await getTupadNotifications(context),...(isTupadOnlyRelease()||tupadLifecycleEnabled()?[]:getDemoNotifications(context, reference).filter(item=>item.module!=="TUPAD"))]} notificationReference={reference}>{children}</AppShell>;
}
