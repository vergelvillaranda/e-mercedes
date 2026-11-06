import { StatusBadge, type StatusVariant } from "@/components/shared/status-badge";
import type { SpesDemoRecord } from "./demo-records";

const variants: Record<SpesDemoRecord["applicationStatus"], StatusVariant> = {
  Applied: "warning", Endorsed: "info", Deployed: "success", Completed: "neutral",
};
export function SpesStatusBadge({ status }: { status: SpesDemoRecord["applicationStatus"]|null }) {
  return <StatusBadge status={status??"Not recorded"} variant={status?variants[status]:"neutral"} />;
}
