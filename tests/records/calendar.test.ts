import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { dashboardContext } from "../dashboard/fixtures";
import { SYSTEM_ROLES } from "../../src/db/catalog";
import { AccessError } from "../../src/lib/auth/policy";
import { getCalendarCapabilities } from "../../src/features/calendar/access";
import { getCalendarDemoSnapshot, currentOfficeDate } from "../../src/features/calendar/demo-data.server";
import { CALENDAR_FORM_SCHEMA, CALENDAR_VALIDATION_MATRIX, calendarFormDefaults } from "../../src/features/calendar/validation";
import { createCalendarDemoStore } from "../../src/features/calendar/demo-store";
import { EVENT_TYPES } from "../../src/features/calendar/model";
import { calendarDate, calendarDateKey } from "../../src/features/dashboard/dates";

const now = new Date("2026-10-16T05:00:00Z"), context = dashboardContext();
const fixtures = () => getCalendarDemoSnapshot(context, now).events;
const manage = { view: true, manage: true };
const values = { title: "Fictional test meeting", date: "2026-10-03", time: "09:30", location: "", type: "Meeting" };
const submission = "10000000-0000-4000-8000-000000000001";

test("exact PDF types, fields and explicit provisional requiredness", () => {
  assert.deepEqual(EVENT_TYPES, ["Job Fair", "Deadline", "Meeting", "Training", "Other"]);
  assert.deepEqual(CALENDAR_VALIDATION_MATRIX.map(field => field.label), ["Title", "Event Date", "Event Time", "Location", "Event Type"]);
  assert.deepEqual(CALENDAR_VALIDATION_MATRIX.filter(field => field.required).map(field => field.name), ["title", "date", "type"]);
  assert.equal(calendarFormDefaults().type, "Other");
});
for (const { key } of SYSTEM_ROLES) test(`actual calendar grants, not role-name inference: ${key}`, () => {
  const ctx = dashboardContext(key), caps = getCalendarCapabilities(ctx);
  assert.equal(caps.view, true); assert.equal(caps.manage, key === "SUPER_ADMIN" || key === "ADMIN");
  assert.deepEqual(getCalendarCapabilities({ ...ctx, permissions: [] }), { view: false, manage: false });
  assert.deepEqual(getCalendarCapabilities({ ...ctx, permissions: ["calendar.manage"] }), { view: false, manage: false });
});
test("server data denies revoked permission and disabled profiles before disclosure", () => {
  for (const ctx of [{ ...context, permissions: [] }, { ...context, profile: { ...context.profile, accountStatus: "DISABLED" as never } }]) {
    assert.throws(() => getCalendarDemoSnapshot(ctx, now), AccessError);
    assert.deepEqual(getCalendarCapabilities(ctx), { view: false, manage: false });
  }
});
test("only general fictional office events; no program, user or citizen payloads", () => {
  const data = getCalendarDemoSnapshot(dashboardContext("VIEWER"), now);
  assert.equal(data.events.length, 6);
  assert.equal(data.events.filter(event => event.date === "2026-10-03").length, 2);
  for (const event of data.events) { assert.equal(event.demonstration, true); assert.equal(event.visibility, "general-demo"); assert.match(event.title, /^Fictional/); }
  assert.doesNotMatch(JSON.stringify(data), /TUPAD|SPES|actor|profile|username|email|source_file/);
  assert.equal(getCalendarDemoSnapshot(context, now, true).events.length, 0);
});
test("today uses Manila date at UTC day/year boundary", () => {
  assert.equal(currentOfficeDate(new Date("2025-12-31T15:59:59Z")), "2025-12-31");
  assert.equal(currentOfficeDate(new Date("2025-12-31T16:00:00Z")), "2026-01-01");
  assert.equal(getCalendarDemoSnapshot(context, now).period, "2026-10");
});
for (const type of EVENT_TYPES) test(`valid event type: ${type}`, () => assert.equal(CALENDAR_FORM_SCHEMA.safeParse({ ...values, type }).success, true));
for (const [name, patch] of Object.entries({ blankTitle: { title: "   " }, longTitle: { title: "x".repeat(161) }, control: { title: "x\ny" }, longLocation: { location: "x".repeat(241) }, invalidType: { type: "Appointment" }, blankType: { type: "" }, missingDate: { date: "" }, leap: { date: "2026-02-29" }, rollover: { date: "2026-04-31" }, timestamp: { date: "2026-10-03T00:00:00Z" }, yearZero: { date: "0000-01-01" }, hour: { time: "24:00" }, minute: { time: "12:60" }, short: { time: "9:30" }, zone: { time: "09:30Z" } })) {
  test(`validation rejects ${name}`, () => assert.equal(CALENDAR_FORM_SCHEMA.safeParse({ ...values, ...patch }).success, false));
}
test("time/location optional; trim text; no date inference or future/past restrictions", () => {
  const parsed = CALENDAR_FORM_SCHEMA.parse({ ...values, title: "  Fictional  ", date: "0001-01-01", time: "", location: "" });
  assert.equal(parsed.title, "Fictional"); assert.equal(parsed.date, "0001-01-01");
  assert.ok(CALENDAR_FORM_SCHEMA.safeParse({ ...values, date: "9999-12-31", time: "23:59" }).success);
});
for (const timezone of ["UTC", "Asia/Manila", "America/Los_Angeles"]) test(`date-only round trips without shifting in ${timezone}`, () => {
  const prior = process.env.TZ; process.env.TZ = timezone;
  try { for (const date of ["0001-01-01", "0099-02-28", "2024-02-29", "2026-12-31"]) assert.equal(calendarDateKey(calendarDate(date)), date); }
  finally { if (prior === undefined) delete process.env.TZ; else process.env.TZ = prior; }
});
test("isolated immutable store supports create/edit and retains multiple same-day events", () => {
  const input = fixtures(), store = createCalendarDemoStore(input), initial = store.getSnapshot(); let updates = 0;
  const unsubscribe = store.subscribe(() => updates++);
  const result = store.create(values, manage, submission); assert.ok(result.ok);
  assert.equal(store.getSnapshot().events.length, input.length + 1);
  assert.equal(store.getSnapshot().events.filter(row => row.date === values.date).length, 3);
  assert.ok(store.update(result.id, { ...values, title: "Updated fictional event" }, manage).ok);
  assert.equal(store.getSnapshot().events.at(-1)!.title, "Updated fictional event");
  assert.equal(initial.events.length, input.length); assert.equal(input.length, 6);
  assert.ok(Object.isFrozen(store.getSnapshot().events[0])); assert.equal(store.getServerSnapshot(), initial);
  unsubscribe(); assert.equal(updates, 2); assert.equal(createCalendarDemoStore(input).getSnapshot().events.length, 6);
});
test("duplicate submission protection is technical only; names/date may repeat", () => {
  const store = createCalendarDemoStore([]);
  assert.ok(store.create(values, manage, submission).ok);
  assert.deepEqual(store.create(values, manage, submission.toUpperCase()), { ok: false, reason: "conflict" });
  assert.ok(store.create(values, manage, "10000000-0000-4000-8000-000000000002").ok);
  assert.equal(store.getSnapshot().events.length, 2);
});
test("removal and recovery retain complete data/id without permanent deletion", () => {
  const store = createCalendarDemoStore(fixtures()), original = store.getSnapshot().events[0];
  assert.ok(store.remove(original.id, manage).ok); assert.equal(store.getSnapshot().events.length, 5);
  assert.deepEqual(store.getSnapshot().removed, [original]);
  assert.deepEqual(store.update(original.id, values, manage), { ok: false, reason: "missing" });
  assert.deepEqual(store.remove(original.id, manage), { ok: false, reason: "missing" });
  assert.ok(store.restore(original.id, manage).ok); assert.equal(store.getSnapshot().removed.length, 0);
  assert.deepEqual(store.getSnapshot().events.at(-1), original);
  assert.deepEqual(store.restore(original.id, manage), { ok: false, reason: "missing" });
});
for (const caps of [{ view: false, manage: true }, { view: true, manage: false }, { view: false, manage: false }]) test(`denied mutations leave snapshots untouched: ${JSON.stringify(caps)}`, () => {
  const store = createCalendarDemoStore(fixtures()), initial = store.getSnapshot(), id = initial.events[0].id;
  for (const result of [store.create(values, caps, submission), store.update(id, values, caps), store.remove(id, caps), store.restore(id, caps)]) assert.deepEqual(result, { ok: false, reason: "forbidden" });
  assert.equal(store.getSnapshot(), initial);
});
test("forged identifiers, scopes, actors and removal metadata are rejected", () => {
  const store = createCalendarDemoStore(fixtures()), initial = store.getSnapshot();
  for (const field of ["actorId", "id", "program", "visibility", "removed", "demonstration"]) assert.equal(store.create({ ...values, [field]: "forged" }, manage, submission).ok, false);
  for (const id of ["../../private", "demo-calendar-0", "demo-calendar-9999999999", "", "private-record"]) assert.equal(store.remove(id, manage).ok, false);
  assert.deepEqual(store.remove("demo-calendar-999", manage), { ok: false, reason: "missing" });
  assert.equal(store.getSnapshot(), initial); assert.equal(store.create(values, manage, "not-a-uuid").ok, false);
});
test("store refuses non-demo, program-bound, invalid or duplicate initial fixtures", () => {
  const event = fixtures()[0];
  for (const rows of [[event, event], [{ ...event, demonstration: false }], [{ ...event, program: "TUPAD" }], [{ ...event, visibility: "program" }], [{ ...event, date: "invalid" }]]) assert.throws(() => createCalendarDemoStore(rows as never), /Valid fictional/);
});
test("page requires server access before rendering the database-backed calendar", () => {
  const page = readFileSync("src/app/(workspace)/calendar/page.tsx", "utf8");
  assert.ok(page.indexOf('await requirePageAccess("/calendar")') < page.indexOf("CalendarContent context={context}"));
  for (const file of readdirSync("src/features/calendar")) {
    assert.doesNotMatch(readFileSync(`src/features/calendar/${file}`, "utf8"), /console\.|process\.env|localStorage|sessionStorage|getDatabase\(|fetch\(|["']use server["']|from ["']postgres/);
  }
});
