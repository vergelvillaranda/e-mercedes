import { CalendarWorkspace } from "@/features/calendar/calendar-workspace";
import { getCalendarDemoSnapshot } from "@/features/calendar/demo-data.server";
import { dashboardContext } from "../../../../dashboard/fixtures";
import "../dashboard-preview/fixture.css";

export const dynamic = "force-dynamic";
/** Compiled synthetic presentation only. NOT genuine Supabase Auth. */
export default async function Page({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  if (process.env.TUPAD_ACTION_FIXTURE !== "isolated-only") throw new Error("ISOLATED_CALENDAR_OPT_IN_REQUIRED");
  const { scope } = await searchParams;
  const context = dashboardContext(scope === "readonly" ? "VIEWER" : "SUPER_ADMIN");
  if (scope === "denied") return <main><p>Calendar fixture access denied.</p></main>;
  return <main className="p-4"><p>Compiled calendar fixture · mocked identity · no database</p>
    <p>Server egress guard: {Reflect.get(globalThis, Symbol.for("epeso.arta.fixture.egress")) ? "enabled" : "disabled"}</p>
    <CalendarWorkspace {...getCalendarDemoSnapshot(context, new Date("2026-10-16T05:00:00Z"))} /></main>;
}
