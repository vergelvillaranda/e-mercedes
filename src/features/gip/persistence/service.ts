import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/connection";
import { auditLogs, permissions, profiles, rolePermissions, roles, userProgramAssignments } from "@/db/schema";
import type { AuthenticatedUser } from "@/lib/auth/types";
import { assertProgramAccess, resolveContext } from "@/lib/auth/policy";
import type { PermissionKey } from "@/db/catalog";
import { createGipRepository, type GipTransaction } from "./repository";
import { applicationValues, createApplicationSchema, updateApplicationSchema, listSchema } from "./validation";
import { GipPersistenceError, sanitizeGipFailure, type GipPersistenceResult } from "./errors";

/** Dependency-injected isolated foundation. No connection factory or fallback.
 * The caller must supply verified server identity, NEVER client permission flags.
 */
export function createGipPersistenceService(dependencies: { db: Database; getVerifiedUser: () => Promise<AuthenticatedUser> }) {
  async function authorized<T>(operation: PermissionKey, run: (tx: GipTransaction, actor: string) => Promise<T>): Promise<GipPersistenceResult<T>> {
    try {
      const user = await dependencies.getVerifiedUser();
      if (!z.uuid().safeParse(user?.id).success) throw new GipPersistenceError("denied");
      const data = await dependencies.db.transaction(async tx => {
        // Recheck ACTIVE/profile/actual grants and assignments in the write
        // transaction; SHARE serializes profile edits, not changes to separate grant tables.
        const [profile] = await tx.select().from(profiles).where(eq(profiles.id, user.id)).for("share");
        const [role] = profile ? await tx.select().from(roles).where(eq(roles.id, profile.roleId)) : [];
        const grants = role ? await tx.select({ key: permissions.key }).from(rolePermissions)
          .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id)).where(eq(rolePermissions.roleId, role.id)) : [];
        const programs = await tx.select({ key: userProgramAssignments.programKey }).from(userProgramAssignments).where(eq(userProgramAssignments.userId, user.id));
        const context = resolveContext(user.id, profile ?? null, role ?? null, grants.map(grant => grant.key), programs.map(program => program.key));
        assertProgramAccess(context, "GIP", "gip.view");
        assertProgramAccess(context, "GIP", operation);
        return run(tx, user.id);
      }, { isolationLevel: "repeatable read" });
      return { ok: true, data };
    } catch (error) { return { ok: false, error: sanitizeGipFailure(error) }; }
  }
  function parse<T>(schema: z.ZodType<T>, input: unknown): T {
    const result = schema.safeParse(input);
    if (!result.success) throw new GipPersistenceError("validation");
    return result.data;
  }
  async function audit(tx: GipTransaction, actor: string, action: "CREATE" | "UPDATE", id: string, version: number) {
    await tx.insert(auditLogs).values({ actorKind: "USER", actorUserId: actor, action, entityType: "gip_internships", entityId: id,
      metadata: { source: "gip_persistence", version } });
  }
  return {
    createApplication(input: unknown) { return authorized("gip.create", async (tx, actor) => {
      const data = parse(createApplicationSchema, input);
      const record = await createGipRepository(tx).insert({ ...applicationValues(data.values), submissionId: data.submissionId, createdBy: actor, updatedBy: actor });
      await audit(tx, actor, "CREATE", record.id, record.version);
      return record;
    }); },
    updateApplication(input: unknown) { return authorized("gip.update", async (tx, actor) => {
      const data = parse(updateApplicationSchema, input), repository = createGipRepository(tx);
      if (!await repository.get(data.id)) throw new GipPersistenceError("not_found");
      const record = await repository.update(data.id, data.expectedVersion, { ...applicationValues(data.values), updatedBy: actor });
      if (!record) throw new GipPersistenceError("conflict");
      await audit(tx, actor, "UPDATE", record.id, record.version);
      return record;
    }); },
    get(input: unknown) { return authorized("gip.view", async tx => {
      const record = await createGipRepository(tx).get(parse(z.uuid(), input));
      if (!record) throw new GipPersistenceError("not_found");
      return record;
    }); },
    list(input: unknown) { return authorized("gip.view", async tx => createGipRepository(tx).list(parse(listSchema, input))); },
  };
}
