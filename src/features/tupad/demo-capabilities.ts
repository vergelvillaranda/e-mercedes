import { canPerformProgramOperation } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";

export type TupadDemoCapabilities = Readonly<{ view: boolean; create: boolean; update: boolean }>;
export function getTupadImportCapabilities(context: AuthorizationContext) {
  const view = canPerformProgramOperation(context, "TUPAD", "tupad.view");
  return { view, import: view && canPerformProgramOperation(context, "TUPAD", "tupad.import") };
}

/** Derived on the server from actual grants AND program scope, not role names.
 * These booleans authorize only local demo affordances, never future DB writes.
 */
export function getTupadDemoCapabilities(context: AuthorizationContext): TupadDemoCapabilities {
  const view = canPerformProgramOperation(context, "TUPAD", "tupad.view");
  return { view, create: view && canPerformProgramOperation(context, "TUPAD", "tupad.create"),
    update: view && canPerformProgramOperation(context, "TUPAD", "tupad.update") };
}
