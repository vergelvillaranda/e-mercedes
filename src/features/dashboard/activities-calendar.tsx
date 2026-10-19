"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { DashboardPanel, AvailabilityState } from "./presentation";
import { EVENT_TYPES, availabilityText, type Availability, type CalendarEvent } from "./model";
import { calendarDate, calendarDateKey } from "./dates";

/** Shared monthly presentation for the dashboard and synthetic calendar workspace. */
export function ActivitiesCalendar({ period, data, title = "Calendar of Activities",
  description = "Read-only presentation. Event creation, editing and removal are not enabled.",
  today, onDateSelect, renderEvent, expanded = false,
}: { period: string; data: Availability<readonly CalendarEvent[]>; title?: string; description?: string;
  today?: string; onDateSelect?: (date: string | undefined) => void; renderEvent?: (event: CalendarEvent) => ReactNode; expanded?: boolean }) {
  const [month, setMonth] = useState(() => calendarDate(`${period}-01`));
  const [selected, setSelected] = useState<Date | undefined>();
  const calendarHost = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<{ day?: string; label?: string } | null>(null);
  function rememberFocus() {
    const active = document.activeElement;
    if (!(active instanceof HTMLButtonElement) || !calendarHost.current?.contains(active)) return;
    pendingFocus.current = active.dataset.day ? { day: active.dataset.day } : { label: active.getAttribute("aria-label") ?? undefined };
  }
  // The existing Calendar wrapper recreates its inner Root when its controlled
  // props change. Restore the initiating control, rather than losing keyboard
  // focus to the document body. Reuse this behavior in both calendar consumers.
  useEffect(() => {
    const target = pendingFocus.current; pendingFocus.current = null;
    if (!target) return;
    const buttons = calendarHost.current?.querySelectorAll<HTMLButtonElement>("button");
    const replacement = [...(buttons ?? [])].find(button => target.day ? button.dataset.day === target.day : button.getAttribute("aria-label") === target.label);
    replacement?.focus({ preventScroll: true });
  }, [month, selected]);
  const monthKey = calendarDateKey(month).slice(0, 7);
  const events = data.state === "available" ? data.value.filter(event => event.date.startsWith(monthKey) && (!selected || event.date === calendarDateKey(selected))) : [];
  return <DashboardPanel title={title} description={description}>
    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium text-primary">{availabilityText(data)}</p>
      <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => { setMonth(calendarDate(`${period}-01`)); setSelected(undefined); onDateSelect?.(undefined); }}>Reporting month</Button>
        {today && <Button size="sm" variant="outline" onClick={() => { const date = calendarDate(today); setMonth(calendarDate(`${today.slice(0, 7)}-01`)); setSelected(date); onDateSelect?.(today); }}>Today</Button>}</div></div>
    <div ref={calendarHost} className="mt-3 flex justify-center overflow-x-auto"><Calendar className={expanded ? "w-full max-w-2xl [--cell-size:--spacing(8)] sm:[--cell-size:--spacing(10)]" : undefined} mode="single" month={month} today={today ? calendarDate(today) : undefined} onMonthChange={value => { rememberFocus(); setMonth(value); setSelected(undefined); onDateSelect?.(undefined); }} selected={selected} onSelect={value => { rememberFocus(); setSelected(value); onDateSelect?.(value ? calendarDateKey(value) : undefined); }}
      startMonth={calendarDate("0001-01-01")} endMonth={calendarDate("9999-12-01")}
      modifiers={{ activity: data.state === "available" ? data.value.map(event => calendarDate(event.date)) : [] }} modifiersClassNames={{ activity: "font-bold underline decoration-primary underline-offset-4" }} /></div>
    <p className="type-helper mt-2">Underlined dates have listed activities. Select a date to filter the list; select it again to clear.</p>
    <ul aria-label="Activity type legend" className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">{EVENT_TYPES.map(type => <li key={type}>{type}</li>)}</ul>
    <div aria-live="polite" className={expanded ? "mt-4" : "mt-3 max-h-40 overflow-y-auto overscroll-contain"} tabIndex={expanded ? undefined : 0} role={expanded ? undefined : "region"} aria-label={expanded ? undefined : "Calendar activity preview"}>{data.state !== "available" && data.state !== "empty" ? <AvailabilityState data={data} /> : events.length ? <ul aria-label="Activities in displayed month" className="divide-y">{events.map(event => <li key={event.id} className="py-2 text-sm">
      {renderEvent ? renderEvent(event) : <><p className="font-medium">{event.title}</p><p className="type-helper"><time dateTime={event.date}>{event.date}</time> · {event.type}</p></>}
    </li>)}</ul> : <p className="text-sm text-muted-foreground">{data.source === "synthetic" ? "No demonstration activities for this selection." : "No activities in the supplied calendar data."}</p>}</div>
  </DashboardPanel>;
}
