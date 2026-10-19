import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { getSpesDemoCapabilities } from "@/features/spes/demo-capabilities";
import { SPES_DEMO_RECORDS } from "@/features/spes/demo-data.server";
import { SpesWorkspace } from "@/features/spes/spes-workspace";

export const metadata = getModuleMetadata("/programs/spes");

export default async function Page() {
  const context = await requirePageAccess("/programs/spes");
  return <SpesWorkspace records={SPES_DEMO_RECORDS} capabilities={getSpesDemoCapabilities(context)} />;
}
