import "server-only";
import type { AuthorizationContext } from "@/lib/auth/types";
import { currentReportingMonth, isReportingMonth } from "@/features/dashboard/dates";
import { assertCalendarRead, getCalendarCapabilities } from "./access";
import { EVENT_TYPES, type CalendarDemoEvent } from "./model";

export function currentOfficeDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)!.value.padStart(type === "year" ? 4 : 2, "0");
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Guard BEFORE producing any data. No environment, network, DB or program
 * records. General fictional events are not a policy for real event visibility. */
export function getCalendarDemoSnapshot(context: AuthorizationContext, now = new Date(), empty = false) {
  assertCalendarRead(context);
  const period = currentReportingMonth(now), today = currentOfficeDate(now);
  if (!isReportingMonth(period)) throw new Error("INVALID_CALENDAR_MONTH");
  const events: readonly CalendarDemoEvent[] = empty ? [] : EVENT_TYPES.flatMap((type, index) => {
    const date = `${period}-${String(3 + index * 4).padStart(2, "0")}`;
    return [Object.freeze({ id: `demo-calendar-${index + 1}`, title: `Fictional ${type.toLowerCase()} activity`, date,
      time: index % 2 ? "" : "09:30", location: index % 2 ? "" : "Fictional demonstration hall", type,
      demonstration: true as const, visibility: "general-demo" as const })];
  });
  // A second fictional activity demonstrates multiple events on a calendar day.
  const records = empty ? events : [...events, Object.freeze({ ...events[2], id: "demo-calendar-6", date: `${period}-03`, title: "Fictional afternoon planning", time: "14:00" })];
  return { period, today, events: Object.freeze(records), capabilities: getCalendarCapabilities(context) };
}
