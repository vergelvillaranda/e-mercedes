import "server-only";
import { cache } from "react";
import { eq, sql } from "drizzle-orm";
import { getDatabase } from "@/db";
import { permissions, profiles, rolePermissions, roles, userProgramAssignments } from "@/db/schema";
import { resolveContext } from "./policy";

// React memoization is request-scoped. No identity or grants survive a request.
export const loadAuthorizationContext = cache(async (userId: string) => {
  const db = getDatabase();
  // One SQL statement has one MVCC snapshot, without BEGIN/SET/COMMIT round trips.
  const [record] = await db.select({
    profile: { id:profiles.id,fullName:profiles.fullName,username:profiles.username,roleId:profiles.roleId,accountStatus:profiles.accountStatus },
    role: {id:roles.id,key:roles.key,name:roles.name,isSystem:roles.isSystem},
    grants: sql<string[]>`COALESCE((SELECT jsonb_agg(${permissions.key}) FROM ${rolePermissions} JOIN ${permissions} ON ${permissions.id}=${rolePermissions.permissionId} WHERE ${rolePermissions.roleId}=${roles.id}),'[]'::jsonb)`,
    programs: sql<string[]>`COALESCE((SELECT jsonb_agg(${userProgramAssignments.programKey}) FROM ${userProgramAssignments} WHERE ${userProgramAssignments.userId}=${profiles.id}),'[]'::jsonb)`,
  }).from(profiles).innerJoin(roles,eq(profiles.roleId,roles.id)).where(eq(profiles.id,userId)).limit(1);
  return record ? resolveContext(userId,record.profile,record.role,record.grants,record.programs) : resolveContext(userId,null,null,[],[]);
});
