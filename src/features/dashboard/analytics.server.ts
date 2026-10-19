import "server-only";
import type { AuthorizationContext } from "@/lib/auth/types";
import { AccessError, assertPermission, assertProgramAccess, canPerformProgramOperation } from "@/lib/auth/policy";
import { REPORT_PROGRAMS } from "@/features/reports/model";
import { TUPAD_DEMO_RECORDS } from "@/features/tupad/demo-data.server";
import { SPES_DEMO_RECORDS } from "@/features/spes/demo-data.server";
import { LIVELIHOOD_DEMO_RECORDS } from "@/features/livelihood/demo-data.server";
import { OFW_DEMO_RECORDS } from "@/features/ofw/demo-data.server";
import { TESDA_DEMO_RECORDS } from "@/features/tesda/demo-data.server";
import { JOB_SEEKERS_DEMO_RECORDS } from "@/features/job-seekers/demo-data.server";
import { JOB_REFERRALS_DEMO_RECORDS } from "@/features/job-referrals/demo-data.server";
import { CDSP_DEMO_RECORDS } from "@/features/cdsp/demo-data.server";
import { GIP_DEMO_RECORDS } from "@/features/gip/demo-data.server";
import { ARTA_DEMO_RECORDS } from "@/features/arta/demo-data.server";
import { DASHBOARD_SAMPLE_COUNTS, analyticsMonth, countGroups, decimalMinor, minorDecimal, type AnalyticsPanel, type AnalyticsPoint, type AnalyticsSnapshot, type ProgramAnalytics } from "./analytics-model";
import { isReportingMonth } from "./dates";

// Purpose-specific projections: no beneficiary names, contacts, identifiers,
// provenance or raw records leave this server-only adapter boundary.
export type AnalyticsRow = {
  demonstration: true; status: string; date: string | null; groups: readonly (string | null)[];
  amount?: string | null; days?: number | null; target?: string | null; actual?: string | null;
};
type Definition = typeof REPORT_PROGRAMS[number];
type Source = {
  definition: Definition; unit: string; groups: readonly string[];
  dateBasis?: string; money?: string; rows: () => readonly AnalyticsRow[];
};
const source = (program: Definition["program"], unit: string, groups: readonly string[], rows: Source["rows"], extra: Partial<Pick<Source, "dateBasis" | "money">> = {}): Source => ({
  definition: REPORT_PROGRAMS.find(item => item.program === program)!, unit, groups, rows, ...extra,
});
const SOURCES: readonly Source[] = [
  source("TUPAD", "participation records", ["Batch/period", "Days worked"], () => TUPAD_DEMO_RECORDS.map(r => ({ demonstration: r.demonstration, status: r.status, date: null, groups: [r.batchPeriod, r.daysWorked === null ? null : String(r.daysWorked)], days: r.daysWorked, amount: r.totalAmount })), { money: "Recorded total amount" }),
  source("SPES", "application records", ["School", "Assigned employer"], () => SPES_DEMO_RECORDS.map(r => ({ demonstration: r.demonstration, status: r.applicationStatus, date: null, groups: [r.school, r.assignedEmployer] }))),
  source("LIVELIHOOD", "application records", ["Project type"], () => LIVELIHOOD_DEMO_RECORDS.map(r => ({ demonstration: r.demonstration, status: r.status, date: r.dateFiled, groups: [r.projectType], amount: r.assistanceAmount })), { dateBasis: "Date Filed", money: "Recorded assistance amount" }),
  source("OFW", "assistance records", ["Destination country", "Recruitment agency"], () => OFW_DEMO_RECORDS.map(r => ({ demonstration: r.demonstration, status: r.status, date: null, groups: [r.destinationCountry, r.recruitmentAgency] }))),
  source("TESDA", "training records", ["Course", "Training provider"], () => TESDA_DEMO_RECORDS.map(r => ({ demonstration: r.demonstration, status: r.status, date: null, groups: [r.course, r.trainingProvider] }))),
  source("JOB_SEEKERS", "registration records", ["Skill/field"], () => JOB_SEEKERS_DEMO_RECORDS.map(r => ({ demonstration: r.demonstration, status: r.status, date: r.dateRegistered, groups: [r.skillField] })), { dateBasis: "Date Registered" }),
  source("JOB_REFERRALS", "referral records", ["Employer", "Position"], () => JOB_REFERRALS_DEMO_RECORDS.map(r => ({ demonstration: r.demonstration, status: r.status, date: r.dateIssued, groups: [r.employer, r.position] })), { dateBasis: "Date Issued" }),
  source("CDSP", "activity records", ["Activity"], () => CDSP_DEMO_RECORDS.map(r => ({ demonstration: r.demonstration, status: r.status, date: r.activityDate, groups: [r.activity], amount: r.budget })), { dateBasis: "Date", money: "Recorded budget" }),
  source("GIP", "internship records", ["Assigned office"], () => GIP_DEMO_RECORDS.map(r => ({ demonstration: r.demonstration, status: r.status, date: r.startDate, groups: [r.assignedOffice], amount: r.monthlyAllowance })), { dateBasis: "Start Date", money: "Recorded monthly allowance" }),
  source("ARTA", "transaction records", ["Service/transaction"], () => ARTA_DEMO_RECORDS.map(r => ({ demonstration: r.demonstration, status: r.status, date: r.reportingMonth, groups: [r.serviceTransaction], target: r.targetProcessingDays, actual: r.actualDays })), { dateBasis: "Reporting Month" }),
];

export function summarizeProgram(source: Source, rows: readonly AnalyticsRow[], period: string, demo = true): ProgramAnalytics {
  const { definition, dateBasis, unit } = source;
  const missing = rows.filter(row => !analyticsMonth(row.date)).length;
  const filtered = period === "all" ? rows : dateBasis ? rows.filter(row => analyticsMonth(row.date) === period) : [];
  const periodUnavailable = period !== "all" && !dateBasis;
  const panels: AnalyticsPanel[] = [];
  function panel(key: string, title: string, kind: AnalyticsPanel["kind"], fields: string, points: readonly AnalyticsPoint[], description: string, absent = 0, blocked?: string, panelUnit = unit) {
    const reason = !demo ? "Live analytics not connected. No operational records are queried." : blocked ?? (periodUnavailable ? "This module has no reliable reporting-date field. Choose All recorded periods for its snapshot." : null);
    panels.push({ key, title, kind, unit: panelUnit, sourceFields: fields, description, missing: absent,
      data: reason ? { state: "unavailable", reason } : points.length ? { state: "available", source: "synthetic", value: points } : { state: "empty", source: "synthetic" } });
  }
  panel("status", "Recorded status distribution", "donut", definition.program === "SPES" ? "Application Status" : "Status", filtered.length ? definition.statuses.map(label => ({ label, value: filtered.filter(row => row.status === label).length })) : [], "Current recorded statuses, not transitions, verified outcomes or a conversion funnel.");
  source.groups.forEach((label, index) => {
    panel(`group-${index}`, `${label} breakdown`, index === 0 && ["TUPAD", "CDSP", "GIP"].includes(definition.program) ? "bar" : "horizontal", label,
      countGroups(filtered.map(row => row.groups[index])), "Counts of records, not unique beneficiaries. Missing values remain Not recorded.", filtered.filter(row => !row.groups[index]).length);
  });
  panel("monthly", dateBasis ? `${dateBasis} trend` : "Monthly activity", definition.program === "JOB_SEEKERS" ? "line" : "area", dateBasis ?? "No reliable date field",
    countGroups(filtered.map(row => analyticsMonth(row.date)).filter((month): month is string => month !== null)),
    "Grouped by the recorded date only; not inferred activity, deployment, payment or certification dates.", missing,
    dateBasis ? undefined : definition.program === "TUPAD" ? "Batch/period is free text, not a reliable month. No participation date is defined." : definition.program === "TESDA" ? "Schedule is free text, not an approved dated training calendar." : "No reliable reporting-date field is defined for this module.");
  if (source.money) {
    const totals = new Map<string, { amount: bigint; count: number }>(); let absent = 0;
    for (const row of filtered) {
      if (row.amount === null || row.amount === undefined) { absent++; continue; }
      const label = row.groups[0] || "Not recorded", current = totals.get(label) ?? { amount: BigInt(0), count: 0 };
      current.amount += decimalMinor(row.amount); current.count++; totals.set(label, current);
    }
    panel("amounts", source.money, "money", `${source.money} · ${source.groups[0]}`, [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([label, item]) => ({ label, value: item.count, amount: minorDecimal(item.amount) })),
      "Exact recorded sums only. Missing amounts are excluded, not zero. Not verified payments, spending, utilization or fund disbursement.", absent, undefined, "PHP recorded, not paid");
  }
  if (definition.program === "ARTA") {
    for (const row of filtered) for (const days of [row.target, row.actual]) {
      if (days !== null && days !== undefined && !/^(?:0|[1-9][0-9]{0,9})$/.test(days)) throw new Error("INVALID_RECORDED_DAYS");
    }
    const complete = filtered.filter(row => row.target !== null && row.target !== undefined && row.actual !== null && row.actual !== undefined);
    panel("processing", "Target versus actual processing days", "grouped", "Service/Transaction · Target Processing Days · Actual Days",
      complete.map(row => ({ label: row.groups[0] || "Not recorded", value: Number(row.target), secondary: Number(row.actual) })),
      "Recorded day values only; no legal compliance formula, working-day adjustment or inferred status. Incomplete pairs are excluded.", filtered.length - complete.length, undefined, "recorded days");
    panel("services", "Services by recorded status", "horizontal", "Service/Transaction · Status", countGroups(filtered.map(row => `${row.groups[0] || "Not recorded"} · ${row.status}`)), "Recorded service/status groups, not calculated legal compliance.");
    const months = [...new Set(filtered.map(row => analyticsMonth(row.date)).filter((month): month is string => month !== null))].sort();
    for (const status of definition.statuses) panel(`month-${status}`, `${status} by reporting month`, "bar", "Reporting Month · Status", months.map(label => ({ label, value: filtered.filter(row => analyticsMonth(row.date) === label && row.status === status).length })), "Explicit recorded ARTA status only; no derived compliance percentage.", missing);
  }
  return { program: definition.program, label: definition.label, href: definition.href, unit, periodBasis: dateBasis ?? null,
    total: demo && !periodUnavailable ? filtered.length : null, dated: demo && !periodUnavailable ? filtered.filter(row => analyticsMonth(row.date)).length : 0,
    excluded: demo && period !== "all" && dateBasis ? missing : 0, panels };
}

/** Actual grants/assignments gate each projection BEFORE its source is read.
 * No DB connector, provider request, arbitrary query or browser record corpus. */
export function getAnalyticsSnapshot(context: AuthorizationContext, demonstration: boolean, period: unknown = "all"): AnalyticsSnapshot {
  assertPermission(context, "dashboard.view");
  if (context.user.id !== context.profile.id || context.profile.roleId !== context.role.id) throw new AccessError("forbidden");
  if (typeof period !== "string" || (period !== "all" && !isReportingMonth(period))) throw new Error("INVALID_ANALYTICS_PERIOD");
  const periods = new Set<string>(), programs: ProgramAnalytics[] = [];
  for (const item of SOURCES) {
    const permission = `${item.definition.program.toLowerCase()}.view` as Parameters<typeof assertProgramAccess>[2];
    if (!canPerformProgramOperation(context, item.definition.program, permission)) continue;
    assertProgramAccess(context, item.definition.program, permission);
    const rows = demonstration ? item.rows().slice(0, DASHBOARD_SAMPLE_COUNTS[item.definition.program]) : [];
    for (const row of rows) {
      if (row.demonstration !== true || !item.definition.statuses.some(status => status === row.status)) throw new Error("INVALID_SYNTHETIC_ANALYTICS");
      const month = analyticsMonth(row.date); if (month) periods.add(month);
    }
    programs.push(summarizeProgram(item, rows, period, demonstration));
  }
  if (period !== "all") periods.add(period);
  return { period, periods: [...periods].sort(), programs };
}
