import {assertOfwAccess} from '@/features/ofw-registry/service.server';
import {assertChildLaborAccess} from "@/features/child-labor/service.server";
import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { PermissionKey, ProgramKey, SystemRoleKey } from "@/db/catalog";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { AccessError, assertPermission, assertProgramAccess, hasAnyPermission } from "./policy";
import { loadAuthorizationContext } from "./repository";
import { protectedRoutes } from "./routes";
import { safeRedirect } from "./redirect";
import { isReleaseRouteEnabled } from "@/config/release";

// React cache is request/render scoped, NOT a cross-user or persistent cache.
export const requireUser = cache(async () => {
  try {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user || data.user.is_anonymous) throw new AccessError("unauthenticated");
    return { id: data.user.id };
  } catch (error) {
    if (error instanceof AccessError) throw error;
    throw new AccessError("unavailable");
  }
});
export const requireActiveProfile = cache(async () => {
  const user = await requireUser();
  try { return await loadAuthorizationContext(user.id); }
  catch (error) {
    if (error instanceof AccessError) throw error;
    throw new AccessError("unavailable");
  }
});
export async function requirePermission(permission: PermissionKey) {
  return assertPermission(await requireActiveProfile(), permission);
}
export async function requireAnyPermission(permissions: readonly PermissionKey[]) {
  const context = await requireActiveProfile();
  if (!hasAnyPermission(context, permissions)) throw new AccessError("forbidden");
  return context;
}
export async function requireRole(role: SystemRoleKey) {
  const context = await requireActiveProfile();
  if (context.role.key !== role) throw new AccessError("forbidden");
  return context;
}
export async function requireProgramAccess(program: ProgramKey, permission: PermissionKey) {
  return assertProgramAccess(await requireActiveProfile(), program, permission);
}
export async function requirePageAccess(href?: string) {
  let context;
  try {
    context = await requireActiveProfile();
    if (href) {
      if (!isReleaseRouteEnabled(href)) throw new AccessError("forbidden");
      const rule = protectedRoutes[href];
      if (!rule) throw new AccessError("forbidden");
      if(href==="/programs/child-labor")await assertChildLaborAccess(context);
      else if(href==='/programs/ofw')await assertOfwAccess(context);
      else if (rule.program) assertProgramAccess(context, rule.program, rule.permission);
      else assertPermission(context, rule.permission);
    }
  } catch (error) {
    const reason = error instanceof AccessError ? error.reason : "unavailable";
    if (reason === "forbidden") redirect("/access-denied");
    const query = new URLSearchParams({ next: safeRedirect(href) });
    if (reason !== "unauthenticated") query.set("reason", "access");
    redirect(`/login?${query}`);
  }
  return context;
}
