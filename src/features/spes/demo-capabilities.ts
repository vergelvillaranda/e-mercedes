import { canPerformProgramOperation } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";

export type SpesDemoCapabilities = Readonly<{ view: boolean; create: boolean; update: boolean }>;

/** Server-derived affordances for a local demo, never DB authorization. */
export function getSpesDemoCapabilities(context: AuthorizationContext): SpesDemoCapabilities {
  const view = canPerformProgramOperation(context, "SPES", "spes.view");
  return {
    view,
    create: view && canPerformProgramOperation(context, "SPES", "spes.create"),
    update: view && canPerformProgramOperation(context, "SPES", "spes.update"),
  };
}
