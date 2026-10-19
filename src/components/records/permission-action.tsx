"use client";

import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";

/** Presentation only. The caller supplies a server-derived capability; every
 * future mutation must independently reauthenticate and authorize on the server.
 */
export function PermissionAction({ allowed, ...props }: ComponentProps<typeof Button> & { allowed: boolean }) {
  return allowed ? <Button type="button" {...props} /> : null;
}
