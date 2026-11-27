import { WorkspaceLoading } from "@/components/layout/workspace-loading";

// Public route structure can stream while nested layouts and pages validate access.
// Records and capabilities are still returned only after their server guards.
export default function Loading() {
  return <WorkspaceLoading />;
}
