import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/connection";
import { auditLogs, permissions, profiles, rolePermissions, roles, userProgramAssignments } from "@/db/schema";
import type { AuthenticatedUser, AuthorizationContext } from "@/lib/auth/types";
import { jobSeekers } from "@/features/job-seekers/persistence/schema";
import { assertProgramAccess, resolveContext } from "@/lib/auth/policy";
import type { PermissionKey } from "@/db/catalog";
import { createJobReferralRepository, type JobReferralTransaction } from "./repository";
import { applicationValues, createApplicationSchema, updateApplicationSchema, listSchema } from "./validation";
import { JobReferralPersistenceError, sanitizeJobReferralFailure, type JobReferralPersistenceResult } from "./errors";

/** Dependency-injected isolated foundation. No connection factory or fallback.
 * The caller must supply verified server identity, NEVER client permission flags.
 */
export function createJobReferralPersistenceService(dependencies: { db: Database; getVerifiedUser: () => Promise<AuthenticatedUser> }) {
  async function authorized<T>(operation: PermissionKey, run: (tx: JobReferralTransaction, actor: string, context: AuthorizationContext) => Promise<T>): Promise<JobReferralPersistenceResult<T>> {
    try {
      const user = await dependencies.getVerifiedUser();
      if (!z.uuid().safeParse(user?.id).success) throw new JobReferralPersistenceError("denied");
      const data = await dependencies.db.transaction(async tx => {
        // Recheck ACTIVE/profile/grants/assignments in this transaction snapshot.
        // SHARE serializes profile edits, not changes to separate grant tables.
        const [profile] = await tx.select().from(profiles).where(eq(profiles.id, user.id)).for("share");
        const [role] = profile ? await tx.select().from(roles).where(eq(roles.id, profile.roleId)) : [];
        const grants = role ? await tx.select({ key: permissions.key }).from(rolePermissions)
          .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id)).where(eq(rolePermissions.roleId, role.id)) : [];
        const programs = await tx.select({ key: userProgramAssignments.programKey }).from(userProgramAssignments).where(eq(userProgramAssignments.userId, user.id));
        const context = resolveContext(user.id, profile ?? null, role ?? null, grants.map(grant => grant.key), programs.map(program => program.key));
        assertProgramAccess(context, "JOB_REFERRALS", "job_referrals.view");
        assertProgramAccess(context, "JOB_REFERRALS", operation);
        return run(tx, user.id, context);
      }, { isolationLevel: "repeatable read" });
      return { ok: true, data };
    } catch (error) { return { ok: false, error: sanitizeJobReferralFailure(error) }; }
  }
  function parse<T>(schema: z.ZodType<T>, input: unknown): T {
    const result = schema.safeParse(input);
    if (!result.success) throw new JobReferralPersistenceError("validation");
    return result.data;
  }
  async function validateLink(tx: JobReferralTransaction, context: AuthorizationContext, id: string | null | undefined) {
    if (!id) return;
    // Check scope BEFORE existence to avoid an unauthorized record oracle.
    assertProgramAccess(context, "JOB_SEEKERS", "job_seekers.view");
    const [record] = await tx.select({ id: jobSeekers.id }).from(jobSeekers).where(eq(jobSeekers.id, id)).limit(1);
    // Missing and inaccessible valid UUIDs have the same safe denial category.
    if (!record) throw new JobReferralPersistenceError("denied");
  }
  async function audit(tx: JobReferralTransaction, actor: string, action: "CREATE" | "UPDATE", id: string, version: number) {
    await tx.insert(auditLogs).values({ actorKind: "USER", actorUserId: actor, action, entityType: "job_referrals", entityId: id,
      metadata: { source: "job_referrals_persistence", version } });
  }
  return {
    createApplication(input: unknown) { return authorized("job_referrals.create", async (tx, actor, context) => {
      const data = parse(createApplicationSchema, input);
      await validateLink(tx, context, data.jobSeekerId);
      const record = await createJobReferralRepository(tx).insert({ ...applicationValues(data.values), jobSeekerId: data.jobSeekerId ?? null, submissionId: data.submissionId, createdBy: actor, updatedBy: actor });
      await audit(tx, actor, "CREATE", record.id, record.version);
      return record;
    }); },
    updateApplication(input: unknown) { return authorized("job_referrals.update", async (tx, actor, context) => {
      const data = parse(updateApplicationSchema, input), repository = createJobReferralRepository(tx);
      const existing = await repository.getLink(data.id);
      if (!existing) throw new JobReferralPersistenceError("not_found");
      await validateLink(tx, context, existing.jobSeekerId);
      await validateLink(tx, context, data.jobSeekerId);
      const record = await repository.update(data.id, data.expectedVersion, { ...applicationValues(data.values), ...(data.jobSeekerId !== undefined ? { jobSeekerId: data.jobSeekerId } : {}), updatedBy: actor });
      if (!record) throw new JobReferralPersistenceError("conflict");
      await audit(tx, actor, "UPDATE", record.id, record.version);
      return record;
    }); },
    get(input: unknown) { return authorized("job_referrals.view", async tx => {
      const record = await createJobReferralRepository(tx).get(parse(z.uuid(), input));
      if (!record) throw new JobReferralPersistenceError("not_found");
      return record;
    }); },
    list(input: unknown) { return authorized("job_referrals.view", async tx => createJobReferralRepository(tx).list(parse(listSchema, input))); },
  };
}
