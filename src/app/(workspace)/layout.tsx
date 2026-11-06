import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageAccess } from "@/lib/auth/server";
import { canPerformProgramOperation, hasPermission } from "@/lib/auth/policy";
import { protectedRoutes } from "@/lib/auth/routes";
import { isReleaseRouteEnabled, isTupadOnlyRelease,isSpesStagingEnabled } from "@/config/release";
import { getSpesNotifications } from "@/features/spes/persistence/insights.server";
import { tupadLifecycleEnabled } from "@/features/tupad/management/lifecycle";
import { getTupadNotifications } from "@/features/notifications/live.server";

export const dynamic = "force-dynamic";
export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const context = await requirePageAccess();
  const allowedHrefs = Object.entries(protectedRoutes).filter(([href, rule]) =>
    isReleaseRouteEnabled(href) && (rule.program ? canPerformProgramOperation(context, rule.program, rule.permission) : hasPermission(context, rule.permission))
  ).map(([href]) => href);
  const reference = new Date().toISOString();
  const notifications=[...await getTupadNotifications(context),...(isSpesStagingEnabled()?await getSpesNotifications(context):[])].sort((a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt)).slice(0,50);
  return <AppShell tupadOnly={isTupadOnlyRelease()} user={{ fullName: context.profile.fullName, username: context.profile.username, roleName: context.role.name }} allowedHrefs={allowedHrefs}
    notificationsLive={tupadLifecycleEnabled()||isSpesStagingEnabled()} notifications={notifications} notificationReference={reference}>{children}</AppShell>;
}
