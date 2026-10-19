import { StatusBadge, type StatusVariant } from "@/components/shared/status-badge";
import type { JobReferralDemoRecord } from "./demo-records";

const variants: Record<JobReferralDemoRecord["status"], StatusVariant> = {
  Issued: "warning", Interviewed: "info", Hired: "success", "Not Hired": "neutral",
};
export function JobReferralStatusBadge({ status }: { status: JobReferralDemoRecord["status"] }) {
  return <StatusBadge status={status} variant={variants[status]} />;
}
