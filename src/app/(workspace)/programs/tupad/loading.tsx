import { WorkspaceLoading } from "@/components/layout/workspace-loading";

export default function Loading() {
  // No records or profile information while the page's server guard is pending.
  return <WorkspaceLoading program="TUPAD" />;
}
