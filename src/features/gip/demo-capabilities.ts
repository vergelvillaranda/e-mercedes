import { canPerformProgramOperation } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";

export type GipDemoCapabilities = Readonly<{ view: boolean; create: boolean; update: boolean }>;

/** Server-derived affordances for a local demo, never DB authorization. */
export function getGipDemoCapabilities(context: AuthorizationContext): GipDemoCapabilities {
  const view = canPerformProgramOperation(context, "GIP", "gip.view");
  return {
    view,
    create: view && canPerformProgramOperation(context, "GIP", "gip.create"),
    update: view && canPerformProgramOperation(context, "GIP", "gip.update"),
  };
}
