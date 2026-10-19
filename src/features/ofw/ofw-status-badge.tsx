import { StatusBadge, type StatusVariant } from "@/components/shared/status-badge";
import type { OfwDemoRecord } from "./demo-records";

const variants: Record<OfwDemoRecord["status"], StatusVariant> = {
  "Pre-departure": "warning", Documentation: "info", Deployed: "success", Returned: "neutral",
};
export function OfwStatusBadge({ status }: { status: OfwDemoRecord["status"] }) {
  return <StatusBadge status={status} variant={variants[status]} />;
}
