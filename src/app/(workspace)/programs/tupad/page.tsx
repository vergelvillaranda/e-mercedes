import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { redirect } from "next/navigation";
import { isTupadHistoricalViewEnabled } from "@/config/release";

export const metadata = getModuleMetadata("/programs/tupad");

export default async function Page() {
  // Keep leaf authorization: tupad.view AND assignment (SUPER_ADMIN assignment
  // exception only). Client controls are never the authorization boundary.
  await requirePageAccess("/programs/tupad");
  // One employee workflow. Keep older demo components in isolated tests only.
  redirect(isTupadHistoricalViewEnabled()?"/programs/tupad/historical":"/programs/tupad/beneficiaries");
}
