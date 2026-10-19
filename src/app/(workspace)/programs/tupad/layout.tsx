import type { ReactNode } from "react";
import { requirePageAccess } from "@/lib/auth/server";
import { managedTupadCapabilities } from "@/features/tupad/management/capabilities-server";
import { TupadManagementSession } from "@/features/tupad/management/session";

export default async function TupadLayout({children}:{children:ReactNode}) {
  const context=await requirePageAccess("/programs/tupad");
  // Per-identity, per-TUPAD-layout memory only. No cross-user/global cache.
  return <TupadManagementSession key={context.user.id} capabilities={await managedTupadCapabilities(context)}>{children}</TupadManagementSession>;
}
