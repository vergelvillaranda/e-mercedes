import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";

// Future authentication belongs at the server boundary. This layout is NOT
// an access control mechanism; all current pages are public placeholders.
export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
