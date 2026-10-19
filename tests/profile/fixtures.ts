import { dashboardContext } from "../dashboard/fixtures";
import { AccessError } from "../../src/lib/auth/policy";
/** Synthetic fixture identities only. Never installed as production guards. */
export function profileFixtureContext(scope: string | null) {
  if (scope === "anonymous") throw new AccessError("unauthenticated");
  if (scope === "unavailable") throw new Error("SYNTHETIC_PRIVATE_PROVIDER_DETAIL");
  const context = dashboardContext(scope === "viewer" ? "VIEWER" : "STAFF", ["SPES"]);
  context.profile.fullName = "Fictional Account Operator"; context.profile.username = "profile.synthetic";
  if (scope === "disabled") context.profile.accountStatus = "DISABLED" as never;
  if (scope === "mismatched") context.user.id = "00000000-0000-4000-8000-000000000099";
  return context;
}
