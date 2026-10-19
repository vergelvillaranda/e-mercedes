import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { getLivelihoodDemoCapabilities } from "@/features/livelihood/demo-capabilities";
import { LIVELIHOOD_DEMO_RECORDS } from "@/features/livelihood/demo-data.server";
import { LivelihoodWorkspace } from "@/features/livelihood/livelihood-workspace";

export const metadata = getModuleMetadata("/programs/livelihood");

export default async function Page() {
  const context = await requirePageAccess("/programs/livelihood");
  return <LivelihoodWorkspace records={LIVELIHOOD_DEMO_RECORDS} capabilities={getLivelihoodDemoCapabilities(context)} />;
}
