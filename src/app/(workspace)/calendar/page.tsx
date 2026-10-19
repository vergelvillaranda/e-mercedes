import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { getCalendarDemoSnapshot } from "@/features/calendar/demo-data.server";
import { CalendarWorkspace } from "@/features/calendar/calendar-workspace";

export const metadata = getModuleMetadata("/calendar");

export default async function Page() {
  const context = await requirePageAccess("/calendar");
  return <CalendarWorkspace {...getCalendarDemoSnapshot(context)} />;
}
