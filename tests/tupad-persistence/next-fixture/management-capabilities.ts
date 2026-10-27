import "server-only";
import { cookies } from "next/headers";
import type { AuthorizationContext } from "@/lib/auth/types";
import { canPerformProgramOperation } from "@/lib/auth/policy";
import { canCreateManagedTupad, canReviewManagedTupad } from "@/features/tupad/management/policy";
export async function managedTupadCapabilities(context:AuthorizationContext){
  if(process.env.TUPAD_ACTION_FIXTURE!=="isolated-only")throw new Error("ISOLATED_CAPABILITY_FIXTURE_REQUIRED");
  const scope=(await cookies()).get("tupad-preview-scope")?.value;
  return {view:canPerformProgramOperation(context,"TUPAD","tupad.view"),create:canCreateManagedTupad(context,scope==="manager"),decide:canReviewManagedTupad(context,scope==="reviewer"),reopen:canReviewManagedTupad(context,scope==="reopener")};
}
