import {ofwAccessScope} from '@/features/ofw-registry/service.server';
import { isTupadOnlyRelease } from "@/config/release";
import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { getReportScope } from "@/features/reports/service.server";
import { ReportsWorkspace } from "@/features/reports/reports-workspace";
import { currentReportingMonth } from "@/features/dashboard/dates";

export const metadata = getModuleMetadata("/reports");

export default async function Page() {
  const context=await requirePageAccess("/reports");
  const scopeContext=await ofwAccessScope(context)?context:{...context,permissions:context.permissions.filter(p=>!p.startsWith('ofw.'))};
  return <ReportsWorkspace tupadOnly={isTupadOnlyRelease()} liveTupad scope={getReportScope(scopeContext)} currentMonth={currentReportingMonth()}/>;
}
