"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

/** Shared-shell links warm only after pointer, keyboard or touch intent.
 * Next still owns navigation, cache invalidation, cancellation and link status.
 * No manual fetch, access decision, full-page navigation or prefetch polling. */
export function NavigationLink({ onMouseEnter, onFocus, onTouchStart, ...props }: Omit<ComponentProps<typeof Link>, "prefetch">) {
  const [intent, setIntent] = useState(false);
  return <Link {...props} prefetch={intent ? null : false}
    onMouseEnter={event => { onMouseEnter?.(event); if (!event.defaultPrevented) setIntent(true); }}
    onFocus={event => { onFocus?.(event); if (!event.defaultPrevented) setIntent(true); }}
    onTouchStart={event => { onTouchStart?.(event); if (!event.defaultPrevented) setIntent(true); }}
  />;
}
