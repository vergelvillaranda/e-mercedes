import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { getCdspCapabilities } from "@/features/cdsp/capabilities";
import { CdspSchoolDirectory } from "@/features/cdsp/cdsp-school-directory";
import type { CdspSchoolSummary } from "@/features/cdsp/persistence/participant-repository";
import { getCdspPageService } from "@/features/cdsp/persistence/page-service.server";

export const metadata = getModuleMetadata("/cdsp");
export const dynamic = "force-dynamic";

export default async function Page() {
  const context = await requirePageAccess("/cdsp");
  const capabilities = getCdspCapabilities(context);
  let schools: CdspSchoolSummary[] = [];
  let loadError = false;
  try {
    const service = await getCdspPageService();
    const result = await service.listSchools();
    if (result.ok) schools = result.data;
    else loadError = true;
  } catch {
    loadError = true;
  }
  return (
    <CdspSchoolDirectory
      schools={schools}
      capabilities={capabilities}
      loadError={loadError}
    />
  );
}
