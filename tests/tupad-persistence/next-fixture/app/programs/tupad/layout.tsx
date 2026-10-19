import ActualLayout from "@/app/(workspace)/programs/tupad/layout";
import { requirePageAccess } from "@/lib/auth/server";
import { AppShell } from "@/components/layout/app-shell";
import { protectedRoutes } from "@/lib/auth/routes";
import { canPerformProgramOperation } from "@/lib/auth/policy";
import { cookies } from "next/headers";
import { TupadPreviewSession } from "../../../../../tupad-import/preview/preview-session";
import { getTupadImportCapabilities } from "@/features/tupad/demo-capabilities";
export const dynamic="force-dynamic";
export default async function Layout({children}:{children:React.ReactNode}){
  const context=await requirePageAccess("/programs/tupad");
  const allowedHrefs=Object.entries(protectedRoutes).filter(([,rule])=>rule.program&&canPerformProgramOperation(context,rule.program,rule.permission)).map(([href])=>href);
  const parserFixture=(await cookies()).get("tupad-private-parser-test")?.value==="synthetic-only";
  return <AppShell user={{fullName:"Fictional TUPAD Operator",username:"tupad.synthetic",roleName:context.role.name}} allowedHrefs={allowedHrefs}>{parserFixture?<TupadPreviewSession capabilities={getTupadImportCapabilities(context)}>{children}</TupadPreviewSession>:await ActualLayout({children})}</AppShell>;
}
