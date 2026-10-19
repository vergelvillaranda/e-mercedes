import { handleSearchRequest } from "@/features/search/transport.server";
import { dashboardContext } from "../../../../../dashboard/fixtures";
import { AccessError } from "@/lib/auth/policy";
/** TEST ONLY: explicit synthetic identity selection, NEVER imported by the app. */
export async function POST(request:Request){
  if(process.env.TUPAD_ACTION_FIXTURE!=="isolated-only")throw new Error("ISOLATED_SEARCH_OPT_IN_REQUIRED");
  return handleSearchRequest(request,async()=>{
    const scope=request.headers.get("x-search-fixture-scope");
    if(scope==="anonymous")throw new AccessError("unauthenticated");
    const context=scope==="spes"?dashboardContext("VIEWER",["SPES"]):scope==="unassigned"?dashboardContext("STAFF"):dashboardContext();
    if(scope==="disabled")return {...context,profile:{...context.profile,accountStatus:"DISABLED" as never}};
    if(scope==="revoked")return {...context,permissions:[]};
    return context;
  });
}
