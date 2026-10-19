import {ReportsWorkspace} from "@/features/reports/reports-workspace";
import {getReportScope} from "@/features/reports/service.server";
import {reportFixtureContext} from "../../../../reports/fixtures";
import "../dashboard-preview/fixture.css";
export const dynamic="force-dynamic";
export default function Page(){
  if(process.env.TUPAD_ACTION_FIXTURE!=="isolated-only")throw new Error("ISOLATED_REPORTS_OPT_IN_REQUIRED");
  return <main className="p-4"><p>Compiled reports fixture · mocked identity · no database</p>
    <p>Server egress guard: {Reflect.get(globalThis,Symbol.for("epeso.arta.fixture.egress"))?"enabled":"disabled"}</p>
    <ReportsWorkspace scope={getReportScope(reportFixtureContext(null))} currentMonth="2026-10"/></main>;
}
