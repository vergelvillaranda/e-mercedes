import { handleUserReview } from "@/features/users/transport.server";
import { usersFixtureContext } from "../../../../../../users/fixtures";
/** Test-only identity boundary; production ignores this fixture header. */
export async function POST(request:Request) {
  if(process.env.TUPAD_ACTION_FIXTURE!=="isolated-only")throw new Error("ISOLATED_USERS_OPT_IN_REQUIRED");
  return handleUserReview(request,async()=>usersFixtureContext(request.headers.get("x-users-fixture-scope")));
}
