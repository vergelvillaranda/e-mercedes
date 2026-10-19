import type { ReactNode } from "react";
import { MotionSurface } from "@/components/motion/surface";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { availabilityText, statisticValue, type Availability, type Statistic } from "./model";

export function DashboardPanel({ title, description, children, className = "" }: { title: string; description?: string; children: ReactNode; className?: string }) {
  return <MotionSurface><Card className={`dashboard-panel glass-surface min-w-0 ${className}`}><CardHeader><h2 className="type-section-title">{title}</h2>
    {description && <p className="type-helper">{description}</p>}</CardHeader><CardContent>{children}</CardContent></Card></MotionSurface>;
}
export function AvailabilityState<T>({ data }: { data: Availability<T> }) {
  return <div role={data.state === "error" ? "alert" : "status"} className="rounded-lg border border-dashed bg-card p-3 text-sm text-muted-foreground">
    <p className="font-medium text-foreground">{data.state === "empty" ? "No records" : availabilityText(data)}</p>
    {(data.state === "available" || data.state === "empty") ? <p className="mt-1">{availabilityText(data)}</p> : <p className="mt-1">{data.reason}</p>}
    {data.state === "loading" && <Skeleton className="mt-3 h-24 w-full" />}
  </div>;
}
export function StatisticsGrid({ title, statistics }: { title: string; statistics: readonly Statistic[] }) {
  return <section aria-label={title}><h2 className="type-section-title mb-3">{title}</h2>
    <div className="office-stat-grid grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{statistics.map(statistic => <Card key={statistic.key} size="sm" className="glass-surface border-t-2 border-t-primary/40 shadow-xs">
      <CardHeader><h3 className="text-sm font-medium text-muted-foreground">{statistic.label}</h3></CardHeader>
      <CardContent><p className={statistic.data.state === "available" || statistic.data.state === "empty" ? "text-2xl font-semibold tabular-nums" : "text-base font-medium text-muted-foreground"}>{statisticValue(statistic)}</p>
        <details className="type-helper mt-2"><summary className="cursor-pointer rounded-sm text-primary">Source & definition</summary><p className="mt-1">{statistic.data.state === "empty" ? `No records · ${availabilityText(statistic.data)}` : statistic.data.state === "available" ? availabilityText(statistic.data) : statistic.data.reason}</p></details>
      </CardContent></Card>)}</div>
  </section>;
}
