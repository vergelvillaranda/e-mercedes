import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { getCdspDemoCapabilities } from "@/features/cdsp/demo-capabilities";
import { CDSP_DEMO_RECORDS } from "@/features/cdsp/demo-data.server";
import { CdspWorkspace } from "@/features/cdsp/cdsp-workspace";

export const metadata = getModuleMetadata("/cdsp");

export default async function Page() {
  const context = await requirePageAccess("/cdsp");
  return <CdspWorkspace records={CDSP_DEMO_RECORDS} capabilities={getCdspDemoCapabilities(context)} />;
}
