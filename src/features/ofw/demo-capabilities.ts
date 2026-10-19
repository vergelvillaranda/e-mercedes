import { canPerformProgramOperation } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";

export type OfwDemoCapabilities = Readonly<{ view: boolean; create: boolean; update: boolean }>;

/** Server-derived affordances for a local demo, never DB authorization. */
export function getOfwDemoCapabilities(context: AuthorizationContext): OfwDemoCapabilities {
  const view = canPerformProgramOperation(context, "OFW", "ofw.view");
  return {
    view,
    create: view && canPerformProgramOperation(context, "OFW", "ofw.create"),
    update: view && canPerformProgramOperation(context, "OFW", "ofw.update"),
  };
}
