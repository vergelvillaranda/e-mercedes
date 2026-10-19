import { ProfileWorkspace } from "@/features/profile/profile-workspace";
import { ownProfileSummary } from "@/features/profile/service.server";
import { profileFixtureContext } from "../../../../profile/fixtures";
import "../dashboard-preview/fixture.css";
export const dynamic="force-dynamic";
export default function Page() {
  if(process.env.TUPAD_ACTION_FIXTURE!=="isolated-only")throw new Error("ISOLATED_PROFILE_OPT_IN_REQUIRED");
  return <main className="p-4"><p>Compiled profile fixture · mocked identity · no database</p>
    <p>Server egress guard: {Reflect.get(globalThis,Symbol.for("epeso.arta.fixture.egress"))?"enabled":"disabled"}</p>
    <ProfileWorkspace account={ownProfileSummary(profileFixtureContext(null))}/></main>;
}
