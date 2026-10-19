import ActualPage from "@/app/(workspace)/programs/tupad/beneficiaries/page";
import { cookies } from "next/headers";
import { requirePageAccess } from "@/lib/auth/server";
import { TupadImportWorkspace } from "../../../../../../tupad-import/preview/records-workspace";
export default async function Page(){
  await requirePageAccess("/programs/tupad/beneficiaries");
  return (await cookies()).get("tupad-private-parser-test")?.value==="synthetic-only"?<TupadImportWorkspace category="Beneficiaries"/>:await ActualPage();
}
