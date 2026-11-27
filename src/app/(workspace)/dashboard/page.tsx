import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { CommandCenter as DashboardWorkspace } from "@/features/dashboard/command-center";

export const metadata = getModuleMetadata("/dashboard");

export default async function Page() {
  const context = await requirePageAccess("/dashboard");
  return <DashboardWorkspace context={context}/>;
}
