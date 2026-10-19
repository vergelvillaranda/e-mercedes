import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { getArtaDemoCapabilities } from "@/features/arta/demo-capabilities";
import { ARTA_DEMO_RECORDS } from "@/features/arta/demo-data.server";
import { ArtaWorkspace } from "@/features/arta/arta-workspace";

export const metadata = getModuleMetadata("/arta");
export default async function Page() {
  const context = await requirePageAccess("/arta");
  return <ArtaWorkspace records={ARTA_DEMO_RECORDS} capabilities={getArtaDemoCapabilities(context)} />;
}
