import { canPerformProgramOperation } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";

export type LivelihoodDemoCapabilities = Readonly<{ view: boolean; create: boolean; update: boolean }>;

/** Server-derived affordances for a local demo, never DB authorization. */
export function getLivelihoodDemoCapabilities(context: AuthorizationContext): LivelihoodDemoCapabilities {
  const view = canPerformProgramOperation(context, "LIVELIHOOD", "livelihood.view");
  return {
    view,
    create: view && canPerformProgramOperation(context, "LIVELIHOOD", "livelihood.create"),
    update: view && canPerformProgramOperation(context, "LIVELIHOOD", "livelihood.update"),
  };
}
