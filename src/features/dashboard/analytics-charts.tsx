"use client";

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, ResponsiveContainer, PieChart, Pie, Cell, Tooltip, LabelList } from "recharts";
import { AvailabilityState, DashboardPanel } from "./presentation";
import { availabilityText, type Availability, type CategoryPoint, type TrendPoint } from "./model";

const colors = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
export function MonthlyTrends({ data, description="Approved counting definitions and reporting-period sources are required before real analytics." }: { data: Availability<readonly TrendPoint[]>;description?:string }) {
  const ready = data.state === "available" && data.value.length > 0;
  return <DashboardPanel title="Monthly Applicant Trends" description={description}>
    {!ready ? <AvailabilityState data={data.state === "available" ? { state: "empty", source: data.source } : data} /> : <>
      <p className="mb-3 text-sm font-medium text-primary">{availabilityText(data)}</p>
      <div aria-hidden="true" className="h-56 min-w-0"><ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={[...data.value]} accessibilityLayer={false}><CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="month" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} /><YAxis allowDecimals={false} width={32} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
          <Tooltip cursor={{fill:'var(--muted)'}} contentStyle={{borderRadius:12,fontSize:12}}/><Bar dataKey="applications" name="Applicants" fill="var(--primary)" radius={[5, 5, 0, 0]} isAnimationActive={false}><LabelList dataKey="applications" position="top" fontSize={11}/></Bar>
        </BarChart></ResponsiveContainer></div>
      <details className="mt-3 text-sm"><summary className="cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-ring">View monthly trend data</summary>
        <table className="mt-3 w-full text-left"><caption className="sr-only">{availabilityText(data)} · monthly applicant trend values</caption>
          <thead><tr><th scope="col">Month</th><th scope="col">Applications</th></tr></thead>
          <tbody>{data.value.map(point => <tr key={point.month}><th scope="row" className="py-1 font-normal">{point.month}</th><td>{point.applications}</td></tr>)}</tbody></table></details>
    </>}
  </DashboardPanel>;
}
export function CategoryChart({ data,description="Only authorized program categories are supplied to this component." }: { data: Availability<readonly CategoryPoint[]>;description?:string }) {
  const ready = data.state === "available" && data.value.length > 0;
  const total = data.state === "available" ? data.value.reduce((sum, point) => sum + point.applications, 0) : 0;
  return <DashboardPanel title="Applications by Category" description={description}>
    {!ready ? <AvailabilityState data={data.state === "available" ? { state: "empty", source: data.source } : data} /> : <>
      <p className="mb-3 text-sm font-medium text-primary">{availabilityText(data)}</p>
      {total > 0 ? <div aria-hidden="true" className="h-56 min-w-0"><ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <PieChart accessibilityLayer={false}><Tooltip contentStyle={{borderRadius:12,fontSize:12}}/><Pie data={[...data.value]} dataKey="applications" nameKey="label" innerRadius="62%" outerRadius="85%" paddingAngle={3} isAnimationActive={false}>
          {data.value.map((point, index) => <Cell key={point.program} fill={colors[index % colors.length]} />)}</Pie></PieChart>
      </ResponsiveContainer></div> : <p className="py-5 text-sm">No records in the supplied categories.</p>}
      <details className="mt-3 text-sm" open><summary className="cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-ring">View category data and legend</summary>
        <table className="mt-3 w-full text-left"><caption className="sr-only">{availabilityText(data)} · application categories</caption>
          <thead><tr><th scope="col">Category</th><th scope="col">Applications</th></tr></thead><tbody>{data.value.map((point, index) => <tr key={point.program}>
            <th scope="row" className="py-1 pr-3 font-normal"><span aria-hidden="true" className="mr-2 inline-block size-2 rounded-full" style={{ backgroundColor: colors[index % colors.length] }} />{point.label}</th><td>{point.applications}</td>
          </tr>)}</tbody></table></details>
    </>}
  </DashboardPanel>;
}
