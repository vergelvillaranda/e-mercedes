"use client";

import type { ComponentProps } from "react";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import { CALENDAR_FORM_SCHEMA, CALENDAR_VALIDATION_MATRIX, calendarFormDefaults } from "./validation";
import type { CalendarDemoEvent } from "./model";

type Props = Pick<ComponentProps<typeof RecordFormDialog>, "allowed" | "onSave" | "open" | "onOpenChange" | "finalFocus"> & { event?: CalendarDemoEvent; date?: string };
export function CalendarEventForm({ event, date, ...props }: Props) {
  return <RecordFormDialog {...props} mode={event ? "edit" : "create"} hideTrigger={!!event}
    triggerLabel="Create Event (demo)" title={event ? "Edit Event · Demonstration" : "Create Event · Demonstration"}
    description="Fictional events only. Changes are temporary in this workspace and disappear on reload or navigation. No database or browser storage is used."
    schema={CALENDAR_FORM_SCHEMA} fields={CALENDAR_VALIDATION_MATRIX} defaultValues={calendarFormDefaults(event, date)}
    confirmDiscard successMessage={false} feedback={{ scope: "demonstration", subject: "event" }}
    notice={<p className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">Title, Event Date and Event Type are provisionally required for this demonstration; Other is a provisional default. Time and Location are optional. Text limits and 24-hour time formatting are technical assumptions pending office approval. Times are entered as wall-clock text, not converted across timezones. No recurrence, attendance or invitations are created.</p>} />;
}
