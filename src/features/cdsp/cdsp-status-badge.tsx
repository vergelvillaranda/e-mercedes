import { StatusBadge, type StatusVariant } from "@/components/shared/status-badge";
import type { CdspDemoRecord } from "./demo-records";

const variants: Record<CdspDemoRecord["status"], StatusVariant> = {
  Proposed: "warning", Approved: "info", Ongoing: "info", Completed: "success",
};
export function CdspStatusBadge({ status }: { status: CdspDemoRecord["status"] }) {
  return <StatusBadge status={status} variant={variants[status]} />;
}
