import { SearchWorkspace } from "@/features/search/search-workspace";
import { getSearchModules } from "@/features/search/service.server";
import { dashboardContext } from "../../../../dashboard/fixtures";
import { Topbar } from "@/components/layout/topbar";
import "../dashboard-preview/fixture.css";
export const dynamic="force-dynamic";
export default function Page(){
  if(process.env.TUPAD_ACTION_FIXTURE!=="isolated-only")throw new Error("ISOLATED_SEARCH_OPT_IN_REQUIRED");
  return <><Topbar pathname="/search" mobileTrigger={null} user={{fullName:"Fictional Search Operator",username:"search.synthetic",roleName:"Synthetic fixture"}} allowedHrefs={["/search"]}/><main className="p-4"><p>Compiled search fixture · mocked identity · no database</p>
    <p>Server egress guard: {Reflect.get(globalThis,Symbol.for("epeso.arta.fixture.egress"))?"enabled":"disabled"}</p>
    <SearchWorkspace modules={getSearchModules(dashboardContext())}/></main></>;
}
