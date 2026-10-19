import { handleProfilePreview } from "@/features/profile/transport.server";
import { profileFixtureContext } from "../../../../../profile/fixtures";
/** Test-only provider boundary, not a production authentication bypass. */
export async function POST(request:Request) {
  if(process.env.TUPAD_ACTION_FIXTURE!=="isolated-only")throw new Error("ISOLATED_PROFILE_OPT_IN_REQUIRED");
  return handleProfilePreview(request,async()=>profileFixtureContext(request.headers.get("x-profile-fixture-scope")));
}
