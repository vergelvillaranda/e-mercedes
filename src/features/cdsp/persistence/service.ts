import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/connection";
import { auditLogs, permissions, profiles, rolePermissions, roles, userProgramAssignments } from "@/db/schema";
import type { AuthenticatedUser } from "@/lib/auth/types";
import { assertProgramAccess, resolveContext } from "@/lib/auth/policy";
import type { AuditAction, PermissionKey } from "@/db/catalog";
import { createCdspRepository, type CdspTransaction } from "./repository";
import {
  applicationValues, createApplicationSchema, listSchema, recordActionSchema,
  recordIdSchema, updateApplicationSchema,
} from "./validation";
import { CdspPersistenceError, getCdspSqlState, sanitizeCdspFailure, type CdspPersistenceResult } from "./errors";

export function createCdspPersistenceService(dependencies: { db: Database; getVerifiedUser: () => Promise<AuthenticatedUser> }) {
  async function authorized<T>(
    operation: PermissionKey,
    run: (tx: CdspTransaction, actor: string) => Promise<T>,
  ): Promise<CdspPersistenceResult<T>> {
    try {
      const user = await dependencies.getVerifiedUser();
      if (!z.uuid().safeParse(user?.id).success) throw new CdspPersistenceError("denied");
      const data = await dependencies.db.transaction(async tx => {
        const [profile] = await tx.select().from(profiles).where(eq(profiles.id, user.id)).for("share");
        const [role] = profile ? await tx.select().from(roles).where(eq(roles.id, profile.roleId)) : [];
        const grants = role ? await tx.select({ key: permissions.key }).from(rolePermissions)
          .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id)).where(eq(rolePermissions.roleId, role.id)) : [];
        const programs = await tx.select({ key: userProgramAssignments.programKey }).from(userProgramAssignments)
          .where(eq(userProgramAssignments.userId, user.id));
        const context = resolveContext(user.id, profile ?? null, role ?? null, grants.map(grant => grant.key), programs.map(program => program.key));
        assertProgramAccess(context, "CDSP", "cdsp.view");
        assertProgramAccess(context, "CDSP", operation);
        return run(tx, user.id);
      }, { isolationLevel: "repeatable read" });
      return { ok: true, data };
    } catch (error) {
      const failure = sanitizeCdspFailure(error);
      const sqlState = getCdspSqlState(error);
      if (failure === "unavailable" || sqlState) {
        console.error(JSON.stringify({
          event: "cdsp_persistence_failure",
          operation,
          failure,
          ...(sqlState ? { sqlState } : {}),
        }));
      }
      return { ok: false, error: failure };
    }
  }

  function parse<T>(schema: z.ZodType<T>, input: unknown): T {
    const result = schema.safeParse(input);
    if (!result.success) throw new CdspPersistenceError("validation");
    return result.data;
  }

  async function audit(tx: CdspTransaction, actor: string, action: AuditAction, id: string | null, metadata: Record<string, unknown> = {}) {
    await tx.insert(auditLogs).values({
      actorKind: "USER",
      actorUserId: actor,
      action,
      entityType: "cdsp_activities",
      entityId: id,
      metadata: { source: "cdsp_persistence", ...metadata },
    });
  }

  return {
    createApplication(input: unknown) {
      return authorized("cdsp.create", async (tx, actor) => {
        const data = parse(createApplicationSchema, input);
        const repository = createCdspRepository(tx);
        const record = await repository.insert({
          submissionId: data.submissionId,
          recordNumber: await repository.nextRecordNumber(),
          ...applicationValues(data.values),
          createdBy: actor,
          updatedBy: actor,
        });
        await audit(tx, actor, "CREATE", record.id, { version: record.version });
        return record;
      });
    },
    updateApplication(input: unknown) {
      return authorized("cdsp.update", async (tx, actor) => {
        const data = parse(updateApplicationSchema, input), repository = createCdspRepository(tx);
        const record = await repository.update(data.id, data.expectedVersion, { ...applicationValues(data.values), updatedBy: actor });
        if (!record) throw new CdspPersistenceError("conflict");
        await audit(tx, actor, "UPDATE", record.id, { version: record.version });
        return record;
      });
    },
    archive(input: unknown) {
      return authorized("cdsp.archive", async (tx, actor) => {
        const data = parse(recordActionSchema, input);
        const record = await createCdspRepository(tx).archive(data.id, data.expectedVersion, actor);
        if (!record) throw new CdspPersistenceError("conflict");
        await audit(tx, actor, "ARCHIVE", record.id, { version: record.version });
        return record;
      });
    },
    restore(input: unknown) {
      return authorized("cdsp.restore", async (tx, actor) => {
        const data = parse(recordActionSchema, input);
        const record = await createCdspRepository(tx).restore(data.id, data.expectedVersion, actor);
        if (!record) throw new CdspPersistenceError("conflict");
        await audit(tx, actor, "RESTORE", record.id, { version: record.version });
        return record;
      });
    },
    get(input: unknown) {
      return authorized("cdsp.view", async tx => {
        const record = await createCdspRepository(tx).get(parse(recordIdSchema, input));
        if (!record) throw new CdspPersistenceError("not_found");
        return record;
      });
    },
    list(input: unknown) {
      return authorized("cdsp.view", async tx => createCdspRepository(tx).list(parse(listSchema, input)));
    },
    listTrash() {
      return authorized("cdsp.view", async tx => createCdspRepository(tx).listTrash());
    },
    exportRecords(input: unknown) {
      return authorized("cdsp.export", async (tx, actor) => {
        const data = parse(listSchema, input);
        const rows = await createCdspRepository(tx).exportRows(data.search);
        if (rows.length > 20000) throw new CdspPersistenceError("validation");
        await audit(tx, actor, "EXPORT", null, { recordCount: rows.length });
        return rows;
      });
    },
  };
}
