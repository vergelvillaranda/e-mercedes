import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageAccess } from "@/lib/auth/server";
import { canPerformProgramOperation, hasPermission } from "@/lib/auth/policy";
import { protectedRoutes } from "@/lib/auth/routes";
import { getDemoNotifications } from "@/features/notifications/data.server";

export const dynamic = "force-dynamic";
export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const context = await requirePageAccess();
  const allowedHrefs = Object.entries(protectedRoutes).filter(([, rule]) =>
    rule.program ? canPerformProgramOperation(context, rule.program, rule.permission) : hasPermission(context, rule.permission)
  ).map(([href]) => href);
  const reference = new Date().toISOString();
  return <AppShell user={{ fullName: context.profile.fullName, username: context.profile.username, roleName: context.role.name }} allowedHrefs={allowedHrefs}
    notifications={getDemoNotifications(context, reference).filter(item=>item.module!=="TUPAD")} notificationReference={reference}>{children}</AppShell>;
}
