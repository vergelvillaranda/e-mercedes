import { redirect } from "next/navigation";
import { SettingsWorkspace } from "@/features/settings/settings-workspace";
import { AccessError, assertPermission } from "@/lib/auth/policy";
import { canPerformProgramOperation, hasPermission } from "@/lib/auth/policy";
import { protectedRoutes } from "@/lib/auth/routes";
import { AppShell } from "@/components/layout/app-shell";
import { dashboardContext } from "../../../../dashboard/fixtures";
import "../dashboard-preview/fixture.css";
export const dynamic="force-dynamic";
/** Isolated synthetic identity boundary only. No production guard replacement. */
export default async function Page({searchParams}:{searchParams:Promise<{scope?:string}>}) {
  if(process.env.TUPAD_ACTION_FIXTURE!=="isolated-only" || !Reflect.get(globalThis,Symbol.for("epeso.arta.fixture.egress")))throw new Error("ISOLATED_SETTINGS_OPT_IN_REQUIRED");
  const scope=(await searchParams).scope??"allowed";
  const context=dashboardContext(scope==="admin"||scope==="readonly"?"ADMIN":"SUPER_ADMIN");
  try{
    if(!["allowed","admin","readonly","revoked","disabled","anonymous"].includes(scope))throw new AccessError("forbidden");
    if(scope==="anonymous")throw new AccessError("unauthenticated");
    if(scope==="readonly")context.permissions=["settings.view"];
    if(scope==="revoked")context.permissions=[];
    if(scope==="disabled")context.profile.accountStatus="DISABLED" as never;
    assertPermission(context,"settings.view");
  }catch(error){
    if(error instanceof AccessError&&error.reason==="unauthenticated")redirect("/login?next=%2Fadministration%2Fsettings");
    redirect("/access-denied");
  }
  const allowedHrefs=Object.entries(protectedRoutes).filter(([,rule])=>rule.program?canPerformProgramOperation(context,rule.program,rule.permission):hasPermission(context,rule.permission)).map(([href])=>href);
  return <AppShell user={{fullName:"Fictional Settings Operator",username:"settings.synthetic",roleName:context.role.name}} allowedHrefs={allowedHrefs}><SettingsWorkspace/>
    <footer className="mt-4 text-xs text-muted-foreground"><p>Compiled settings fixture · mocked identity · no database</p><p>Server egress guard: enabled</p></footer></AppShell>;
}
