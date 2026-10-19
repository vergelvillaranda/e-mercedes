import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { getGipDemoCapabilities } from "@/features/gip/demo-capabilities";
import { GIP_DEMO_RECORDS } from "@/features/gip/demo-data.server";
import { GipWorkspace } from "@/features/gip/gip-workspace";

export const metadata = getModuleMetadata("/gip");

export default async function Page() {
  const context = await requirePageAccess("/gip");
  return <GipWorkspace records={GIP_DEMO_RECORDS} capabilities={getGipDemoCapabilities(context)} />;
}
