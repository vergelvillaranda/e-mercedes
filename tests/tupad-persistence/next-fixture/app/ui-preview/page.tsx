import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { LoginPresentation } from "@/components/branding/login-presentation";
import { LoginForm } from "@/app/login/login-form";
import { SpesWorkspace } from "@/features/spes/spes-workspace";
import { SPES_DEMO_RECORDS } from "@/features/spes/demo-data.server";
import { getSpesDemoCapabilities } from "@/features/spes/demo-capabilities";
import { getDemoNotifications } from "@/features/notifications/data.server";
import { dashboardContext } from "../../../../dashboard/fixtures";
import { FeedbackFixture } from "../../../../ui/feedback-fixture";
import { protectedRoutes } from "@/lib/auth/routes";
import { assertPermission, canPerformProgramOperation, hasPermission } from "@/lib/auth/policy";

export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<{ scope?: string; login?: string }> }) {
  if (process.env.TUPAD_ACTION_FIXTURE !== "isolated-only" || !Reflect.get(globalThis, Symbol.for("epeso.arta.fixture.egress"))) throw new Error("ISOLATED_UI_OPT_IN_REQUIRED");
  const params = await searchParams;
  if (params.login === "1") return <LoginPresentation><LoginForm next="/dashboard" /></LoginPresentation>;
  if (params.scope === "anonymous") redirect("/login?next=%2Fdashboard");
  const context = params.scope === "tupad" ? dashboardContext("VIEWER", ["TUPAD"]) : dashboardContext();
  if (params.scope === "none") context.permissions = ["dashboard.view"];
  if (params.scope === "disabled") redirect("/access-denied");
  assertPermission(context, "dashboard.view");
  const allowedHrefs = Object.entries(protectedRoutes).filter(([, rule]) => rule.program ? canPerformProgramOperation(context, rule.program, rule.permission) : hasPermission(context, rule.permission)).map(([href]) => href);
  const reference = "2026-10-17T05:00:00Z";
  return <AppShell user={{ fullName: "Fictional UI Operator", username: "ui.synthetic", roleName: context.role.name }} allowedHrefs={allowedHrefs}
    notificationReference={reference} notifications={getDemoNotifications(context, reference)}>
    <p className="mb-5 text-xs text-muted-foreground">Compiled UI fixture · mocked identity · server egress guard: enabled · no database</p>
    {params.scope ? <h1 className="type-page-title">Authorized demonstration workspace</h1> : <><SpesWorkspace records={SPES_DEMO_RECORDS} capabilities={getSpesDemoCapabilities(context)} /><FeedbackFixture /></>}
  </AppShell>;
}
