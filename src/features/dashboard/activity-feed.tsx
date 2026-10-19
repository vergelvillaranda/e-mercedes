import { DashboardPanel, AvailabilityState } from "./presentation";
import { Files } from "lucide-react";
import { availabilityText, type ActivityItem, type Availability } from "./model";

export function ActivityFeed({ data }: { data: Availability<readonly ActivityItem[]> }) {
  const ready = data.state === "available" && data.value.length > 0;
  return <DashboardPanel title="Recent Activity">
    {!ready ? <AvailabilityState data={data.state === "available" ? { state: "empty", source: data.source } : data} /> : <>
      <p className="mb-2 text-[11px] font-medium text-primary">{availabilityText(data)}</p>
      <div role="region" aria-label="Scrollable recent activity" tabIndex={0} className="max-h-64 overflow-y-auto overscroll-contain rounded-sm pr-2"><ol aria-label="Recent activity, newest first" className="divide-y">{[...data.value].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)).map(item => <li key={item.id} className="flex gap-2 py-3 first:pt-0">
        <span className="kpi-icon flex size-7 shrink-0 items-center justify-center rounded-full" aria-hidden="true"><Files className="size-3.5" /></span><div className="min-w-0"><p className="text-xs font-medium">{item.summary}</p><time className="mt-1 block text-[10px] text-muted-foreground" dateTime={item.occurredAt}>{new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(item.occurredAt))} · Asia/Manila</time></div>
      </li>)}</ol></div>
    </>}
  </DashboardPanel>;
}
