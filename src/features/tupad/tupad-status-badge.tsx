import { StatusBadge, type StatusVariant } from "@/components/shared/status-badge";
import type { TupadDemoRecord } from "./demo-records";

const variants: Record<TupadDemoRecord["status"], StatusVariant> = {
  Pending: "warning", Approved: "info", Released: "success", Completed: "neutral",
};

export function TupadStatusBadge({ status }: { status: TupadDemoRecord["status"] }) {
  return <StatusBadge status={status} variant={variants[status]} />;
}
