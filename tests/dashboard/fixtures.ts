import { DEFAULT_ROLE_PERMISSIONS, type ProgramKey, type SystemRoleKey } from "../../src/db/catalog";
import type { AuthorizationContext } from "../../src/lib/auth/types";

/** Synthetic authorization fixture, NOT Supabase identity verification. */
export function dashboardContext(role: SystemRoleKey = "SUPER_ADMIN", programs: readonly ProgramKey[] = []): AuthorizationContext {
  return { user: { id: "00000000-0000-4000-8000-000000000001" },
    profile: { id: "00000000-0000-4000-8000-000000000001", fullName: "Fictional Dashboard Operator", username: "dashboard.synthetic", roleId: "synthetic-role", accountStatus: "ACTIVE" },
    role: { id: "synthetic-role", name: role, key: role }, permissions: DEFAULT_ROLE_PERMISSIONS[role], programs };
}
