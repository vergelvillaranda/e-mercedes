import { canPerformProgramOperation } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";

export type JobSeekerDemoCapabilities = Readonly<{ view: boolean; create: boolean; update: boolean }>;

/** Server-derived affordances for a local demo, never DB authorization. */
export function getJobSeekerDemoCapabilities(context: AuthorizationContext): JobSeekerDemoCapabilities {
  const view = canPerformProgramOperation(context, "JOB_SEEKERS", "job_seekers.view");
  return {
    view,
    create: view && canPerformProgramOperation(context, "JOB_SEEKERS", "job_seekers.create"),
    update: view && canPerformProgramOperation(context, "JOB_SEEKERS", "job_seekers.update"),
  };
}
