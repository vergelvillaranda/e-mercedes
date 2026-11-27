import { PERMISSION_KEYS, PROGRAM_KEYS, SYSTEM_ROLES, type PermissionKey, type ProgramKey } from "@/db/catalog";
import type { Profile, Role } from "@/db/types";
import type { AuthorizationContext } from "./types";
import { isReleasePermissionEnabled, isTupadOnlyRelease, isSpesStagingEnabled, isJobFairsEnabled } from "@/config/release";

export class AccessError extends Error {
  constructor(public readonly reason: "unauthenticated" | "missing_profile" | "disabled" | "forbidden" | "unavailable") {
    super("Application access denied.");
  }
}

export function resolveContext(userId: string, profile: Pick<Profile,"id"|"fullName"|"username"|"roleId"|"accountStatus"> | null, role: Pick<Role,"id"|"key"|"name"|"isSystem"> | null,
  permissions: readonly string[], programs: readonly string[]): AuthorizationContext {
  if (!profile || !role || profile.id !== userId || profile.roleId !== role.id ||
      !SYSTEM_ROLES.some((known) => known.key === role.key) || !role.isSystem) throw new AccessError("missing_profile");
  if (profile.accountStatus !== "ACTIVE") throw new AccessError("disabled");
  return {
    user: { id: userId },
    profile: { id: profile.id, fullName: profile.fullName, username: profile.username, roleId: profile.roleId, accountStatus: "ACTIVE" },
    role: { id: role.id, name: role.name, key: role.key as AuthorizationContext["role"]["key"] },
    // Grants are loaded from the database, never reconstructed from seed defaults.
    permissions: [...new Set(permissions)].filter((key): key is PermissionKey => PERMISSION_KEYS.includes(key as PermissionKey) && isReleasePermissionEnabled(key as PermissionKey)),
    programs: [...new Set(programs)].filter((key): key is ProgramKey => PROGRAM_KEYS.includes(key as ProgramKey) && (!isTupadOnlyRelease() || key === "TUPAD" || (key === "JOB_FAIRS" && isJobFairsEnabled()) || (key === "SPES" && isSpesStagingEnabled()))),
  };
}
export function hasPermission(context: AuthorizationContext, permission: PermissionKey) {
  return context.profile.accountStatus === "ACTIVE" && context.permissions.includes(permission);
}
export function hasAnyPermission(context: AuthorizationContext, permissions: readonly PermissionKey[]) {
  return permissions.some((permission) => hasPermission(context, permission));
}
export function hasProgramAccess(context: AuthorizationContext, program: ProgramKey) {
  return context.profile.accountStatus === "ACTIVE" && PROGRAM_KEYS.includes(program) &&
    (context.role.key === "SUPER_ADMIN" || context.programs.includes(program));
}
export function canPerformProgramOperation(context: AuthorizationContext, program: ProgramKey, permission: PermissionKey) {
  return permission.split(".")[0] === program.toLowerCase() && hasPermission(context, permission) && hasProgramAccess(context, program);
}
export function assertPermission(context: AuthorizationContext, permission: PermissionKey) {
  if (!hasPermission(context, permission)) throw new AccessError("forbidden");
  return context;
}
export function assertProgramAccess(context: AuthorizationContext, program: ProgramKey, permission: PermissionKey) {
  if (!canPerformProgramOperation(context, program, permission)) throw new AccessError("forbidden");
  return context;
}
