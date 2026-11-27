import "server-only";
import { PROGRAM_KEYS, type ProgramKey } from "@/db/catalog";
import { AccessError, assertPermission, canPerformProgramOperation, hasPermission } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";
import { currentReportingMonth, isReportingMonth } from "./dates";
import type { Availability, CalendarEvent, DashboardSnapshot, Statistic } from "./model";
import { getAnalyticsSnapshot } from "./analytics.server";

const labels: Record<ProgramKey, string> = { JOB_FAIRS:"Job Fairs", TUPAD: "TUPAD", SPES: "Scholarship/SPES", LIVELIHOOD: "Livelihood", OFW: "OFW Assistance", TESDA: "TESDA", JOB_SEEKERS: "Job Seekers", JOB_REFERRALS: "Job Referrals", CDSP: "Community Development Support", GIP: "GIP", ARTA: "ARTA" };
const unavailable = <T>(reason: string): Availability<T> => ({ state: "unavailable", reason });

/** No database query, raw records or audit log read. NEVER use seed grants as
 * authorization. Filter server-side BEFORE producing aggregate/demo DTOs.
 */
export function getDashboardSnapshot(context: AuthorizationContext, mode: unknown = "overview", period = currentReportingMonth(), analyticsPeriod: unknown = "all"): DashboardSnapshot {
  assertPermission(context, "dashboard.view");
  if (!isReportingMonth(period)) throw new Error("INVALID_REPORTING_MONTH");
  const demo = mode === "demonstration";
  const analytics = getAnalyticsSnapshot(context, demo, analyticsPeriod);
  const allowed = PROGRAM_KEYS.filter(program => program!=="JOB_FAIRS" && canPerformProgramOperation(context, program, `${program.toLowerCase()}.view` as Parameters<typeof canPerformProgramOperation>[2]));
  const core: Statistic[] = [], special: Statistic[] = [];
  function metric(target: Statistic[], key: string, label: string, program?: ProgramKey, reason = "Approved definitions and authorized database sources are not connected.", unit: "count" | "percent" = "count") {
    if (!program || allowed.includes(program)) target.push({ key, label, unit, data: unavailable(reason) });
  }
  metric(core, "job-seekers", "Total Job Seekers", "JOB_SEEKERS");
  metric(core, "vacancies", "Active Vacancies", undefined, "Pending business definition and approved vacancy source. Referrals are not vacancies.");
  metric(core, "referrals", "Pending Referrals", "JOB_REFERRALS");
  metric(core, "tupad", "TUPAD Applicants (current month)", "TUPAD");
  metric(core, "arta", "ARTA Compliance Percentage", "ARTA", "Pending approved compliance formula, denominator, reporting period and source.", "percent");
  metric(core, "livelihood", "Livelihood Pending", "LIVELIHOOD");
  metric(special, "local-authentication", "Local Registration Authentication", undefined, "Pending business definition and approved data source.");
  metric(special, "recruitment-authentication", "Special Recruitment Authentication", undefined, "Pending business definition and approved data source.");
  metric(special, "cdsp", "Community Development Support", "CDSP");
  metric(special, "spes", "Scholarship/SPES", "SPES");
  // Compatibility projections now count the SAME authorized synthetic records
  // as the detailed panels, rather than unrelated illustrative growth values.
  const categories = analytics.programs.filter(program => program.total !== null).map(program => ({ program: program.program, label: labels[program.program], applications: program.total! }));
  const monthly = new Map<string, number>();
  for (const program of analytics.programs) {
    const panel = program.panels.find(panel => panel.key === "monthly");
    if (panel?.data.state === "available") for (const point of panel.data.value) monthly.set(point.label, (monthly.get(point.label) ?? 0) + point.value);
  }
  const trends = [...monthly].sort(([a], [b]) => a.localeCompare(b)).map(([month, applications]) => ({ month, applications }));
  const activities = [...allowed].reverse().map((program, index) => ({ id: `demo-activity-${program}`, summary: `Demonstration ${labels[program]} record reviewed`, occurredAt: `${period}-${String(20 - index).padStart(2, "0")}T02:00:00Z` }));
  const events: CalendarEvent[] = [
    { id: "demo-event-job-fair", title: "Fictional employment fair", date: `${period}-03`, type: "Job Fair" },
    { id: "demo-event-deadline", title: "Fictional submission reminder", date: `${period}-07`, type: "Deadline" },
    { id: "demo-event-meeting", title: "Fictional planning meeting", date: `${period}-10`, type: "Meeting" },
    { id: "demo-event-training", title: "Fictional training session", date: `${period}-15`, type: "Training" },
    { id: "demo-event-other", title: "Fictional office activity", date: `${period}-22`, type: "Other" },
  ];
  return { mode: demo ? "demonstration" : "overview", period, core, special, analytics,
    trends: demo && trends.length ? { state: "available", source: "synthetic", value: trends } : demo && analytics.programs.some(program => program.periodBasis) ? { state: "empty", source: "synthetic" } : unavailable("No authorized records with a reliable reporting-date source for this selection."),
    categories: demo && categories.length ? { state: "available", source: "synthetic", value: categories } : unavailable("No authorized, period-compatible category source is connected."),
    activity: !hasPermission(context, "audit.view") ? unavailable("Activity access is restricted.") : demo && allowed.length ? { state: "available", source: "synthetic", value: activities } : unavailable("No approved, minimized activity source is connected."),
    calendar: !hasPermission(context, "calendar.view") ? unavailable("Calendar access is restricted.") : demo ? { state: "available", source: "synthetic", value: events } : unavailable("No approved calendar source is connected."),
    lmi: { allowed: hasPermission(context, "reports.view"), state: "unavailable" },
  };
}

/** Conservative existing read gates, not approval of an LMI disclosure policy.
 * No approved document/provider is configured, so even authorized GETs return
 * unavailable. No URL, filename or storage key is accepted from the request.
 */
export async function getLmiDocumentResponse(getContext: () => Promise<AuthorizationContext>) {
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie", "X-Content-Type-Options": "nosniff" };
  try {
    const context = await getContext();
    assertPermission(context, "dashboard.view"); assertPermission(context, "reports.view");
    return Response.json({ error: "LMI document unavailable." }, { status: 404, headers });
  } catch (error) {
    const status = error instanceof AccessError ? error.reason === "unauthenticated" ? 401 : error.reason === "unavailable" ? 503 : 403 : 503;
    return Response.json({ error: status === 503 ? "Document service unavailable." : "Document access unavailable." }, { status, headers });
  }
}
