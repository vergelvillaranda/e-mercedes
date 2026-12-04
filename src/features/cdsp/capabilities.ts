import { canPerformProgramOperation } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";

export type CdspCapabilities = Readonly<{
  view: boolean;
  create: boolean;
  update: boolean;
  archive: boolean;
  restore: boolean;
  export: boolean;
}>;

export function getCdspCapabilities(context: AuthorizationContext): CdspCapabilities {
  const view = canPerformProgramOperation(context, "CDSP", "cdsp.view");
  return {
    view,
    create: view && canPerformProgramOperation(context, "CDSP", "cdsp.create"),
    update: view && canPerformProgramOperation(context, "CDSP", "cdsp.update"),
    archive: view && canPerformProgramOperation(context, "CDSP", "cdsp.archive"),
    restore: view && canPerformProgramOperation(context, "CDSP", "cdsp.restore"),
    export: view && canPerformProgramOperation(context, "CDSP", "cdsp.export"),
  };
}
