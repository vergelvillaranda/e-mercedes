import { StatusBadge, type StatusVariant } from "@/components/shared/status-badge";
import type { GipDemoRecord } from "./demo-records";

const variants: Record<GipDemoRecord["status"], StatusVariant> = {
  Onboarding: "warning", Active: "info", Completed: "success",
};
export function GipStatusBadge({ status }: { status: GipDemoRecord["status"] }) {
  return <StatusBadge status={status} variant={variants[status]} />;
}
