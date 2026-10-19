import {dashboardContext} from "../dashboard/fixtures";
import {AccessError} from "../../src/lib/auth/policy";
/** Explicit test identity boundary. Not a real Supabase session. */
export function reportFixtureContext(scope:string|null){
  if(scope==="anonymous")throw new AccessError("unauthenticated");
  const context=scope==="staff-spes"?dashboardContext("STAFF",["SPES"]):scope==="viewer"?dashboardContext("VIEWER",["SPES"]):scope==="unassigned"?dashboardContext("ADMIN"):dashboardContext();
  if(scope==="disabled")return {...context,profile:{...context.profile,accountStatus:"DISABLED" as never}};
  if(scope==="revoked-export")return {...context,permissions:context.permissions.filter(key=>key!=="reports.export")};
  if(scope==="revoked-generate")return {...context,permissions:context.permissions.filter(key=>key!=="reports.generate")};
  return context;
}
