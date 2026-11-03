import type { ReactNode } from "react";
import { requirePageAccess } from "@/lib/auth/server";
import { managedTupadCapabilities } from "@/features/tupad/management/capabilities-server";
import { LiveTupadSession } from "@/features/tupad/management/live-session";

export default async function TupadLayout({children}:{children:ReactNode}) {
  const context=await requirePageAccess("/programs/tupad");
  // Identity-keyed provider; all mutations use independently authorized Server Actions.
  return <LiveTupadSession key={context.user.id} capabilities={await managedTupadCapabilities(context)}>{children}</LiveTupadSession>;
}
