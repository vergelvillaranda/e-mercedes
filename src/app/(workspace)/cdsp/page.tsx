import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess, requireUser } from "@/lib/auth/server";
import { getCdspCapabilities } from "@/features/cdsp/capabilities";
import { CdspScheduleWorkspace } from "@/features/cdsp/cdsp-schedule-workspace";
import { getCdspActionDatabase } from "@/features/cdsp/persistence/action-runtime";
import { createCdspPersistenceService } from "@/features/cdsp/persistence/service";
import type { CdspScheduleRecord } from "@/features/cdsp/schedule";

export const metadata = getModuleMetadata("/cdsp");
export const dynamic = "force-dynamic";

export default async function Page() {
  const context = await requirePageAccess("/cdsp");
  let recordRows: readonly CdspScheduleRecord[] = [];
  let trashRows: readonly (CdspScheduleRecord & { deletedAt: string })[] = [];
  let loadError = false;
  try {
    const user = await requireUser();
    const service = createCdspPersistenceService({ db: await getCdspActionDatabase(), getVerifiedUser: async () => user });
    const [activeRecords, deletedRecords] = await Promise.all([service.list({}), service.listTrash()]);
    if (!activeRecords.ok || !deletedRecords.ok) loadError = true;
    else {
      recordRows = activeRecords.data.rows;
      trashRows = deletedRecords.data.rows;
    }
  } catch { loadError = true; }
  const capabilities = getCdspCapabilities(context);
  return <CdspScheduleWorkspace records={recordRows} trash={trashRows} capabilities={loadError
    ? { view: capabilities.view, create: false, update: false, archive: false, restore: false, export: false }
    : capabilities} loadError={loadError} />;
}
