"use client";
import { PageHeader } from "@/components/layout/page-header";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatisticsGrid } from "./presentation";
import { ActivityFeed } from "./activity-feed";
import { ActivitiesCalendar } from "./activities-calendar";
import { LmiViewer } from "./lmi-viewer";
import { monthLabel } from "./dates";
import type { DashboardSnapshot } from "./model";

// The office overview does not need the charting library. Load it only when
// the analytics preview is rendered, with stable space while it arrives.
function AnalyticsLoading() {
  return <div role="status" aria-busy="true" className="min-h-48 rounded-xl border bg-card p-4 text-sm text-muted-foreground">Loading analytics…</div>;
}
const SyntheticKpis = dynamic(() => import("./analytics-overview").then(module => module.SyntheticKpis), { loading: AnalyticsLoading });
const CrossProgramAnalytics = dynamic(() => import("./analytics-overview").then(module => module.CrossProgramAnalytics), { loading: AnalyticsLoading });
const ProgramAnalyticsDetail = dynamic(() => import("./analytics-overview").then(module => module.ProgramAnalyticsDetail), { loading: AnalyticsLoading });

export function DashboardWorkspace({ snapshot, tupadOnly=false }: { snapshot: DashboardSnapshot; tupadOnly?:boolean }) {
  const hasSpes=snapshot.core.some(item=>item.key.startsWith("spes"));
  const [module, setModule] = useState("all"), [detail, setDetail] = useState(snapshot.analytics.programs[0]?.program ?? "TUPAD");
  const programs = snapshot.analytics.programs.filter(program => module === "all" || program.program === module);
  if(tupadOnly)return <div className="space-y-5">
    <PageHeader title="Dashboard" description={hasSpes?"Verified TUPAD and SPES records across source years.":"Verified TUPAD records across all program years."}/>
    <StatisticsGrid title={hasSpes?"Program records":"TUPAD records"} statistics={snapshot.core}/>
    {!snapshot.core.length&&<p role="status">TUPAD statistics are unavailable for your program access.</p>}
    <p className="type-helper">{hasSpes?"Counts are source records, not unique people or proof of deployment, completion or payment. Other unfinished features remain unavailable.":"Other programs, analytics, calendar, LMI and user administration are unavailable in this TUPAD-only release. No demonstration data is displayed."}</p>
  </div>;
  return <div className="dashboard-workspace">
    <div className="dashboard-hero">
      <header className="min-w-0 py-1"><h1 className="type-page-title">Dashboard</h1><p className="mt-1 text-sm text-muted-foreground">Welcome back! Your programs and office activities, at a glance.</p></header>
    <section aria-label="Reporting period" className="dashboard-reporting glass-surface rounded-xl border p-3 text-foreground">
      <details><summary className="flex cursor-pointer items-center gap-2 rounded-sm"><CalendarDays className="size-4 text-primary" aria-hidden="true" /><span className="text-sm font-semibold">{monthLabel(snapshot.period)}</span><span className="ml-auto text-[10px] text-muted-foreground">Reporting period ▾</span></summary><p className="mt-2 text-xs text-muted-foreground">Asia/Manila · Working-day policy pending</p>
      <div className="mt-3">
        <dl className="grid grid-cols-1 gap-2 min-[375px]:grid-cols-3">{["Working days", "Days elapsed", "Days remaining"].map(label => <div key={label} className="min-w-0"><dt className="text-[10px] text-muted-foreground">{label}</dt><dd className="mt-1 text-[10px] font-medium">Pending configuration</dd></div>)}</dl>
      </div><p className="mt-2 text-xs text-muted-foreground">Office schedules, holidays, closures and counting conventions require approval.</p></details>
    </section>
    </div>
    <div className="dashboard-context-row">
    <aside aria-label="Dashboard data source notice" className="dashboard-source-notice flex min-w-0 flex-1 flex-wrap items-start justify-between gap-2 rounded-lg border border-white/70 px-3 py-2 text-xs">
      <details className="min-w-0 flex-1 text-muted-foreground"><summary className="cursor-pointer rounded-sm text-xs font-semibold text-primary">{snapshot.mode === "demonstration" ? "Synthetic preview · Fictional samples only" : "Office overview · TUPAD database counts"}</summary><p className="mt-2 font-medium">About data availability</p><p className="mt-1">{snapshot.mode === "demonstration" ? "Synthetic demonstration mode · Not government-office results. Bounded dashboard samples are separate from full module workspaces. Illustrative timelines are not recorded dates. Activities and calendar entries are fictional. Only authorized scopes are included." : "TUPAD totals use database records across all program years. Other unavailable statistics are not zero."} Program metrics remain unavailable until their definitions and sources are approved.</p></details>
      <Link className="rounded text-[11px] font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring" href={snapshot.mode === "demonstration" ? "/dashboard" : "/dashboard?mode=demonstration"}>{snapshot.mode === "demonstration" ? "Return to office overview" : "Preview synthetic analytics"}</Link>
    </aside>
    {snapshot.mode === "demonstration" &&
      <section aria-label="Analytics controls" className="analytics-controls glass-surface rounded-xl border p-3"><details>
        <summary className="cursor-pointer rounded-sm text-xs font-medium text-primary">Filters & reporting period</summary><div className="mt-3 flex flex-wrap items-end gap-3">
        <form method="get" className="flex flex-wrap items-end gap-2"><input type="hidden" name="mode" value="demonstration" />
          <div className="grid gap-1 text-xs font-medium"><label htmlFor="analytics-period">Analytics reporting period</label><select id="analytics-period" name="period" defaultValue={snapshot.analytics.period} className="h-9 max-w-full rounded-md border bg-background px-3 text-sm">
            <option value="all">All recorded periods</option>{snapshot.analytics.periods.map(period => <option key={period} value={period}>{monthLabel(period)}</option>)}
          </select></div><Button type="submit" size="sm">Apply period</Button>
        </form>
        <div className="grid gap-1 text-xs font-medium"><label htmlFor="analytics-module">Module filter</label><select id="analytics-module" value={module} onChange={event => setModule(event.target.value)} className="h-9 max-w-full rounded-md border bg-background px-3 text-sm"><option value="all">All authorized modules</option>{snapshot.analytics.programs.map(program => <option key={program.program} value={program.program}>{program.label}</option>)}</select></div>
        <details className="max-w-full self-center text-[11px] text-muted-foreground"><summary className="cursor-pointer rounded-sm text-primary">Reporting basis</summary><p className="mt-2 max-w-lg">Only approved date fields are used. Modules without them remain unavailable for a selected month. Synthetic edits in other workspaces do not change these fixed fixtures.</p></details>
      </div></details></section>}
    </div>
    {snapshot.mode === "demonstration" && <>
      <SyntheticKpis programs={programs} period={snapshot.analytics.period} />
      <CrossProgramAnalytics programs={programs} period={snapshot.analytics.period} activity={<ActivityFeed data={snapshot.activity} />} />
    </>}
    <details className="rounded-xl border border-white/60 bg-white/15 p-3" open={snapshot.mode !== "demonstration"}>
      <summary className="cursor-pointer rounded-sm text-sm font-semibold text-primary focus-visible:outline-2 focus-visible:outline-ring">Office KPI definitions & unavailable sources</summary>
      <div className="mt-4 space-y-4"><StatisticsGrid title="Core program statistics" statistics={snapshot.core} />
        <StatisticsGrid title="Special program statistics" statistics={snapshot.special} /></div>
    </details>
    <details className="dashboard-secondary-disclosure glass-surface rounded-xl border p-3" open={snapshot.mode !== "demonstration"}>
      <summary className="cursor-pointer rounded-sm text-sm font-semibold text-primary">Calendar, LMI & program explorer</summary>
      <div className="dashboard-office-grid mt-3 grid items-start gap-4 xl:grid-cols-2"><ActivitiesCalendar period={snapshot.period} data={snapshot.calendar} /><div className="min-w-0 space-y-4">{snapshot.mode !== "demonstration" && <ActivityFeed data={snapshot.activity} />}<LmiViewer allowed={snapshot.lmi.allowed} />
      {snapshot.mode === "demonstration" && <ProgramAnalyticsDetail snapshot={snapshot.analytics} module={module} detail={detail} onDetail={setDetail} />}</div></div>
    </details>
  </div>;
}
