import { requirePageAccess } from "@/lib/auth/server";
import { getSpesDemoCapabilities } from "@/features/spes/demo-capabilities";
import { SPES_DEMO_RECORDS } from "@/features/spes/demo-data.server";
import { SpesManagementWorkspace } from "@/features/spes/spes-management-workspace";

export const metadata = { title: "SPES Beneficiaries" };

export default async function Page() {
  const context = await requirePageAccess("/programs/spes/beneficiaries");
  return <SpesManagementWorkspace directory="Beneficiaries" records={SPES_DEMO_RECORDS} capabilities={getSpesDemoCapabilities(context)} />;
}
