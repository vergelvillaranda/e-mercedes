import { StatusBadge, type StatusVariant } from "@/components/shared/status-badge";
import type { SpesDemoRecord } from "./demo-records";

const variants: Record<SpesDemoRecord["applicationStatus"], StatusVariant> = {
  Applied: "warning", Endorsed: "info", Deployed: "success", Completed: "neutral",
};
export function SpesStatusBadge({ status }: { status: SpesDemoRecord["applicationStatus"] }) {
  return <StatusBadge status={status} variant={variants[status]} />;
}
