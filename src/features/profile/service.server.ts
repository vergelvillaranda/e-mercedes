import "server-only";
import { AccessError } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";
import { PROGRAM_KEYS } from "@/db/catalog";
import { PROFILE_EDIT, type OwnProfileSummary } from "./model";

/** Self-service is not user administration. No browser target ID, elevated-role
 * shortcut, extra permission grant or account mutation is accepted here. */
export function assertOwnActiveProfile(context: AuthorizationContext) {
  if (!context.user?.id) throw new AccessError("unauthenticated");
  if (context.user.id !== context.profile?.id) throw new AccessError("forbidden");
  if (context.profile.accountStatus !== "ACTIVE") throw new AccessError("disabled");
}
export function ownProfileSummary(context: AuthorizationContext): OwnProfileSummary {
  assertOwnActiveProfile(context);
  return { fullName: context.profile.fullName, username: context.profile.username,
    roleName: context.role.name, accountStatus: "ACTIVE", allPrograms: context.role.key === "SUPER_ADMIN",
    programs: PROGRAM_KEYS.filter(key => context.programs.includes(key)) };
}
export function previewProfileEdit(context: AuthorizationContext, input: unknown) {
  assertOwnActiveProfile(context);
  const parsed = PROFILE_EDIT.safeParse(input);
  if (!parsed.success) return null;
  // Stateless validation only. No actual account fields, provider metadata or
  // photos are updated. No database/audit write is appropriate for a preview.
  return { source: "synthetic" as const, fullName: parsed.data.fullName };
}
