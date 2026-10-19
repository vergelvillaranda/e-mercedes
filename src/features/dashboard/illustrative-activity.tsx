"use client";

import { useId } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { MotionSurface } from "@/components/motion/surface";
import { DashboardPanel } from "./presentation";
import { illustrativeActivity, type ProgramAnalytics } from "./analytics-model";

const colors = ["var(--chart-1)", "var(--chart-3)", "var(--chart-2)", "var(--chart-4)"];
export function IllustrativeActivity({ programs }: { programs: readonly ProgramAnalytics[] }) {
  const id = useId(), { series, points } = illustrativeActivity(programs);
  return <DashboardPanel title="Illustrative program activity" className="dashboard-main-panel">
    <p id={id} className="chart-source-label">Fictional monthly allocation · not recorded dates</p>
    {!series.length ? <p role="status" className="py-6 text-sm text-muted-foreground">No authorized demonstration samples available.</p> : <>
      <ul aria-label="Illustrative activity legend" className="chart-series-legend">{series.map((item, index) => <li key={item.key}><span aria-hidden="true" style={{ background: colors[index] }} />{item.label}</li>)}</ul>
      <MotionSurface kind="chart" key={JSON.stringify(points)} role="group" aria-label="Illustrative program activity chart" aria-describedby={id} data-chart-kind="multi-area" className="dashboard-main-chart chart-reveal min-w-0">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}><AreaChart data={points} accessibilityLayer margin={{ left: -12, right: 12, top: 10, bottom: 0 }}>
          <defs>{series.map((item, index) => <linearGradient key={item.key} id={`${id}-${item.key}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={colors[index]} stopOpacity={0.25} /><stop offset="100%" stopColor={colors[index]} stopOpacity={0.015} /></linearGradient>)}</defs>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 4" />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} minTickGap={12} />
          <YAxis allowDecimals={false} width={35} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
          <Tooltip isAnimationActive={false} allowEscapeViewBox={{ x: false, y: false }} contentStyle={{ background: "var(--card)", border: "1px solid var(--input)", borderRadius: 12, padding: "10px 14px", fontSize: 12, boxShadow: "0 8px 24px #24343818" }} labelFormatter={label => `${label} · illustrative only`} wrapperStyle={{ pointerEvents: "none", zIndex: 10 }} />
          {series.map((item, index) => <Area key={item.key} dataKey={item.key} name={item.label} type="monotone" stroke={colors[index]} strokeWidth={index === 0 ? 2.25 : 1.75} fill={`url(#${id}-${item.key})`} dot={{ r: 2.5, fill: colors[index], stroke: "var(--card)", strokeWidth: 1 }} activeDot={{ r: 4 }} isAnimationActive={false} />)}
        </AreaChart></ResponsiveContainer>
      </MotionSurface>
      <details className="chart-metadata"><summary>View illustrative activity data & source</summary><p className="mt-2 text-xs text-muted-foreground">Synthetic illustration only. Monthly allocations are invented for visual demonstration, not dates read or inferred from records. Each displayed series sums to its dashboard sample. No growth, payments or outcomes are implied.</p>
        <div className="mt-2 overflow-auto rounded-lg border bg-card" role="region" aria-label="Illustrative activity data table" tabIndex={0}><table className="w-full text-left text-xs"><caption className="sr-only">Illustrative monthly allocation · fictional, not recorded dates</caption><thead><tr><th scope="col" className="p-2">Month</th>{series.map(item => <th key={item.key} scope="col" className="p-2">{item.label}</th>)}</tr></thead><tbody>{points.map(point => <tr key={point.label} className="border-t"><th scope="row" className="p-2 font-normal">{point.label}</th>{series.map(item => <td key={item.key} className="p-2 tabular-nums">{point[item.key]}</td>)}</tr>)}</tbody></table></div>
      </details>
    </>}
  </DashboardPanel>;
}
