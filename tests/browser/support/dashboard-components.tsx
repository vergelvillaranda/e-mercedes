import { MonthlyTrends, CategoryChart } from "../../../src/features/dashboard/analytics-charts";
import { StatisticsGrid } from "../../../src/features/dashboard/presentation";
import type { Availability } from "../../../src/features/dashboard/model";
import { AnalyticsPanel } from "../../../src/features/dashboard/analytics-panel";

/** Component-state fixture only; never a production data provider. */
export function DashboardComponentsFixture() {
  const state = new URLSearchParams(location.search).get("state");
  const data: Availability<readonly never[]> = state === "loading" ? { state: "loading", reason: "Waiting for the synthetic fixture." } : state === "error" ? { state: "error", reason: "Synthetic data could not be displayed." } : { state: "empty", source: "synthetic" };
  if (new URLSearchParams(location.search).get("advanced") === "1") return <main className="page-container"><AnalyticsPanel panel={{ key: "state-fixture", title: "Advanced chart state", kind: "area", unit: "synthetic records", sourceFields: "Test-only minimized aggregate", description: "No provider or database.", missing: 0, data }} /></main>;
  return <main className="page-container space-y-5"><h1>Dashboard component-state fixture · synthetic only</h1>
    <StatisticsGrid title="Availability contracts" statistics={[
      { key: "zero", label: "Known synthetic zero", unit: "count", data: { state: "available", source: "synthetic", value: 0 } },
      { key: "unknown", label: "Unknown value", unit: "count", data: { state: "unavailable", reason: "Pending configuration" } },
      { key: "empty-percent", label: "Empty percentage denominator", unit: "percent", data: { state: "empty", source: "synthetic" } },
    ]} />
    <MonthlyTrends data={data} /><CategoryChart data={data} />
  </main>;
}
