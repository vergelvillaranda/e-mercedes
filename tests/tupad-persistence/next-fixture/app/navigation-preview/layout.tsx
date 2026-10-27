import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { protectedRoutes } from "@/lib/auth/routes";
import { canPerformProgramOperation, hasPermission } from "@/lib/auth/policy";
import { dashboardContext } from "../../../../dashboard/fixtures";

export const dynamic = "force-dynamic";
export default function Layout({children}:{children:ReactNode}) {
  if(process.env.TUPAD_ACTION_FIXTURE!=="isolated-only"||!Reflect.get(globalThis,Symbol.for("epeso.arta.fixture.egress")))throw new Error("ISOLATED_NAVIGATION_REQUIRED");
  const context=dashboardContext(); // Mocked identity only. Never hosted Auth.
  const allowedHrefs=Object.entries(protectedRoutes).filter(([,rule])=>rule.program?canPerformProgramOperation(context,rule.program,rule.permission):hasPermission(context,rule.permission)).map(([href])=>href);
  return <AppShell user={{fullName:"Fictional Navigation Operator",username:"navigation.synthetic",roleName:context.role.name}} allowedHrefs={allowedHrefs}>{children}</AppShell>;
}
