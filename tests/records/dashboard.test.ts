import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";
import { SYSTEM_ROLES } from "../../src/db/catalog";
import { AccessError } from "../../src/lib/auth/policy";
import { getDashboardSnapshot, getLmiDocumentResponse } from "../../src/features/dashboard/data.server";
import { currentReportingMonth, calendarDate, calendarDateKey, monthLabel, isReportingMonth } from "../../src/features/dashboard/dates";
import { availabilityText, statisticValue, EVENT_TYPES, type Availability } from "../../src/features/dashboard/model";
import { dashboardContext } from "../dashboard/fixtures";

test("overview contains the exact four core and four special metric contracts", () => {
  const data = getDashboardSnapshot(dashboardContext(), "overview", "2026-10");
  assert.deepEqual(data.core.map(x => x.label), ["Active Vacancies", "TUPAD Applicants (current month)", "ARTA Compliance Percentage", "Livelihood Pending"]);
  assert.deepEqual(data.special.map(x => x.label), ["Local Registration Authentication", "Special Recruitment Authentication", "Community Development Support", "Scholarship/SPES"]);
  for (const metric of [...data.core, ...data.special]) { assert.equal(metric.data.state, "unavailable"); assert.equal(statisticValue(metric), "Data unavailable"); assert.equal("value" in metric.data, false); }
  for (const field of [data.trends, data.categories, data.calendar, data.activity]) { assert.equal(field.state, "unavailable"); assert.equal("value" in field, false); }
});
for (const mode of [undefined, "overview", "live", ["demonstration"], "demonstration<script>", true, {}]) test(`mode fails closed unless exact opt-in: ${JSON.stringify(mode)}`, () => {
  assert.equal(getDashboardSnapshot(dashboardContext(), mode).mode, "overview");
});
test("undefined vacancy/authentication/ARTA calculations stay unavailable even in demo mode", () => {
  const data = getDashboardSnapshot(dashboardContext(), "demonstration");
  for (const metric of [...data.core, ...data.special]) assert.equal(metric.data.state, "unavailable");
  assert.equal(data.core.find(x => x.key === "arta")!.unit, "percent");
  assert.match((data.core.find(x => x.key === "vacancies")!.data as {reason:string}).reason, /Referrals are not vacancies/);
});
for (const { key } of SYSTEM_ROLES) test(`dashboard uses actual grants and assignments, not role defaults: ${key}`, () => {
  const context = dashboardContext(key, ["TUPAD"]), data = getDashboardSnapshot(context, "demonstration", "2026-10");
  assert.equal(data.mode, "demonstration");
  assert.equal(data.core.some(x => x.key === "tupad"), true);
  assert.equal(data.core.some(x => x.key === "job-seekers" || x.key === "referrals"), false);
  assert.equal(data.special.some(x => x.key === "spes"), key === "SUPER_ADMIN");
  assert.ok(data.categories.state === "available");
  const categoryPrograms = data.categories.value.map(x => x.program);
  assert.deepEqual(categoryPrograms, data.analytics.programs.map(program => program.program));
  assert.ok(!categoryPrograms.includes("JOB_SEEKERS") && !categoryPrograms.includes("JOB_REFERRALS"));
  if (key !== "SUPER_ADMIN") assert.deepEqual(categoryPrograms, ["TUPAD"]);
  assert.equal(data.activity.state, key === "ADMIN" || key === "SUPER_ADMIN" ? "available" : "unavailable");
  assert.equal(data.lmi.allowed, key !== "ENCODER");
  const revoked = { ...context, permissions: ["dashboard.view"] as const };
  const denied = getDashboardSnapshot(revoked, "demonstration");
  assert.equal(denied.core.length, 1); assert.equal(denied.special.length, 2);
  assert.equal(denied.trends.state, "unavailable"); assert.equal(denied.categories.state, "unavailable"); assert.equal(denied.calendar.state, "unavailable"); assert.equal(denied.lmi.allowed, false);
});
test("missing dashboard permission and disabled profiles deny before DTO generation", () => {
  const context = dashboardContext();
  for (const value of [{ ...context, permissions: [] }, { ...context, profile: { ...context.profile, accountStatus: "DISABLED" as never } }]) assert.throws(() => getDashboardSnapshot(value), AccessError);
});
test("cross-program data never reaches aggregate, category or activity DTOs", () => {
  const context = { ...dashboardContext("ADMIN", ["SPES"]), permissions: ["dashboard.view", "audit.view", "spes.view"] as const };
  const data = getDashboardSnapshot(context, "demonstration", "2026-10");
  assert.ok(data.categories.state === "available" && data.activity.state === "available");
  assert.deepEqual(data.categories.value.map(x => x.program), ["SPES"]);
  assert.equal(data.trends.state, "unavailable"); // SPES has no approved reporting-date field.
  assert.deepEqual(data.analytics.programs.map(x => x.program), ["SPES"]);
  assert.equal(data.activity.value.length, 1); assert.match(data.activity.value[0].summary, /SPES/);
  const serialized = JSON.stringify(data);
  for (const text of ["TUPAD", "Livelihood Pending", "Job Seekers", "Job Referrals", "actorUserId", "newValues", "oldValues", "synthetic-role", context.user.id]) assert.equal(serialized.includes(text), false);
});
test("synthetic trends use actual dated fixtures; category counts include undated records", () => {
  const data = getDashboardSnapshot(dashboardContext(), "demonstration", "2026-01");
  assert.ok(data.trends.state === "available" && data.categories.state === "available" && data.activity.state === "available");
  assert.equal(data.trends.source, "synthetic"); assert.deepEqual(data.trends.value, [{ month: "2026-01", applications: 20 }]);
  assert.equal(data.categories.value.reduce((sum, point) => sum + point.applications, 0), 76);
  assert.equal(data.categories.value.find(x => x.program === "ARTA")!.applications, 7);
  assert.deepEqual([...data.activity.value].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)), data.activity.value);
});
for (const source of ["verified", "synthetic"] as const) test(`zero, empty and unknown remain distinct for ${source} input contracts`, () => {
  const data = { key: "test", label: "Test only", unit: "count" as const, data: { state: "available" as const, source, value: 0 } };
  assert.equal(statisticValue(data), "0");
  assert.equal(statisticValue({ ...data, data: { state: "empty", source } }), "0");
  assert.equal(statisticValue({ ...data, unit: "percent", data: { state: "empty", source } }), "No records");
  assert.equal(statisticValue({ ...data, data: { state: "unavailable", reason: "Pending" } }), "Data unavailable");
  assert.equal(statisticValue({ ...data, unit: "percent", data: { state: "available", source, value: 0 } }), "0%");
  for (const value of [NaN, Infinity, -1, 0.5, Number.MAX_SAFE_INTEGER + 1]) assert.equal(statisticValue({ ...data, data: { state: "available", source, value } }), "Data unavailable");
  assert.equal(statisticValue({ ...data, unit: "percent", data: { state: "available", source, value: 101 } }), "Data unavailable");
});
for (const state of ["loading", "error", "unavailable"] as const) test(`availability label is explicit: ${state}`, () => {
  const data: Availability<number> = { state, reason: "Safe explanation" };
  assert.notEqual(availabilityText(data), "0"); assert.equal("value" in data, false);
});
test("reporting month handles Manila year/month boundaries without working-day assumptions", () => {
  assert.equal(currentReportingMonth(new Date("2025-12-31T15:59:59Z")), "2025-12");
  assert.equal(currentReportingMonth(new Date("2025-12-31T16:00:00Z")), "2026-01");
  assert.equal(monthLabel("2026-02"), "February 2026");
  assert.ok(isReportingMonth("0001-01")); assert.ok(isReportingMonth("9999-12"));
  for (const value of ["0000-01", "2026-00", "2026-13", "2026-1", "2026-01-01", "invalid"]) assert.throws(() => getDashboardSnapshot(dashboardContext(), "overview", value));
});
test("calendar dates preserve date-only values, leap years and early years", () => {
  for (const value of ["0001-01-01", "0099-02-28", "2024-02-29", "2026-12-31", "9999-12-31"]) assert.equal(calendarDateKey(calendarDate(value)), value);
  for (const value of ["2026-02-29", "2026-01-00", "2026-04-31", "2026-01-01T00:00:00Z", "0000-01-01"]) assert.throws(() => calendarDate(value));
  assert.deepEqual(EVENT_TYPES, ["Job Fair", "Deadline", "Meeting", "Training", "Other"]);
});
test("calendar data and activity require separate actual permissions", () => {
  const base = dashboardContext();
  assert.equal(getDashboardSnapshot({ ...base, permissions: ["dashboard.view", "audit.view", "tupad.view"] }, "demonstration").calendar.state, "unavailable");
  const snapshot = getDashboardSnapshot({ ...base, permissions: ["dashboard.view", "calendar.view", "tupad.view"] }, "demonstration");
  assert.equal(snapshot.activity.state, "unavailable"); assert.ok(snapshot.calendar.state === "available");
  assert.deepEqual(snapshot.calendar.value.map(x => x.type), [...EVENT_TYPES]);
  for (const event of snapshot.calendar.value) assert.deepEqual(Object.keys(event).sort(), ["date", "id", "title", "type"]);
});
test("LMI response denies missing scope, disabled, anonymous and unavailable identities safely", async () => {
  const base = dashboardContext();
  const cases: [() => Promise<typeof base>, number][] = [
    [async () => { throw new AccessError("unauthenticated"); }, 401],
    [async () => ({ ...base, permissions: ["dashboard.view"] }), 403],
    [async () => ({ ...base, permissions: ["reports.view"] }), 403],
    [async () => ({ ...base, profile: { ...base.profile, accountStatus: "DISABLED" as never } }), 403],
    [async () => { throw new Error("SYNTHETIC_PRIVATE_TOKEN_DOCUMENT_ID"); }, 503],
    [async () => base, 404],
  ];
  for (const [provider, status] of cases) {
    const response = await getLmiDocumentResponse(provider);
    assert.equal(response.status, status); assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("vary"), "Cookie"); assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.doesNotMatch(await response.text(), /TOKEN|DOCUMENT_ID|%PDF|00000000/);
  }
});
test("actual LMI GET delegates to the verified ACTIVE-profile boundary on every request", async () => {
  const filename = "src/app/(workspace)/dashboard/lmi/route.ts", requireForTest = createRequire(import.meta.url);
  const output = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const loaded = { exports: {} }; let calls = 0;
  vm.runInThisContext("(function(require,module,exports){" + output + "\n})", { filename })((name: string) => {
    if (name === "@/lib/auth/server") return { requireActiveProfile: async () => { calls++; return dashboardContext(); } };
    if (name === "@/features/dashboard/data.server") return requireForTest("../../src/features/dashboard/data.server.ts");
    throw new Error("UNEXPECTED_IMPORT");
  }, loaded, loaded.exports);
  const get = (loaded.exports as { GET: () => Promise<Response> }).GET;
  assert.equal((await get()).status, 404); assert.equal((await get()).status, 404); assert.equal(calls, 2);
});
test("dashboard leaf guards precede DTO creation; no live DB, raw logging or writes", () => {
  const page = readFileSync("src/app/(workspace)/dashboard/page.tsx", "utf8");
  assert.ok(page.indexOf('await requirePageAccess("/dashboard")') < page.indexOf("return <DashboardWorkspace"));
  for (const file of readdirSync("src/features/dashboard").filter(file => /\.tsx?$/.test(file))) {
    const source = readFileSync(`src/features/dashboard/${file}`, "utf8");
    assert.doesNotMatch(source, /console\.|getDatabase\(|process\.env|localStorage|sessionStorage|auditLogs|from ["']postgres|["']use server["']/);
  }
  const pdf = readFileSync("src/features/dashboard/lmi-renderer.tsx", "utf8");
  assert.match(pdf, /redirect: "error"/); assert.match(pdf, /URL\.revokeObjectURL/); assert.match(pdf, /isEvalSupported: false/); assert.match(pdf, /renderAnnotationLayer=\{false\}/);
  assert.doesNotMatch(pdf, /https?:|unpkg|cdn/);
});
