import { StatusBadge, type StatusVariant } from "@/components/shared/status-badge";
import type { ArtaDemoRecord } from "./demo-records";
const variants: Record<ArtaDemoRecord["status"], StatusVariant> = {
  Compliant: "success", Delayed: "danger", "Under Review": "warning",
};
export function ArtaStatusBadge({ status }: { status: ArtaDemoRecord["status"] }) {
  return <StatusBadge status={status} variant={variants[status]} />;
}
