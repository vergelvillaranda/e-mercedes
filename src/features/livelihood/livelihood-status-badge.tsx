import { StatusBadge, type StatusVariant } from "@/components/shared/status-badge";
import type { LivelihoodDemoRecord } from "./demo-records";

const variants: Record<LivelihoodDemoRecord["status"], StatusVariant> = {
  Pending: "warning", "Needs Review": "info", Approved: "success", Released: "neutral",
};
export function LivelihoodStatusBadge({ status }: { status: LivelihoodDemoRecord["status"] }) {
  return <StatusBadge status={status} variant={variants[status]} />;
}
