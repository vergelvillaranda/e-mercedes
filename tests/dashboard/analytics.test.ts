import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getAnalyticsSnapshot, summarizeProgram, type AnalyticsRow } from "../../src/features/dashboard/analytics.server";
import { analyticsMonth, countGroups, decimalMinor, minorDecimal, formatRecordedAmount, illustrativeActivity, supportedTrend } from "../../src/features/dashboard/analytics-model";
import { REPORT_PROGRAMS } from "../../src/features/reports/model";
import { AccessError } from "../../src/lib/auth/policy";
import { dashboardContext } from "./fixtures";

const all = () => getAnalyticsSnapshot(dashboardContext(), true);
const sampleCounts = { JOB_FAIRS: 0, TUPAD: 24, SPES: 12, LIVELIHOOD: 8, OFW: 6, TESDA: 10, JOB_SEEKERS: 18, JOB_REFERRALS: 9, CDSP: 4, GIP: 5, ARTA: 7 };
for (const definition of REPORT_PROGRAMS) {
  test(`${definition.program}: recorded status labels and counts use the canonical module fixtures`, () => {
    const program = all().programs.find(item => item.program === definition.program)!;
    assert.equal(program.total, sampleCounts[definition.program]); assert.equal(program.href, definition.href);
    const statuses = program.panels.find(panel => panel.key === "status")!;
    assert.equal(statuses.data.state, "available");
    if (statuses.data.state !== "available") return;
    assert.deepEqual(statuses.data.value.map(point => point.label), [...definition.statuses]);
    assert.equal(statuses.data.value.reduce((sum, point) => sum + point.value, 0), sampleCounts[definition.program]);
    assert.ok(program.panels.every(panel => panel.sourceFields.length > 0 && panel.description.length > 0));
  });
  test(`${definition.program}: reporting dates are never invented from free text or statuses`, () => {
    const program = all().programs.find(item => item.program === definition.program)!;
    const monthly = program.panels.find(panel => panel.key === "monthly")!;
    assert.equal(monthly.data.state, definition.periodBasis ? "available" : "unavailable");
    const january = Math.min(11, sampleCounts[definition.program] - 1), february = Math.max(0, sampleCounts[definition.program] - 12);
    if (monthly.data.state === "available") assert.deepEqual(monthly.data.value, [{ label: "2026-01", value: january }, ...(february ? [{ label: "2026-02", value: february }] : [])]);
    const selected = getAnalyticsSnapshot(dashboardContext(), true, "2026-01").programs.find(item => item.program === definition.program)!;
    assert.equal(selected.total, definition.periodBasis ? january : null);
    if (!definition.periodBasis) assert.ok(selected.panels.every(panel => panel.data.state === "unavailable"));
  });
}
test("all grouping transformations preserve record counts and explicitly retain missing categories", () => {
  for (const program of all().programs) for (const panel of program.panels.filter(panel => panel.key.startsWith("group-"))) {
    assert.equal(panel.data.state, "available");
    if (panel.data.state === "available") assert.equal(panel.data.value.reduce((sum, point) => sum + point.value, 0), sampleCounts[program.program]);
  }
  assert.deepEqual(countGroups(["A", null, "", "B", "A"]), [{ label: "A", value: 2 }, { label: "B", value: 1 }, { label: "Not recorded", value: 2 }]);
});
test("synthetic financial aggregates remain exact, include recorded zeroes and exclude missing amounts", () => {
  for (const key of ["LIVELIHOOD", "CDSP", "GIP", "TUPAD"]) {
    const panel = all().programs.find(program => program.program === key)!.panels.find(panel => panel.key === "amounts")!;
    assert.equal(panel.kind, "money"); assert.match(panel.description, /Not verified payments/);
    assert.ok(panel.data.state === "available");
    const sum = panel.data.value.reduce((sum, point) => sum + decimalMinor(point.amount!), BigInt(0));
    assert.equal(minorDecimal(sum), ({ TUPAD: "5700.00", LIVELIHOOD: "229.99", CDSP: "110.00", GIP: "119.99" } as Record<string, string>)[key]);
    assert.equal(panel.missing, key === "TUPAD" ? 23 : 1);
  }
  assert.equal(minorDecimal(decimalMinor("0.10") + decimalMinor("0.20")), "0.30");
  assert.equal(formatRecordedAmount("999999999999999999.01"), "PHP 999,999,999,999,999,999.01");
  for (const value of ["-1.00", "1e3", "NaN", "0.001", "01.00", " 1.00"]) assert.throws(() => decimalMinor(value), /INVALID_RECORDED_AMOUNT/);
});
test("date-only grouping rejects invalid dates and never treats years, schedules or batch labels as months", () => {
  assert.equal(analyticsMonth("2024-02-29"), "2024-02"); assert.equal(analyticsMonth("2026-01"), "2026-01");
  for (const value of [null, "2026-02-29", "Demo Batch A / 2026", "2026", "DEMO-SCHEDULE-0001", "2026-01-01T00:00:00Z", "2026-01-32"]) assert.equal(analyticsMonth(value), null);
});
test("cross-program aggregation labels records, not unique people, hiring rates or outcomes", () => {
  const snapshot = all(), trend = supportedTrend(snapshot.programs);
  assert.match(trend.unit, /not unique people/); assert.match(trend.description, /not people served/);
  assert.ok(trend.data.state === "available"); assert.deepEqual(trend.data.value, [{ label: "2026-01", value: 39 }, { label: "2026-02", value: 6 }]);
  assert.equal(snapshot.programs.reduce((sum, program) => sum + (program.total ?? 0), 0), 103);
  assert.deepEqual(snapshot.periods, ["2026-01", "2026-02"]);
});
test("ARTA comparisons preserve recorded zeroes, complete pairs and explicit recorded statuses", () => {
  const program = all().programs.find(item => item.program === "ARTA")!, panel = program.panels.find(item => item.key === "processing")!;
  assert.ok(panel.data.state === "available"); assert.equal(panel.data.value.length, 6);
  assert.ok(panel.data.value.some(point => point.secondary === 0)); assert.equal(panel.missing, 1);
  assert.equal(program.panels.filter(item => item.key.startsWith("month-")).length, 3);
  assert.match(panel.description, /no legal compliance formula/);
});
test("illustrative timelines are varied, bounded, conserve sample totals and never change recorded-date panels", () => {
  const programs = all().programs, before = JSON.stringify(programs), illustration = illustrativeActivity(programs);
  assert.equal(illustration.points.length, 10); assert.equal(illustration.series.length, 4);
  for (const series of illustration.series) {
    const values = illustration.points.map(point => Number(point[series.key]));
    assert.ok(values.every(value => Number.isSafeInteger(value) && value >= 0)); assert.ok(new Set(values).size > 1);
    assert.equal(values.reduce((sum, value) => sum + value, 0), programs.find(program => program.program === series.key)!.total);
  }
  assert.equal(JSON.stringify(programs), before);
  assert.equal(programs.find(program => program.program === "TUPAD")!.panels.find(panel => panel.key === "monthly")!.data.state, "unavailable");
  const scoped = getAnalyticsSnapshot(dashboardContext("VIEWER", ["SPES"]), true);
  const json = JSON.stringify(illustrativeActivity(scoped.programs)); assert.match(json, /SPES/); assert.doesNotMatch(json, /TUPAD|OFW|TESDA|JOB_SEEKERS/);
  assert.equal(illustrativeActivity([]).series.length, 0); assert.ok(new Set(programs.map(program => program.total)).size >= 8);
});
test("revoked grants, disabled/mismatched identities and missing assignments fail closed", () => {
  const context = dashboardContext("VIEWER", ["SPES"]);
  const one = getAnalyticsSnapshot(context, true); assert.deepEqual(one.programs.map(item => item.program), ["SPES"]);
  const json = JSON.stringify(one); assert.doesNotMatch(json, /TUPAD|ARTA|Livelihood|JOB_SEEKERS/);
  assert.equal(getAnalyticsSnapshot({ ...context, programs: [] }, true).programs.length, 0);
  assert.equal(getAnalyticsSnapshot({ ...context, permissions: ["dashboard.view"] }, true).programs.length, 0);
  for (const item of [{ ...context, profile: { ...context.profile, accountStatus: "DISABLED" as never } }, { ...context, user: { id: "forged" } }, { ...context, permissions: [] }]) assert.throws(() => getAnalyticsSnapshot(item, true), AccessError);
  const admin = dashboardContext(); assert.ok(!getAnalyticsSnapshot({ ...admin, permissions: admin.permissions.filter(key => key !== "spes.view") }, true).programs.some(program => program.program === "SPES"));
});
test("overview never reads synthetic rows or returns available numeric aggregates", () => {
  const snapshot = getAnalyticsSnapshot(dashboardContext(), false);
  assert.deepEqual(snapshot.periods, []);
  for (const program of snapshot.programs) { assert.equal(program.total, null); assert.ok(program.panels.every(panel => panel.data.state === "unavailable")); }
});
test("empty periods are genuine zero populations; undefined period sources are unavailable", () => {
  const snapshot = getAnalyticsSnapshot(dashboardContext(), true, "2027-03");
  for (const program of snapshot.programs) {
    assert.equal(program.total, program.periodBasis ? 0 : null);
    if (program.periodBasis) assert.ok(program.panels.every(panel => panel.data.state === "empty"));
    else assert.ok(program.panels.every(panel => panel.data.state === "unavailable"));
  }
  assert.equal(supportedTrend(snapshot.programs).data.state, "empty");
  assert.equal(supportedTrend(snapshot.programs.filter(program => !program.periodBasis)).data.state, "unavailable");
});
test("invalid query values and ambiguous arrays do not fall back to broader data", () => {
  for (const value of ["live", "2026-13", "2026-1", ["all"], { period: "all" }, "2026-01<script>"]) assert.throws(() => getAnalyticsSnapshot(dashboardContext(), true, value), /INVALID_ANALYTICS_PERIOD/);
});
test("minimized aggregate payloads have no personal records, contact, identifiers or provenance", () => {
  const json = JSON.stringify(all());
  assert.doesNotMatch(json, /Beneficiary|Applicant|Student|Job Seeker [0-9]|Intern [0-9]|fullName|applicantName|contact|birthdate|sourceFile|sourceSheet|demo-tupad|00000000-|actorId|password|token|dailyWage/);
  assert.ok(Buffer.byteLength(json) < 80_000);
  const source = readFileSync("src/features/dashboard/analytics.server.ts", "utf8");
  assert.match(source, /import "server-only"/); assert.ok(source.indexOf("assertProgramAccess(context") < source.indexOf("const rows = demonstration"));
});
test("synthetic empty/missing/zero amount source distinctions and invalid processing days", () => {
  const definition = REPORT_PROGRAMS.find(item => item.program === "LIVELIHOOD")!;
  const source = { definition, unit: "application records", groups: ["Project type"], dateBasis: "Date Filed", money: "Recorded assistance amount", rows: () => [] };
  const rows: AnalyticsRow[] = [{ demonstration: true, status: "Released", date: "2026-01-01", groups: ["Fictional A"], amount: "0.00" }, { demonstration: true, status: "Pending", date: null, groups: ["Fictional A"], amount: null }];
  const panel = summarizeProgram(source, rows, "all").panels.find(panel => panel.key === "amounts")!;
  assert.equal(panel.missing, 1); assert.ok(panel.data.state === "available"); assert.deepEqual(panel.data.value, [{ label: "Fictional A", value: 1, amount: "0.00" }]);
  assert.equal(rows[0].status, "Released"); // No classification or release inference.
  assert.throws(() => summarizeProgram({ ...source, definition: REPORT_PROGRAMS.find(item => item.program === "ARTA")! }, [{ ...rows[0], status: "Compliant", target: "bad", actual: "1" }], "all"), /INVALID_RECORDED_DAYS/);
});
