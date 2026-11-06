import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/connection";
import { auditLogs, permissions, profiles, rolePermissions, roles, userProgramAssignments } from "@/db/schema";
import type { AuthenticatedUser } from "@/lib/auth/types";
import { assertProgramAccess, resolveContext } from "@/lib/auth/policy";
import type { PermissionKey } from "@/db/catalog";
import { createSpesRepository, type SpesTransaction } from "./repository";
import { applicationValues, createApplicationSchema, updateApplicationSchema, listSchema } from "./validation";
import { SpesPersistenceError, sanitizeSpesFailure, type SpesPersistenceResult } from "./errors";

/** Dependency-injected isolated foundation. No connection factory or fallback.
 * The caller must supply verified server identity, NEVER client permission flags.
 */
export function createSpesPersistenceService(dependencies: { db: Database; getVerifiedUser: () => Promise<AuthenticatedUser> }) {
  async function authorized<T>(operation: PermissionKey, run: (tx: SpesTransaction, actor: string) => Promise<T>): Promise<SpesPersistenceResult<T>> {
    try {
      const user = await dependencies.getVerifiedUser();
      if (!z.uuid().safeParse(user?.id).success) throw new SpesPersistenceError("denied");
      const data = await dependencies.db.transaction(async tx => {
        // Recheck ACTIVE/profile/actual grants and assignments in the write
        // transaction; SHARE lock prevents profile-disable/reassignment races.
        const [profile] = await tx.select().from(profiles).where(eq(profiles.id, user.id)).for("share");
        const [role] = profile ? await tx.select().from(roles).where(eq(roles.id, profile.roleId)) : [];
        const grants = role ? await tx.select({ key: permissions.key }).from(rolePermissions)
          .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id)).where(eq(rolePermissions.roleId, role.id)) : [];
        const programs = await tx.select({ key: userProgramAssignments.programKey }).from(userProgramAssignments).where(eq(userProgramAssignments.userId, user.id));
        const context = resolveContext(user.id, profile ?? null, role ?? null, grants.map(grant => grant.key), programs.map(program => program.key));
        assertProgramAccess(context, "SPES", "spes.view");
        assertProgramAccess(context, "SPES", operation);
        return run(tx, user.id);
      }, { isolationLevel: "repeatable read" });
      return { ok: true, data };
    } catch (error) { return { ok: false, error: sanitizeSpesFailure(error) }; }
  }
  function parse<T>(schema: z.ZodType<T>, input: unknown): T {
    const result = schema.safeParse(input);
    if (!result.success) throw new SpesPersistenceError("validation");
    return result.data;
  }
  async function audit(tx: SpesTransaction, actor: string, action: "CREATE" | "UPDATE", id: string, version: number) {
    await tx.insert(auditLogs).values({ actorKind: "USER", actorUserId: actor, action, entityType: "spes_applications", entityId: id,
      metadata: { source: "spes_persistence", version } });
  }
  return {
    createApplication(input: unknown) { return authorized("spes.create", async (tx, actor) => {
      const data = parse(createApplicationSchema, input);
      const record = await createSpesRepository(tx).insert({ ...applicationValues(data.values), submissionId: data.submissionId, createdBy: actor, updatedBy: actor });
      await audit(tx, actor, "CREATE", record.id, record.version);
      return record;
    }); },
    updateApplication(input: unknown) { return authorized("spes.update", async (tx, actor) => {
      const data = parse(updateApplicationSchema, input), repository = createSpesRepository(tx);
      const existing=await repository.get(data.id);
      if (!existing) throw new SpesPersistenceError("not_found");
      if(existing.sourceSha256&&(existing.directory!==data.values.directory||String(existing.programYear??"")!==data.values.programYear))throw new SpesPersistenceError("validation");
      const record = await repository.update(data.id, data.expectedVersion, { ...applicationValues(data.values), updatedBy: actor });
      if (!record) throw new SpesPersistenceError("conflict");
      await audit(tx, actor, "UPDATE", record.id, record.version);
      return record;
    }); },
    get(input: unknown) { return authorized("spes.view", async tx => {
      const record = await createSpesRepository(tx).get(parse(z.uuid(), input));
      if (!record) throw new SpesPersistenceError("not_found");
      return record;
    }); },
    list(input: unknown) { return authorized("spes.view", async tx => createSpesRepository(tx).list(parse(listSchema, input))); },
  };
}
