import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/connection";
import { auditLogs, permissions, profiles, rolePermissions, roles, userProgramAssignments } from "@/db/schema";
import type { AuthenticatedUser } from "@/lib/auth/types";
import { assertProgramAccess, resolveContext } from "@/lib/auth/policy";
import type { PermissionKey } from "@/db/catalog";
import { createJobSeekerRepository, type JobSeekerTransaction } from "./repository";
import { applicationValues, createApplicationSchema, updateApplicationSchema, listSchema } from "./validation";
import { JobSeekerPersistenceError, sanitizeJobSeekerFailure, type JobSeekerPersistenceResult } from "./errors";

/** Dependency-injected isolated foundation. No connection factory or fallback.
 * The caller must supply verified server identity, NEVER client permission flags.
 */
export function createJobSeekerPersistenceService(dependencies: { db: Database; getVerifiedUser: () => Promise<AuthenticatedUser> }) {
  async function authorized<T>(operation: PermissionKey, run: (tx: JobSeekerTransaction, actor: string) => Promise<T>): Promise<JobSeekerPersistenceResult<T>> {
    try {
      const user = await dependencies.getVerifiedUser();
      if (!z.uuid().safeParse(user?.id).success) throw new JobSeekerPersistenceError("denied");
      const data = await dependencies.db.transaction(async tx => {
        // Recheck ACTIVE/profile/actual grants and assignments in the write
        // transaction; SHARE lock prevents profile-disable/reassignment races.
        const [profile] = await tx.select().from(profiles).where(eq(profiles.id, user.id)).for("share");
        const [role] = profile ? await tx.select().from(roles).where(eq(roles.id, profile.roleId)) : [];
        const grants = role ? await tx.select({ key: permissions.key }).from(rolePermissions)
          .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id)).where(eq(rolePermissions.roleId, role.id)) : [];
        const programs = await tx.select({ key: userProgramAssignments.programKey }).from(userProgramAssignments).where(eq(userProgramAssignments.userId, user.id));
        const context = resolveContext(user.id, profile ?? null, role ?? null, grants.map(grant => grant.key), programs.map(program => program.key));
        assertProgramAccess(context, "JOB_SEEKERS", "job_seekers.view");
        assertProgramAccess(context, "JOB_SEEKERS", operation);
        return run(tx, user.id);
      }, { isolationLevel: "repeatable read" });
      return { ok: true, data };
    } catch (error) { return { ok: false, error: sanitizeJobSeekerFailure(error) }; }
  }
  function parse<T>(schema: z.ZodType<T>, input: unknown): T {
    const result = schema.safeParse(input);
    if (!result.success) throw new JobSeekerPersistenceError("validation");
    return result.data;
  }
  async function audit(tx: JobSeekerTransaction, actor: string, action: "CREATE" | "UPDATE", id: string, version: number) {
    await tx.insert(auditLogs).values({ actorKind: "USER", actorUserId: actor, action, entityType: "job_seekers", entityId: id,
      metadata: { source: "job_seekers_persistence", version } });
  }
  return {
    createApplication(input: unknown) { return authorized("job_seekers.create", async (tx, actor) => {
      const data = parse(createApplicationSchema, input);
      const record = await createJobSeekerRepository(tx).insert({ ...applicationValues(data.values), submissionId: data.submissionId, createdBy: actor, updatedBy: actor });
      await audit(tx, actor, "CREATE", record.id, record.version);
      return record;
    }); },
    updateApplication(input: unknown) { return authorized("job_seekers.update", async (tx, actor) => {
      const data = parse(updateApplicationSchema, input), repository = createJobSeekerRepository(tx);
      if (!await repository.get(data.id)) throw new JobSeekerPersistenceError("not_found");
      const record = await repository.update(data.id, data.expectedVersion, { ...applicationValues(data.values), updatedBy: actor });
      if (!record) throw new JobSeekerPersistenceError("conflict");
      await audit(tx, actor, "UPDATE", record.id, record.version);
      return record;
    }); },
    get(input: unknown) { return authorized("job_seekers.view", async tx => {
      const record = await createJobSeekerRepository(tx).get(parse(z.uuid(), input));
      if (!record) throw new JobSeekerPersistenceError("not_found");
      return record;
    }); },
    list(input: unknown) { return authorized("job_seekers.view", async tx => createJobSeekerRepository(tx).list(parse(listSchema, input))); },
  };
}
