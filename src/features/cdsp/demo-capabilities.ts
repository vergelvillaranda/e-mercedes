import { canPerformProgramOperation } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";

export type CdspDemoCapabilities = Readonly<{ view: boolean; create: boolean; update: boolean }>;

/** Server-derived affordances for a local demo, never DB authorization. */
export function getCdspDemoCapabilities(context: AuthorizationContext): CdspDemoCapabilities {
  const view = canPerformProgramOperation(context, "CDSP", "cdsp.view");
  return {
    view,
    create: view && canPerformProgramOperation(context, "CDSP", "cdsp.create"),
    update: view && canPerformProgramOperation(context, "CDSP", "cdsp.update"),
  };
}
