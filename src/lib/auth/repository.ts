import "server-only";
import { alias } from "drizzle-orm/pg-core";
import { cache } from "react";
import { eq, sql } from "drizzle-orm";
import { getDatabase, type Database } from "@/db";
import { permissions, profiles, rolePermissions, roles, userProgramAssignments } from "@/db/schema";
import { resolveContext } from "./policy";

const subject=alias(profiles,"authorization_profile");

// React memoization is request-scoped. No identity or grants survive a request.
export async function readAuthorizationSnapshot(db:Pick<Database,"select">, userId:string, lockProfile=false) {
  // One SQL statement has one MVCC snapshot, without BEGIN/SET/COMMIT round trips.
  const query = db.select({
    profile: { id:subject.id,fullName:subject.fullName,username:subject.username,roleId:subject.roleId,accountStatus:subject.accountStatus },
    role: {id:roles.id,key:roles.key,name:roles.name,isSystem:roles.isSystem},
    grants: sql<string[]>`COALESCE((SELECT jsonb_agg(${permissions.key}) FROM ${rolePermissions} JOIN ${permissions} ON ${permissions.id}=${rolePermissions.permissionId} WHERE ${rolePermissions.roleId}=${roles.id}),'[]'::jsonb)`,
    programs: sql<string[]>`COALESCE((SELECT jsonb_agg(${userProgramAssignments.programKey}) FROM ${userProgramAssignments} WHERE ${userProgramAssignments.userId}=${subject.id}),'[]'::jsonb)`,
  }).from(subject).innerJoin(roles,eq(subject.roleId,roles.id)).where(eq(subject.id,userId)).limit(1);
  const [record]=lockProfile?await query.for("share",{of:subject}):await query;
  return record ? resolveContext(userId,record.profile,record.role,record.grants,record.programs) : resolveContext(userId,null,null,[],[]);
}
export const loadAuthorizationContext = cache(async (userId:string)=>readAuthorizationSnapshot(getDatabase(),userId));
