import type { ReactNode } from "react";
import { requirePageAccess } from "@/lib/auth/server";
import { managedTupadCapabilities } from "@/features/tupad/management/capabilities-server";
import { LiveTupadSession } from "@/features/tupad/management/live-session";
import { isTupadHistoricalViewEnabled } from "@/config/release";
import Link from "next/link";

export default async function TupadLayout({children}:{children:ReactNode}) {
  const context=await requirePageAccess("/programs/tupad");
  // Identity-keyed provider; all mutations use independently authorized Server Actions.
  return <LiveTupadSession key={context.user.id} capabilities={await managedTupadCapabilities(context)}>
    {isTupadHistoricalViewEnabled()&&<nav aria-label="TUPAD data sources" className="mb-5 flex flex-wrap gap-4 rounded-xl border bg-accent/50 p-3 text-sm"><Link className="text-primary underline underline-offset-4" href="/programs/tupad/applicants">Development applicants · Staging writes</Link><Link className="text-primary underline underline-offset-4" href="/programs/tupad/historical">Historical records · Production read only</Link></nav>}
    {children}</LiveTupadSession>;
}
