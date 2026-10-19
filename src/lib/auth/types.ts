import type { PermissionKey, ProgramKey, SystemRoleKey } from "@/db/catalog";
import type { Profile, Role } from "@/db/types";

export type AuthenticatedUser = { id: Profile["id"] };
export type ActiveProfile = Pick<Profile, "id" | "fullName" | "username" | "roleId"> & { accountStatus: "ACTIVE" };
export type AuthorizationContext = {
  user: AuthenticatedUser;
  profile: ActiveProfile;
  role: Pick<Role, "id" | "name"> & { key: SystemRoleKey };
  permissions: readonly PermissionKey[];
  programs: readonly ProgramKey[];
};
export type ShellUser = Pick<Profile, "fullName" | "username"> & { roleName: string };
