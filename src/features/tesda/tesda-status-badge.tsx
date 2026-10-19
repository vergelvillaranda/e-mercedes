import { StatusBadge, type StatusVariant } from "@/components/shared/status-badge";
import type { TesdaDemoRecord } from "./demo-records";

const variants: Record<TesdaDemoRecord["status"], StatusVariant> = {
  "Enrolled": "warning", Ongoing: "info", Completed: "success", Certified: "neutral",
};
export function TesdaStatusBadge({ status }: { status: TesdaDemoRecord["status"] }) {
  return <StatusBadge status={status} variant={variants[status]} />;
}
