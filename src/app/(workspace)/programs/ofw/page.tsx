import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { getOfwDemoCapabilities } from "@/features/ofw/demo-capabilities";
import { OFW_DEMO_RECORDS } from "@/features/ofw/demo-data.server";
import { OfwWorkspace } from "@/features/ofw/ofw-workspace";

export const metadata = getModuleMetadata("/programs/ofw");

export default async function Page() {
  const context = await requirePageAccess("/programs/ofw");
  return <OfwWorkspace records={OFW_DEMO_RECORDS} capabilities={getOfwDemoCapabilities(context)} />;
}
