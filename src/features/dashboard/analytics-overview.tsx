"use client";

import { Area, AreaChart, ResponsiveContainer } from "recharts";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, Files, GraduationCap, Send, UsersRound } from "lucide-react";
import { MotionSurface } from "@/components/motion/surface";
import type { ProgramKey } from "@/db/catalog";
import { AnalyticsPanel } from "./analytics-panel";
import { IllustrativeActivity } from "./illustrative-activity";
import { illustrativeActivity, supportedTrend, type AnalyticsPanel as Panel, type AnalyticsSnapshot, type ProgramAnalytics } from "./analytics-model";

export function SyntheticKpis({ programs, period = "all" }: { programs: readonly ProgramAnalytics[]; period?: string }) {
  const known = programs.filter(program => program.total !== null), total = known.reduce((sum, program) => sum + program.total!, 0);
  const dated = known.reduce((sum, program) => sum + program.dated, 0);
  const priority: readonly ProgramKey[] = ["TUPAD", "SPES", "JOB_SEEKERS", "JOB_REFERRALS"];
  const cards = [...programs].sort((a, b) => (priority.indexOf(a.program) < 0 ? 4 : priority.indexOf(a.program)) - (priority.indexOf(b.program) < 0 ? 4 : priority.indexOf(b.program))).slice(0, 4);
  const icons = [Files, GraduationCap, UsersRound, Send];
  return <section aria-label="Synthetic analytics summary">
    <div className="grid gap-3 min-[375px]:grid-cols-2 xl:grid-cols-4">{cards.map((program, index) => {
      const Icon = icons[index], illustration = period === "all" && program.total !== null ? illustrativeActivity([program]) : null;
      return <MotionSurface key={program.program} className="dashboard-kpi glass-surface relative min-w-0 rounded-xl border">
      <span className="kpi-icon flex size-9 shrink-0 items-center justify-center rounded-xl"><Icon className="size-[18px]" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1"><p className="kpi-value text-xl font-semibold tabular-nums tracking-tight">{program.total === null ? "Unavailable" : program.total.toLocaleString("en-US")}</p><h2 className="mt-0.5 truncate text-[11px] font-medium" title={program.label}>{program.label}</h2><p className="text-[10px] text-muted-foreground">Fictional sample</p></div>
      {illustration?.series.length ? <MotionSurface kind="chart" key={JSON.stringify(illustration.points)} aria-hidden="true" title="Illustrative allocation, not recorded dates or growth" className="kpi-trend chart-reveal shrink-0"><ResponsiveContainer width="100%" height="100%" minWidth={0}><AreaChart data={illustration.points} accessibilityLayer={false}><Area dataKey={program.program} type="monotone" stroke="var(--primary)" fill="var(--chart-highlight)" fillOpacity={0.4} strokeWidth={1.5} isAnimationActive={false} /></AreaChart></ResponsiveContainer></MotionSurface> : null}
      </MotionSurface>;
    })}</div>
    <p className="dashboard-sample-summary mt-2 text-[11px] text-muted-foreground"><span className="font-semibold">{known.length ? total : "Unavailable"}</span> fictional records · <span>{programs.length}</span> authorized programs · <span>{dated}</span> dated · <span>{programs.reduce((sum, program) => sum + program.excluded, 0)}</span> missing-date exclusions · not unique people</p>
  </section>;
}

export function CrossProgramAnalytics({ programs, activity, period = "all" }: { programs: readonly ProgramAnalytics[]; activity?: ReactNode; period?: string }) {
  const known = programs.filter(program => program.total !== null);
  const comparison: Panel = { key: "program-comparison", title: "Authorized program comparison", kind: "donut", unit: "records · different program units",
    sourceFields: "Bounded fictional dashboard samples, not full module workspace totals", description: "Participation, application, referral and transaction records are different units. These are not unique people served.", missing: 0,
    data: known.length ? { state: "available", source: "synthetic", value: known.map(program => ({ label: program.label, value: program.total! })) } : { state: "unavailable", reason: "No authorized counts with a compatible reporting period." } };
  const coverage: Panel = { ...comparison, key: "date-coverage", title: "Reporting-date coverage", kind: "stacked", sourceFields: "Usable recorded dates versus records with no usable date", description: "Source completeness, not program performance or compliance.",
    data: known.length ? { state: "available", source: "synthetic", value: known.map(program => ({ label: program.label, value: program.dated, secondary: program.total! - program.dated })) } : comparison.data };
  const trend = supportedTrend(programs), total = known.reduce((sum, program) => sum + program.total!, 0), dated = known.reduce((sum, program) => sum + program.dated, 0);
  const registrations = programs.find(program => program.program === "JOB_SEEKERS")?.panels.find(panel => panel.key === "monthly");
  const statusProgram = programs[0], statuses = statusProgram?.panels.find(panel => panel.key === "status");
  return <section aria-label="Cross-program analytics" className="space-y-4">
    <div className="dashboard-overview-grid">{period === "all" ? <IllustrativeActivity programs={programs} /> : <AnalyticsPanel panel={trend} />}<AnalyticsPanel panel={comparison} /></div>
    <div className="dashboard-secondary-grid">
      {registrations && <AnalyticsPanel panel={{ ...registrations, key: "overview-registrations", title: "Job Seeker Registrations", kind: "bar" }} />}
      {statuses && <AnalyticsPanel panel={{ ...statuses, key: "overview-status", title: `${statusProgram.label} · Recorded status`, kind: "horizontal" }} />}
      {activity}
    </div>
    <details className="rounded-xl border bg-card p-3"><summary className="cursor-pointer rounded-sm text-sm font-medium text-primary">Source coverage & program directory</summary>
    <div className="mt-3 grid items-start gap-4 xl:grid-cols-2"><AnalyticsPanel panel={coverage} secondaryNames={["Usable date", "No usable date"]} />
      <div className="dashboard-panel glass-surface min-w-0 rounded-xl border bg-card p-4"><h2 className="type-section-title">Program directory & source coverage</h2>
        <p className="mt-1 text-xs text-muted-foreground">Safe module destinations only. No beneficiary identifiers or raw records.</p>
        <div className="mt-4"><label htmlFor="analytics-date-coverage" className="text-xs font-medium">Usable-date coverage: {total ? `${dated} of ${total} records` : "No recorded population"}</label>
          {total > 0 && <progress id="analytics-date-coverage" value={dated} max={total} className="analytics-coverage mt-2 h-2 w-full accent-primary" />}</div>
        <nav aria-label="Authorized program navigation" className="mt-3 grid gap-1 sm:grid-cols-2">{programs.map(program => <Link key={program.program} href={program.href} prefetch={false} className="flex min-w-0 items-start justify-between gap-2 rounded-lg p-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"><span className="min-w-0 text-sm font-medium">{program.label}<span className="mt-0.5 block text-xs font-normal text-muted-foreground">{program.total === null ? "Period unavailable" : `${program.total} ${program.unit}`}</span></span><ArrowUpRight className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" /></Link>)}</nav>
      </div>{period === "all" && <AnalyticsPanel panel={trend} />}</div></details>
  </section>;
}

export function ProgramAnalyticsDetail({ snapshot, module, detail, onDetail }: { snapshot: AnalyticsSnapshot; module: string; detail: string; onDetail: (program: ProgramKey) => void }) {
  const program = snapshot.programs.find(item => item.program === (module === "all" ? detail : module)) ?? snapshot.programs[0];
  if (!program) return <div role="status" className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">No authorized program analytics. No hidden counts or records are available.</div>;
  return <section aria-label="Program analytics detail" className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-medium uppercase tracking-wide text-primary">Program insights · fictional records</p><h2 className="mt-1 text-xl font-semibold">{program.label} analytics</h2><p className="mt-1 text-xs text-muted-foreground">{program.total === null ? "Selected period unavailable" : `${program.total} ${program.unit}`} · {program.periodBasis ? `Period basis: ${program.periodBasis}` : "All-period snapshots only; no reliable reporting date"}</p></div>
      {module === "all" && <div className="grid gap-1 text-xs font-medium"><label htmlFor="analytics-detail">Explore a program</label><select id="analytics-detail" value={program.program} onChange={event => onDetail(event.target.value as ProgramKey)} className="h-9 max-w-full rounded-md border bg-background px-3 text-sm">{snapshot.programs.map(item => <option key={item.program} value={item.program}>{item.label}</option>)}</select></div>}
    </div>
    <div className="grid items-start gap-4 lg:grid-cols-2">{program.panels.slice(0, 2).map(panel => <AnalyticsPanel key={`${program.program}-${panel.key}`} panel={panel} />)}</div>
    {program.panels.length > 2 && <details key={program.program} className="rounded-xl border bg-card p-3">
      <summary className="cursor-pointer rounded-sm text-sm font-medium text-primary">Additional {program.label} analytics</summary>
      <div className="mt-3 grid items-start gap-4 lg:grid-cols-2">{program.panels.slice(2).map(panel => <AnalyticsPanel key={`${program.program}-${panel.key}`} panel={panel} />)}</div>
    </details>}
  </section>;
}
