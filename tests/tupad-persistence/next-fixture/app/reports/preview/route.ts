import {handleReportRequest} from "@/features/reports/transport.server";
import {reportFixtureContext} from "../../../../../reports/fixtures";
/** Test-only synthetic identity selection; not a production Auth bypass. */
export async function POST(request:Request){
  if(process.env.TUPAD_ACTION_FIXTURE!=="isolated-only")throw new Error("ISOLATED_REPORTS_OPT_IN_REQUIRED");
  return handleReportRequest(request,async()=>reportFixtureContext(request.headers.get("x-report-fixture-scope")),"preview");
}
