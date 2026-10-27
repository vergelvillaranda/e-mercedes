"use client";

import { useLinkStatus } from "next/link";

/** Next owns pending/cancellation state. No timers, optimistic access decisions,
 * route cache overrides or layout shifts are needed for click feedback. */
export function NavigationPending() {
  const { pending } = useLinkStatus();
  return <span className="navigation-pending" data-navigation-pending={pending}>
    <span aria-hidden="true" className="navigation-pending-dot" />
    <span role="status" className="sr-only">{pending ? "Opening page…" : ""}</span>
  </span>;
}
