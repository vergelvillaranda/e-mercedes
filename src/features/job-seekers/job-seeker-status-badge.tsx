import { StatusBadge, type StatusVariant } from "@/components/shared/status-badge";
import type { JobSeekerDemoRecord } from "./demo-records";

const variants: Record<JobSeekerDemoRecord["status"], StatusVariant> = {
  Registered: "warning", "Referred": "info", Placed: "success", Inactive: "neutral",
};
export function JobSeekerStatusBadge({ status }: { status: JobSeekerDemoRecord["status"] }) {
  return <StatusBadge status={status} variant={variants[status]} />;
}
