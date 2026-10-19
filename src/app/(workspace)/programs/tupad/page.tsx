import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { TupadWorkspace } from "@/features/tupad/tupad-workspace";
import { TUPAD_DEMO_RECORDS } from "@/features/tupad/demo-data.server";
import { getTupadDemoCapabilities } from "@/features/tupad/demo-capabilities";

export const metadata = getModuleMetadata("/programs/tupad");

export default async function Page() {
  // Keep leaf authorization: tupad.view AND assignment (SUPER_ADMIN assignment
  // exception only). Client controls are never the authorization boundary.
  const context = await requirePageAccess("/programs/tupad");
  return <TupadWorkspace records={TUPAD_DEMO_RECORDS} capabilities={getTupadDemoCapabilities(context)} />;
}
