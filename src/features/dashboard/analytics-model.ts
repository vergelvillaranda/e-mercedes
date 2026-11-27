import type { ProgramKey } from "@/db/catalog";
import { calendarDate, isReportingMonth } from "./dates";
import type { Availability } from "./model";

export type ChartKind = "area" | "line" | "bar" | "horizontal" | "donut" | "grouped" | "stacked" | "money";
export type AnalyticsPoint = { label: string; value: number; secondary?: number; amount?: string };
export type AnalyticsPanel = {
  key: string; title: string; kind: ChartKind; unit: string; sourceFields: string;
  description: string; missing: number; data: Availability<readonly AnalyticsPoint[]>;
};
export type ProgramAnalytics = {
  program: ProgramKey; label: string; href: string; unit: string; periodBasis: string | null;
  total: number | null; dated: number; excluded: number; panels: readonly AnalyticsPanel[];
};
export type AnalyticsSnapshot = {
  period: string; periods: readonly string[]; programs: readonly ProgramAnalytics[];
};

/** Independent bounded dashboard samples of the fictional module fixtures.
 * Not module table totals, unique people, live data, or official statistics. */
export const DASHBOARD_SAMPLE_COUNTS: Readonly<Record<ProgramKey, number>> = {
  JOB_FAIRS: 0, // Unused fixture key; Job Fairs has no Dashboard provider in this release.
  TUPAD: 24, SPES: 12, LIVELIHOOD: 8, OFW: 6, TESDA: 10,
  JOB_SEEKERS: 18, JOB_REFERRALS: 9, CDSP: 4, GIP: 5, ARTA: 7,
};

/** A deliberately illustrative allocation, NOT inferred source dates. The
 * recorded monthly panels remain separate and retain their unavailable states.
 * Only already-authorized aggregate DTOs may enter this presentation helper. */
export function illustrativeActivity(programs: readonly ProgramAnalytics[]) {
  const known = programs.filter(program => program.total !== null && program.total > 0);
  const priority: readonly ProgramKey[] = ["TUPAD", "SPES", "LIVELIHOOD", "TESDA"];
  const series = [...known].sort((a, b) => {
    const rank = (key: ProgramKey) => priority.includes(key) ? priority.indexOf(key) : priority.length;
    return rank(a.program) - rank(b.program);
  }).slice(0, 4);
  const weights = [[8, 5, 16, 10, 20, 14, 23, 12, 25, 15], [2, 9, 4, 16, 6, 13, 20, 8, 15, 24], [2, 8, 4, 12, 18, 6, 22, 10, 24, 13], [8, 4, 12, 6, 17, 22, 9, 25, 14, 28]];
  const points = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct"].map(label => ({ label } as { label: string; [key: string]: string | number }));
  series.forEach((program, index) => {
    const pattern = weights[index], sum = pattern.reduce((total, value) => total + value, 0);
    const allocation = pattern.map(value => Math.floor(program.total! * value / sum));
    const remainders = pattern.map((value, month) => ({ month, fraction: program.total! * value / sum - allocation[month] })).sort((a, b) => b.fraction - a.fraction || a.month - b.month);
    for (let remaining = program.total! - allocation.reduce((total, value) => total + value, 0), i = 0; remaining > 0; remaining--, i++) allocation[remainders[i].month]++;
    points.forEach((point, month) => { point[program.program] = allocation[month]; });
  });
  return { series: series.map(program => ({ key: program.program, label: program.label })), points };
}

/** Strict date-only/month grouping. Free-text batches/schedules are never parsed. */
export function analyticsMonth(value: string | null): string | null {
  if (!value) return null;
  if (isReportingMonth(value)) return value;
  try { calendarDate(value); return value.slice(0, 7); } catch { return null; }
}

/** Exact minor-unit arithmetic; never parseFloat, round, or infer payments. */
export function decimalMinor(value: string): bigint {
  if (!/^(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,2})?$/.test(value)) throw new Error("INVALID_RECORDED_AMOUNT");
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
}
export function minorDecimal(value: bigint): string {
  if (value < BigInt(0)) throw new Error("INVALID_RECORDED_AMOUNT");
  return `${value / BigInt(100)}.${String(value % BigInt(100)).padStart(2, "0")}`;
}
export function formatRecordedAmount(value: string) {
  // Group the decimal string without ever converting the amount to Number.
  if (!/^(?:0|[1-9][0-9]{0,29})\.[0-9]{2}$/.test(value)) throw new Error("INVALID_RECORDED_AMOUNT");
  const [whole, cents] = value.split(".");
  return `PHP ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
}

export function countGroups(values: readonly (string | null)[]): AnalyticsPoint[] {
  const counts = new Map<string, number>();
  for (const value of values) {
    const label = value?.trim() || "Not recorded";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([label, value]) => ({ label, value }));
}

/** Chart only the first eight categories; the alternative table retains ALL.
 * No hidden top-N exclusion, reclassification, or invented 'other' statuses. */
export const CHART_CATEGORY_LIMIT = 8;

export function supportedTrend(programs: readonly ProgramAnalytics[]): AnalyticsPanel {
  const monthly = programs.map(program => program.panels.find(panel => panel.key === "monthly")!);
  const usable = monthly.filter(panel => panel.data.state !== "unavailable");
  const totals = new Map<string, number>();
  for (const panel of usable) if (panel.data.state === "available") for (const point of panel.data.value) totals.set(point.label, (totals.get(point.label) ?? 0) + point.value);
  const points = [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([label, value]) => ({ label, value }));
  return { key: "overview-monthly", title: "Recorded monthly activity", kind: "area", unit: "dated records, not unique people",
    sourceFields: programs.filter(program => program.periodBasis).map(program => `${program.label}: ${program.periodBasis}`).join("; ") || "No reliable date fields",
    description: "Counts by recorded month only. Different record types are not people served, outcomes or a time-series conversion rate.", missing: monthly.reduce((sum, panel) => sum + panel.missing, 0),
    data: !usable.length ? { state: "unavailable", reason: "No reliable date field is available in the selected authorized modules." } : points.length ? { state: "available", source: "synthetic", value: points } : { state: "empty", source: "synthetic" } };
}
