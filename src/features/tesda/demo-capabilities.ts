import { canPerformProgramOperation } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";

export type TesdaDemoCapabilities = Readonly<{ view: boolean; create: boolean; update: boolean }>;

/** Server-derived affordances for a local demo, never DB authorization. */
export function getTesdaDemoCapabilities(context: AuthorizationContext): TesdaDemoCapabilities {
  const view = canPerformProgramOperation(context, "TESDA", "tesda.view");
  return {
    view,
    create: view && canPerformProgramOperation(context, "TESDA", "tesda.create"),
    update: view && canPerformProgramOperation(context, "TESDA", "tesda.update"),
  };
}
