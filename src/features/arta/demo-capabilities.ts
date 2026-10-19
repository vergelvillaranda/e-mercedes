import { canPerformProgramOperation } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";

export type ArtaDemoCapabilities = Readonly<{ view: boolean; create: boolean; update: boolean }>;

/** Server-derived affordances for a local demo, never DB authorization. */
export function getArtaDemoCapabilities(context: AuthorizationContext): ArtaDemoCapabilities {
  const view = canPerformProgramOperation(context, "ARTA", "arta.view");
  return {
    view,
    create: view && canPerformProgramOperation(context, "ARTA", "arta.create"),
    update: view && canPerformProgramOperation(context, "ARTA", "arta.update"),
  };
}
