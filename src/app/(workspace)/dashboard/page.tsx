import { isTupadOnlyRelease } from "@/config/release";
import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { getProductionDashboardSnapshot } from "@/features/dashboard/live-data.server";
import { DashboardWorkspace } from "@/features/dashboard/dashboard-workspace";

export const metadata = getModuleMetadata("/dashboard");

export default async function Page({ searchParams }: { searchParams: Promise<{ mode?: string | string[]; period?: string | string[] }> }) {
  const context = await requirePageAccess("/dashboard");
  const { mode, period = "all" } = await searchParams;
  return <DashboardWorkspace tupadOnly={isTupadOnlyRelease()} snapshot={await getProductionDashboardSnapshot(context, mode, undefined, period)} />;
}
