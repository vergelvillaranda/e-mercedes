import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { SettingsWorkspace } from "@/features/settings/settings-workspace";

export const metadata = getModuleMetadata("/administration/settings");

export default async function Page() {
  // Preserve the established settings.view rule; do not infer self-service
  // grants from the menu or broaden reserved system-management permissions.
  await requirePageAccess("/administration/settings");
  return <SettingsWorkspace />;
}
