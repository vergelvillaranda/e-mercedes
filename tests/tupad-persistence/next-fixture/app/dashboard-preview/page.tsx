import { DashboardWorkspace } from "@/features/dashboard/dashboard-workspace";
import { getDashboardSnapshot } from "@/features/dashboard/data.server";
import { dashboardContext } from "../../../../dashboard/fixtures";
import { LmiViewer } from "@/features/dashboard/lmi-viewer";
import "./fixture.css";
import { AppShell } from "@/components/layout/app-shell";
import { protectedRoutes } from "@/lib/auth/routes";
import { canPerformProgramOperation, hasPermission } from "@/lib/auth/policy";
import { getDemoNotifications } from "@/features/notifications/data.server";

export const dynamic = "force-dynamic";

/** Compiled presentation fixture only. Identity is synthetic, NOT Supabase Auth.
 * No application environment, database connection or production route replacement.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ scope?: string; mode?: string; pdf?: string; period?: string }> }) {
  if (process.env.TUPAD_ACTION_FIXTURE !== "isolated-only") throw new Error("ISOLATED_DASHBOARD_OPT_IN_REQUIRED");
  const { scope, mode, pdf, period = "all" } = await searchParams;
  if (pdf === "failure") return <main><h1>Isolated LMI failure fixture · no document provided</h1><LmiViewer allowed available /></main>;
  const context = scope === "tupad" ? dashboardContext("VIEWER", ["TUPAD"]) : scope === "none" ? dashboardContext("VIEWER") : dashboardContext();
  const allowedHrefs = Object.entries(protectedRoutes).filter(([, rule]) => rule.program ? canPerformProgramOperation(context, rule.program, rule.permission) : hasPermission(context, rule.permission)).map(([href]) => href);
  const reference = "2026-10-17T05:00:00Z";
  return <AppShell user={{ fullName: "Fictional Dashboard Operator", username: "dashboard.synthetic", roleName: context.role.name }} allowedHrefs={allowedHrefs} notifications={getDemoNotifications(context, reference)} notificationReference={reference}>
    <DashboardWorkspace snapshot={getDashboardSnapshot(context, mode, "2026-10", period)} />
    <div className="mt-4 flex flex-wrap justify-between gap-1 text-[10px] text-muted-foreground"><p>Compiled dashboard fixture · mocked identity · no database</p>
    <p>Server egress guard: {Reflect.get(globalThis, Symbol.for("epeso.arta.fixture.egress")) ? "enabled" : "disabled"}</p></div>
    </AppShell>;
}
