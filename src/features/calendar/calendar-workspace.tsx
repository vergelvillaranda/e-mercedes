"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { ConfirmationDialog } from "@/components/records/confirmation-dialog";
import { ActivitiesCalendar } from "@/features/dashboard/activities-calendar";
import { createCalendarDemoStore } from "./demo-store";
import { CalendarEventForm } from "./event-form";
import { EVENT_TYPES, type CalendarCapabilities, type CalendarDemoEvent } from "./model";
import { toast } from "sonner";
import { notifyActionFailure } from "@/lib/action-feedback";

export function CalendarWorkspace({ period, today, events: initialEvents, capabilities }: {
  period: string; today: string; events: readonly CalendarDemoEvent[]; capabilities: CalendarCapabilities;
}) {
  const [store] = useState(() => createCalendarDemoStore(initialEvents));
  const { events, removed } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const [filter, setFilter] = useState("all"), [selectedDate, setSelectedDate] = useState<string>();
  const [editing, setEditing] = useState<string | null>(null), [editOpen, setEditOpen] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null), [removeOpen, setRemoveOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const trigger = useRef<HTMLButtonElement | null>(null), filterRef = useRef<HTMLSelectElement>(null), submission = useRef<string | null>(null);
  const finalFocus = () => trigger.current?.isConnected ? trigger.current : filterRef.current ?? false;
  const selectedEvent = events.find(event => event.id === editing);
  const visible = events.filter(event => filter === "all" || event.type === filter)
    .toSorted((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
  // Presentation defense only; the server guards BEFORE providing any fixtures.
  if (!capabilities.view) return <p role="alert">Calendar access is unavailable.</p>;
  return <div className="space-y-5">
    <PageHeader title="Calendar of Activities" description="Office activities · fictional demonstration workspace" />
    <aside aria-label="Calendar demonstration notice" className="rounded-lg border border-primary/20 bg-accent p-4 text-sm text-accent-foreground">
      <p className="font-medium">Demonstration data only · Temporary workspace</p>
      <p className="mt-1">All events are fictional general-office activities, not actual government or program records. Changes and recoveries exist only in memory and are lost on reload or leaving this page.</p>
      <p className="mt-2">Program-specific events are not connected. Real event visibility, time conventions and records-retention/removal policies remain pending approval. Today uses the Asia/Manila calendar date; event dates are not converted to timestamps.</p>
    </aside>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="grid gap-1"><label htmlFor="calendar-type" className="text-sm font-medium">Filter by event type</label>
        <select ref={filterRef} id="calendar-type" value={filter} onChange={event => setFilter(event.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring">
          <option value="all">All event types</option>{EVENT_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
        </select></div>
      <CalendarEventForm allowed={capabilities.manage} date={selectedDate ?? today} onSave={async values => {
        submission.current ??= crypto.randomUUID();
        const result = store.create(values, capabilities, submission.current);
        if (result.ok) { submission.current = null; setFeedback("Fictional event created in memory only. Current month, date or type filters may hide it."); }
        return result;
      }} />
    </div>
    {!capabilities.manage && <p className="type-helper">Read-only calendar access. Event management requires calendar.manage.</p>}
    {feedback && <p role="status" className="text-sm text-primary">{feedback}</p>}
    <ActivitiesCalendar period={period} today={today} title="Monthly calendar" expanded
      description="Select a date to view its activities. Underlined dates indicate events matching your type filter. Today is highlighted."
      data={{ state: "available", source: "synthetic", value: visible }} onDateSelect={setSelectedDate}
      renderEvent={item => {
        const event = visible.find(row => row.id === item.id)!;
        return <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 wrap-anywhere"><RecordDetailDialog triggerLabel={`View event ${event.title}`} trigger={event.title}
            title={event.title} description="Fictional demonstration event · Read-only details"
            sections={[{ title: "Event information", fields: [
              { label: "Title", value: event.title }, { label: "Event Date", value: event.date },
              { label: "Event Time", value: event.time }, { label: "Location", value: event.location }, { label: "Event Type", value: event.type },
            ] }]} />
            <p className="type-helper mt-1"><time dateTime={event.date}>{event.date}</time> · {event.time || "Time not provided"} · {event.type}</p>
          </div>
          {capabilities.manage && <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" aria-label={`Edit event ${event.title}`} onClick={e => { trigger.current = e.currentTarget; setEditing(event.id); setEditOpen(true); }}>Edit</Button>
            <Button variant="outline" size="sm" aria-label={`Remove event ${event.title}`} onClick={e => { trigger.current = e.currentTarget; setRemoving(event.id); setRemoveOpen(true); }}>Remove</Button>
          </div>}
        </div>;
      }} />
    {selectedEvent && <CalendarEventForm key={selectedEvent.id} allowed={capabilities.manage} event={selectedEvent} open={editOpen} onOpenChange={setEditOpen} finalFocus={finalFocus}
      onSave={async values => { const result = store.update(selectedEvent.id, values, capabilities); if (result.ok) setFeedback("Fictional event updated in memory only. Current filters may hide it."); return result; }} />}
    <ConfirmationDialog allowed={capabilities.manage} open={removeOpen} onOpenChange={setRemoveOpen} hideTrigger finalFocus={finalFocus}
      triggerLabel="Remove event" title="Remove fictional event?" confirmLabel="Remove from demonstration" destructive
      description="This only removes the selected fictional event from this in-memory calendar. Recover it below before leaving or reloading. No permanent deletion or approved records-retention policy is applied."
      onConfirm={async () => { const result = store.remove(removing ?? "", capabilities); if (!result.ok) { notifyActionFailure("unavailable","calendar-removal"); throw new Error("DEMO_REMOVAL_UNAVAILABLE"); } setFeedback("Fictional event removed from view. Recovery is available below in this workspace only."); toast.info("Demonstration event removed",{id:"calendar-removal",description:"Recover it in this workspace before leaving. No database deletion occurred."}); }} />
    {capabilities.manage && <section aria-label="Removed demonstration events" className="rounded-lg border p-4">
      <h2 className="type-section-title">Removed demonstration events</h2><p className="type-helper mt-1">Temporary recovery only. No database archive, disposal or retention policy is implemented.</p>
      {removed.length ? <ul className="mt-3 divide-y">{removed.map(event => <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
        <span className="min-w-0 wrap-anywhere">{event.title} · {event.date}</span><Button variant="outline" size="sm" aria-label={`Recover event ${event.title}`} onClick={() => {
          const result = store.restore(event.id, capabilities);
          setFeedback(result.ok ? "Fictional event recovered in memory only. Current filters may hide it." : "The event could not be recovered.");
          if(result.ok)toast.success("Demonstration event recovered",{id:"calendar-recovery",description:"In-memory only; current filters may hide it."});else notifyActionFailure("unavailable","calendar-recovery");
          filterRef.current?.focus();
        }}>Recover</Button></li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">No removed demonstration events.</p>}
    </section>}
  </div>;
}
