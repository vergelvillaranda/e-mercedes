import { z } from "zod";
import type { CalendarCapabilities, CalendarDemoEvent } from "./model";
import { CALENDAR_FORM_SCHEMA, calendarFormDefaults } from "./validation";

type Result = { ok: true; id: string } | { ok: false; reason: "forbidden" | "invalid" | "missing" | "conflict" };
const validId = (id: unknown): id is string => typeof id === "string" && /^demo-calendar-[1-9][0-9]{0,8}$/.test(id);
const freeze = (rows: readonly CalendarDemoEvent[]) => Object.freeze(rows.map(row => Object.freeze({ ...row })));
/** Per-mounted synthetic workspace. Capabilities are UI affordances ONLY,
 * never authorization for a server operation. No network or browser storage. */
export function createCalendarDemoStore(initial: readonly CalendarDemoEvent[]) {
  if (new Set(initial.map(row => row.id)).size !== initial.length || initial.some(row => !validId(row.id) ||
    row.demonstration !== true || row.visibility !== "general-demo" || !CALENDAR_FORM_SCHEMA.safeParse(calendarFormDefaults(row)).success ||
    Object.keys(row).some(key => !["id", "title", "date", "time", "location", "type", "demonstration", "visibility"].includes(key)))) throw new Error("Valid fictional general-office events required.");
  let snapshot = Object.freeze({ events: freeze(initial), removed: freeze([]) });
  const serverSnapshot = snapshot, listeners = new Set<() => void>(), submissions = new Set<string>();
  let nextId = Math.max(0, ...initial.map(row => Number(row.id.slice("demo-calendar-".length)))) + 1;
  const allowed = (cap: CalendarCapabilities) => cap.view && cap.manage;
  function publish(events: readonly CalendarDemoEvent[], removed = snapshot.removed) {
    snapshot = Object.freeze({ events: freeze(events), removed: freeze(removed) });
    listeners.forEach(listener => listener());
  }
  function save(input: unknown, cap: CalendarCapabilities, id?: string, submission?: string): Result {
    if (!allowed(cap)) return { ok: false, reason: "forbidden" };
    const parsed = CALENDAR_FORM_SCHEMA.safeParse(input);
    if (!parsed.success || (id !== undefined ? !validId(id) : !z.uuid().safeParse(submission).success)) return { ok: false, reason: "invalid" };
    if (id && !snapshot.events.some(row => row.id === id)) return { ok: false, reason: "missing" };
    if (!id && submissions.has(submission!.toLowerCase())) return { ok: false, reason: "conflict" };
    const recordId = id ?? `demo-calendar-${nextId++}`;
    const event: CalendarDemoEvent = { ...parsed.data, id: recordId, demonstration: true, visibility: "general-demo" };
    if (!id) submissions.add(submission!.toLowerCase());
    publish(id ? snapshot.events.map(row => row.id === id ? event : row) : [...snapshot.events, event]);
    return { ok: true, id: recordId };
  }
  function move(id: string, cap: CalendarCapabilities, restore: boolean): Result {
    if (!allowed(cap)) return { ok: false, reason: "forbidden" };
    if (!validId(id)) return { ok: false, reason: "invalid" };
    const source = restore ? snapshot.removed : snapshot.events, row = source.find(row => row.id === id);
    if (!row) return { ok: false, reason: "missing" };
    publish(restore ? [...snapshot.events, row] : snapshot.events.filter(row => row.id !== id),
      restore ? snapshot.removed.filter(row => row.id !== id) : [...snapshot.removed, row]);
    return { ok: true, id };
  }
  return { getSnapshot: () => snapshot, getServerSnapshot: () => serverSnapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    create: (input: unknown, cap: CalendarCapabilities, submission: string) => save(input, cap, undefined, submission),
    update: (id: string, input: unknown, cap: CalendarCapabilities) => save(input, cap, id),
    remove: (id: string, cap: CalendarCapabilities) => move(id, cap, false),
    restore: (id: string, cap: CalendarCapabilities) => move(id, cap, true) };
}
