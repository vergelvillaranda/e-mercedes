import { z } from "zod";
import type { RecordFormField } from "@/components/records/record-form-dialog";
import { calendarDate } from "@/features/dashboard/dates";
import { EVENT_TYPES, type CalendarDemoEvent } from "./model";

const safeText = (maximum: number) => z.string().trim().max(maximum, `Use at most ${maximum} characters.`)
  .refine(value => !/[\u0000-\u001f\u007f]/.test(value), "Remove control characters.");
export const CALENDAR_FORM_SCHEMA = z.strictObject({
  title: safeText(160).refine(value => value.length > 0, "Enter an event title."),
  date: z.string().refine(value => { try { calendarDate(value); return true; } catch { return false; } }, "Enter a valid date (YYYY-MM-DD, years 0001–9999)."),
  time: z.string().refine(value => value === "" || /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(value), "Use 24-hour HH:mm or leave blank."),
  location: safeText(240), type: z.enum(EVENT_TYPES, { error: "Choose a listed event type." }),
});
export type CalendarFormValues = z.infer<typeof CALENDAR_FORM_SCHEMA>;
/** Configurable demonstration requiredness, NOT official office policy. */
export const CALENDAR_VALIDATION_MATRIX: readonly RecordFormField[] = [
  { name: "title", label: "Title", required: true, maxLength: 160 },
  { name: "date", label: "Event Date", required: true, type: "date" },
  { name: "time", label: "Event Time", maxLength: 5, description: "Optional · 24-hour HH:mm, e.g. 09:30. No timezone conversion." },
  { name: "location", label: "Location", maxLength: 240 },
  { name: "type", label: "Event Type", required: true, type: "select", options: EVENT_TYPES.map(value => ({ value, label: value })) },
];
export function calendarFormDefaults(record?: CalendarDemoEvent, date = ""): CalendarFormValues {
  return { title: record?.title ?? "", date: record?.date ?? date, time: record?.time ?? "", location: record?.location ?? "", type: record?.type ?? "Other" };
}
