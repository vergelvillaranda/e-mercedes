import "server-only";
import { and, eq } from "drizzle-orm";
import { getDatabase } from "@/db";
import { auditLogs, profiles } from "@/db/schema";
import { AccessError } from "./policy";

export async function recordSecurityEvent(userId: string, action: "LOGIN" | "LOGOUT") {
  await getDatabase().transaction(async (tx) => {
    const [profile] = await tx.select({ id: profiles.id, status: profiles.accountStatus }).from(profiles)
      .where(eq(profiles.id, userId)).for("update");
    if (!profile || (action === "LOGIN" && profile.status !== "ACTIVE")) throw new AccessError("disabled");
    if (action === "LOGIN") await tx.update(profiles).set({ lastLoginAt: new Date() })
      .where(and(eq(profiles.id, userId), eq(profiles.accountStatus, "ACTIVE")));
    await tx.insert(auditLogs).values({ actorKind: "USER", actorUserId: userId, action,
      entityType: "profiles", entityId: userId, metadata: { source: "application_auth" } });
  });
}
