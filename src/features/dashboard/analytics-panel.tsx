"use client";

import { useId } from "react";
import { MotionSurface } from "@/components/motion/surface";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_CATEGORY_LIMIT, formatRecordedAmount, type AnalyticsPanel as Panel } from "./analytics-model";
import { AvailabilityState, DashboardPanel } from "./presentation";

const colors = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
const tick = { fill: "var(--muted-foreground)", fontSize: 11 };
const short = (value: string) => value.length > 21 ? value.slice(0, 20) + "…" : value;

export function AnalyticsPanel({ panel, secondaryNames = ["Target", "Actual"] }: { panel: Panel; secondaryNames?: readonly [string, string] }) {
  const id = useId(), data = panel.data;
  const ready = data.state === "available" && data.value.length > 0;
  const points = ready ? [...data.value] : [], limit = panel.key === "program-comparison" ? 10 : CHART_CATEGORY_LIMIT, chart = points.slice(0, limit);
  const secondary = panel.kind === "grouped" || panel.kind === "stacked";
  const tooltip = <Tooltip allowEscapeViewBox={{ x: false, y: true }} isAnimationActive={false}
    contentStyle={{ background: "var(--card)", color: "var(--foreground)", border: "1px solid var(--input)", borderRadius: 10, fontSize: 12, maxWidth: "min(240px, calc(100vw - 48px))", overflowWrap: "anywhere" }}
    wrapperStyle={{ zIndex: 20, pointerEvents: "none" }} formatter={value => String(value)} />;
  const axes = <><CartesianGrid vertical={false} stroke="var(--border)" /><XAxis dataKey="label" tick={tick} tickFormatter={short} minTickGap={18} tickLine={false} axisLine={false} /><YAxis width={36} allowDecimals={false} tick={tick} tickLine={false} axisLine={false} /></>;
  return <DashboardPanel title={panel.title} className="overflow-visible">
    <p id={id} className="mb-2 text-[11px] text-muted-foreground"><span className="font-medium text-primary">Synthetic only</span> · {panel.unit}</p>
    {!ready ? <AvailabilityState data={data.state === "available" ? { state: "empty", source: data.source } : data} /> : <>
      <div className={panel.kind === "donut" ? "analytics-donut-layout" : undefined}>
      <div className={panel.kind === "donut" ? "donut-visual" : undefined}>
      {panel.kind !== "money" && <MotionSurface kind="chart" key={`${panel.key}-${JSON.stringify(points)}`} role="group" aria-label={`${panel.title} chart`} aria-describedby={id} data-chart-kind={panel.kind} className="dashboard-chart chart-reveal min-w-0 overflow-x-clip">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          {panel.kind === "donut" ? <PieChart accessibilityLayer>{tooltip}<Pie data={chart} dataKey="value" nameKey="label" innerRadius="65%" outerRadius="90%" paddingAngle={3} cornerRadius={4} isAnimationActive={false}>
            {chart.map((point, index) => <Cell key={point.label} fill={colors[index % colors.length]} stroke="var(--card)" />)}
          </Pie></PieChart> : panel.kind === "area" ? <AreaChart data={chart} accessibilityLayer margin={{ left: 0, right: 12, top: 12 }}><defs><linearGradient id={`${id}-area`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--primary)" stopOpacity={0.22} /><stop offset="100%" stopColor="var(--primary)" stopOpacity={0.01} /></linearGradient></defs>{axes}{tooltip}<Area name="Recorded activity" dataKey="value" type="monotone" stroke="var(--primary)" fill={`url(#${id}-area)`} strokeWidth={2} dot={{ r: 3, fill: "var(--primary)", stroke: "var(--card)", strokeWidth: 1.5 }} isAnimationActive={false} /></AreaChart>
            : panel.kind === "line" ? <LineChart data={chart} accessibilityLayer>{axes}{tooltip}<Line name="Records" dataKey="value" type="linear" stroke="var(--chart-2)" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} /></LineChart>
              : panel.kind === "horizontal" ? <BarChart data={chart} layout="vertical" accessibilityLayer margin={{ left: 0, right: 12 }}>{tooltip}<CartesianGrid horizontal={false} stroke="var(--border)" />
                <XAxis type="number" allowDecimals={false} tick={tick} /><YAxis type="category" dataKey="label" width={112} tick={tick} tickFormatter={short} tickLine={false} axisLine={false} />
                <Bar name="Records" dataKey="value" fill="var(--chart-2)" radius={[0, 3, 3, 0]} maxBarSize={24} isAnimationActive={false} />
              </BarChart> : <BarChart data={chart} accessibilityLayer>{axes}{tooltip}{secondary && <Legend wrapperStyle={{ fontSize: 11 }} />}
                <Bar name={secondary ? secondaryNames[0] : "Records"} dataKey="value" fill="var(--chart-2)" fillOpacity={0.8} radius={[3, 3, 0, 0]} stackId={panel.kind === "stacked" ? "records" : undefined} maxBarSize={32} isAnimationActive={false} />
                {secondary && <Bar name={secondaryNames[1]} dataKey="secondary" fill="var(--chart-3)" stackId={panel.kind === "stacked" ? "records" : undefined} maxBarSize={32} isAnimationActive={false} />}
              </BarChart>}
        </ResponsiveContainer>
      </MotionSurface>}
      {panel.kind === "donut" && <div className="donut-total" aria-hidden="true"><strong>{chart.reduce((sum, point) => sum + point.value, 0).toLocaleString("en-US")}</strong><span>Sample records</span></div>}
      </div>
      {panel.kind === "donut" && <ul aria-label={`${panel.title} legend`} className="grid gap-2 text-[11px]">{chart.map((point, index) => <li key={point.label} className="flex min-w-0 items-center gap-1.5"><span aria-hidden="true" className="size-2 shrink-0 rounded-sm" style={{ background: colors[index % colors.length] }} /><span className="min-w-0 flex-1 break-words">{point.label}</span><span className="font-semibold tabular-nums">{point.value}</span></li>)}</ul>}
      </div>
      {points.length > limit && panel.kind !== "money" && <p className="mt-2 text-xs text-muted-foreground">Chart shows the first {limit} categories in source order; all {points.length} are in the data table.</p>}
      <details className="mt-3 text-sm" open={panel.kind === "money" || undefined}>
        <summary className="cursor-pointer rounded-sm font-medium text-primary focus-visible:outline-2 focus-visible:outline-ring">View {panel.title.toLowerCase()} data</summary>
        <div className="mt-3 max-h-72 overflow-auto rounded-md border" tabIndex={0} role="region" aria-label={`${panel.title} data table`}>
          <table className="w-full text-left text-xs"><caption className="sr-only">{panel.title} · synthetic {panel.unit}</caption><thead className="sticky top-0 bg-muted"><tr>
            <th scope="col" className="p-2">Category</th><th scope="col" className="p-2 text-right">{secondary ? secondaryNames[0] : "Records"}</th>
            {secondary && <th scope="col" className="p-2 text-right">{secondaryNames[1]}</th>}{panel.kind === "money" && <th scope="col" className="p-2 text-right">Recorded PHP</th>}
          </tr></thead><tbody>{points.map((point, index) => <tr key={`${point.label}-${index}`} className="border-t">
            <th scope="row" className="max-w-48 break-words p-2 font-normal">{point.label}</th><td className="p-2 text-right tabular-nums">{point.value.toLocaleString("en-US")}</td>
            {secondary && <td className="p-2 text-right tabular-nums">{point.secondary?.toLocaleString("en-US") ?? "Not recorded"}</td>}
            {panel.kind === "money" && <td className="p-2 text-right tabular-nums">{point.amount === undefined ? "Not recorded" : formatRecordedAmount(point.amount)}</td>}
          </tr>)}</tbody></table>
        </div>
      </details>
    </>}
    <details className="chart-metadata"><summary>Source & interpretation</summary><p className="mt-2 leading-relaxed text-muted-foreground">{panel.description}</p><p className="mt-1 leading-relaxed text-muted-foreground">Source: {panel.sourceFields}.{panel.missing > 0 && ` ${panel.missing} records have missing or unusable source values; no values inferred.`}</p></details>
  </DashboardPanel>;
}
