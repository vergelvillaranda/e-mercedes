import { canPerformProgramOperation } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";

export type JobReferralDemoCapabilities = Readonly<{ view: boolean; create: boolean; update: boolean }>;

/** Server-derived affordances for a local demo, never DB authorization. */
export function getJobReferralDemoCapabilities(context: AuthorizationContext): JobReferralDemoCapabilities {
  const view = canPerformProgramOperation(context, "JOB_REFERRALS", "job_referrals.view");
  return {
    view,
    create: view && canPerformProgramOperation(context, "JOB_REFERRALS", "job_referrals.create"),
    update: view && canPerformProgramOperation(context, "JOB_REFERRALS", "job_referrals.update"),
  };
}
