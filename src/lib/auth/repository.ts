import "server-only";
import { eq } from "drizzle-orm";
import { getDatabase } from "@/db";
import { permissions, profiles, rolePermissions, roles, userProgramAssignments } from "@/db/schema";
import { resolveContext } from "./policy";

export async function loadAuthorizationContext(userId: string) {
  const db = getDatabase();
  // One consistent snapshot prevents mixing a changed role with old grants.
  return db.transaction(async (tx) => {
    const [record] = await tx.select({ profile: profiles, role: roles }).from(profiles)
      .innerJoin(roles, eq(profiles.roleId, roles.id)).where(eq(profiles.id, userId)).limit(1);
    if (!record) return resolveContext(userId, null, null, [], []);
    const grants = await tx.select({ key: permissions.key }).from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(eq(rolePermissions.roleId, record.role.id));
    const assignments = await tx.select({ key: userProgramAssignments.programKey }).from(userProgramAssignments)
      .where(eq(userProgramAssignments.userId, userId));
    return resolveContext(userId, record.profile, record.role, grants.map((grant) => grant.key), assignments.map((assignment) => assignment.key));
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}
