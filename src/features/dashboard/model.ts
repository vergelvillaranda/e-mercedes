import type { ProgramKey } from "@/db/catalog";
import type { AnalyticsSnapshot } from "./analytics-model";

export type Availability<T> =
  | { state: "available"; source: "verified" | "synthetic"; value: T }
  | { state: "empty"; source: "verified" | "synthetic" }
  | { state: "unavailable" | "loading" | "error"; reason: string };
export type Statistic = { key: string; label: string; unit: "count" | "percent"; data: Availability<number> };
export type TrendPoint = { month: string; applications: number };
export type CategoryPoint = { program: ProgramKey; label: string; applications: number };
export type ActivityItem = { id: string; summary: string; occurredAt: string };
export const EVENT_TYPES = ["Job Fair", "Deadline", "Meeting", "Training", "Other"] as const;
export type CalendarEvent = { id: string; title: string; date: string; type: typeof EVENT_TYPES[number] };
export type DashboardSnapshot = {
  mode: "overview" | "demonstration";
  period: string;
  core: readonly Statistic[];
  special: readonly Statistic[];
  trends: Availability<readonly TrendPoint[]>;
  categories: Availability<readonly CategoryPoint[]>;
  activity: Availability<readonly ActivityItem[]>;
  calendar: Availability<readonly CalendarEvent[]>;
  lmi: { allowed: boolean; state: "unavailable" };
  analytics: AnalyticsSnapshot;
};

/** Unknown is never zero. Source labels travel with available AND empty data. */
export function availabilityText<T>(data: Availability<T>): string {
  if (data.state === "available" || data.state === "empty") return data.source === "synthetic" ? "Synthetic demonstration only" : "Verified source";
  return data.state === "loading" ? "Loading data…" : data.state === "error" ? "Data could not be displayed" : "Data unavailable";
}
export function statisticValue(statistic: Statistic) {
  const data = statistic.data;
  if (data.state === "empty") return statistic.unit === "percent" ? "No records" : "0";
  if (data.state !== "available") return availabilityText(data);
  const value = data.value;
  // Fail closed even if a future adapter supplies malformed aggregates.
  if (!Number.isFinite(value) || value < 0 || (statistic.unit === "percent" ? value > 100 : !Number.isSafeInteger(value))) return "Data unavailable";
  return statistic.unit === "percent" ? `${value}%` : value.toLocaleString("en-US");
}
