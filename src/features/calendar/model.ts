import type { CalendarEvent } from "@/features/dashboard/model";
export { EVENT_TYPES } from "@/features/dashboard/model";

/** Fictional general-office activities only. No program records are accepted
 * until an event-visibility/assignment policy is approved. */
export type CalendarDemoEvent = Readonly<CalendarEvent & {
  time: string; location: string; demonstration: true; visibility: "general-demo";
}>;
export type CalendarCapabilities = Readonly<{ view: boolean; manage: boolean }>;
