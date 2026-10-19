import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { getTesdaDemoCapabilities } from "@/features/tesda/demo-capabilities";
import { TESDA_DEMO_RECORDS } from "@/features/tesda/demo-data.server";
import { TesdaWorkspace } from "@/features/tesda/tesda-workspace";

export const metadata = getModuleMetadata("/programs/tesda");

export default async function Page() {
  const context = await requirePageAccess("/programs/tesda");
  return <TesdaWorkspace records={TESDA_DEMO_RECORDS} capabilities={getTesdaDemoCapabilities(context)} />;
}
