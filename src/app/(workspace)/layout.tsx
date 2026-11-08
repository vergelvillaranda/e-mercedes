import { Suspense, type ReactNode } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NotificationCenter } from "@/features/notifications/notification-center";
import type { AuthorizationContext } from "@/lib/auth/types";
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
  return <AppShell tupadOnly={isTupadOnlyRelease()} user={{ fullName: context.profile.fullName, username: context.profile.username, roleName: context.role.name }} allowedHrefs={allowedHrefs}
    notificationContent={<Suspense fallback={<Button variant="ghost" size="icon" disabled aria-label="Loading notifications"><Bell aria-hidden="true" className="size-[18px]"/></Button>}><WorkspaceNotifications context={context} allowedHrefs={allowedHrefs} reference={reference}/></Suspense>}>{children}</AppShell>;
}

async function WorkspaceNotifications({context,allowedHrefs,reference}:{context:AuthorizationContext;allowedHrefs:string[];reference:string}){
  const [tupad,spes]=await Promise.allSettled([getTupadNotifications(context),isSpesStagingEnabled()?getSpesNotifications(context):Promise.resolve([])]);
  if(tupad.status==="rejected"||spes.status==="rejected"){
    return <Button variant="ghost" size="icon" disabled aria-label="Notifications unavailable" title="Notifications unavailable"><Bell aria-hidden="true" className="size-[18px]"/></Button>;
  }
  const notifications=[...tupad.value,...spes.value].sort((a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt)).slice(0,50);
  return <NotificationCenter live={tupadLifecycleEnabled()||isSpesStagingEnabled()} entries={notifications} allowedHrefs={allowedHrefs} reference={reference}/>;
}
