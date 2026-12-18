import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/connection";
import { auditLogs, permissions, profiles, rolePermissions, roles, userProgramAssignments } from "@/db/schema";
import type { AuthenticatedUser } from "@/lib/auth/types";
import { assertProgramAccess, resolveContext } from "@/lib/auth/policy";
import type { AuditAction, PermissionKey } from "@/db/catalog";
import { createCdspRepository, type CdspTransaction } from "./repository";
import { createCdspParticipantRepository } from "./participant-repository";
import {
  applicationValues, createApplicationSchema, listSchema, recordActionSchema,
  recordIdSchema, updateApplicationSchema,
} from "./validation";
import {
  cdspParticipantActionSchema,
  cdspParticipantLookupSchema,
  cdspSchoolIdSchema,
  createCdspParticipantSchema,
  createCdspSchoolSchema,
  listCdspParticipantsSchema,
  updateCdspParticipantSchema,
} from "./participant-validation";
import { CdspPersistenceError, getCdspDiagnosticFields, getCdspPermissionTarget, getCdspSqlState, sanitizeCdspFailure, type CdspPersistenceResult } from "./errors";

export function createCdspPersistenceService(dependencies: { db: Database; getVerifiedUser: () => Promise<AuthenticatedUser> }) {
  type SetStage = (stage: string) => void;
  async function authorized<T>(
    operation: PermissionKey,
    run: (tx: CdspTransaction, actor: string, setStage: SetStage) => Promise<T>,
  ): Promise<CdspPersistenceResult<T>> {
    let stage = "identity";
    try {
      const user = await dependencies.getVerifiedUser();
      if (!z.uuid().safeParse(user?.id).success) throw new CdspPersistenceError("denied");
      const data = await dependencies.db.transaction(async tx => {
        stage = "profile_lock";
        const [profile] = await tx.select().from(profiles).where(eq(profiles.id, user.id)).for("share");
        stage = "role_lookup";
        const [role] = profile ? await tx.select().from(roles).where(eq(roles.id, profile.roleId)) : [];
        stage = "permission_lookup";
        const grants = role ? await tx.select({ key: permissions.key }).from(rolePermissions)
          .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id)).where(eq(rolePermissions.roleId, role.id)) : [];
        stage = "assignment_lookup";
        const programs = await tx.select({ key: userProgramAssignments.programKey }).from(userProgramAssignments)
          .where(eq(userProgramAssignments.userId, user.id));
        const context = resolveContext(user.id, profile ?? null, role ?? null, grants.map(grant => grant.key), programs.map(program => program.key));
        stage = "authorization";
        assertProgramAccess(context, "CDSP", "cdsp.view");
        assertProgramAccess(context, "CDSP", operation);
        stage = "mutation";
        return run(tx, user.id, nextStage => { stage = nextStage; });
      }, { isolationLevel: "repeatable read" });
      return { ok: true, data };
    } catch (error) {
      const failure = sanitizeCdspFailure(error);
      const sqlState = getCdspSqlState(error);
      if (failure === "unavailable" || sqlState) {
        console.error(JSON.stringify({
          event: "cdsp_persistence_failure",
          operation,
          stage,
          failure,
          ...getCdspDiagnosticFields(error),
          ...getCdspPermissionTarget(error),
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

  async function audit(
    tx: CdspTransaction,
    actor: string,
    action: AuditAction,
    id: string | null,
    metadata: Record<string, unknown> = {},
    entityType = "cdsp_activities",
  ) {
    await tx.insert(auditLogs).values({
      actorKind: "USER",
      actorUserId: actor,
      action,
      entityType,
      entityId: id,
      metadata: { source: "cdsp_persistence", ...metadata },
    });
  }

  return {
    createApplication(input: unknown) {
      return authorized("cdsp.create", async (tx, actor, setStage) => {
        setStage("input_validation");
        const data = parse(createApplicationSchema, input);
        const repository = createCdspRepository(tx);
        setStage("record_number");
        const recordNumber = await repository.nextRecordNumber();
        setStage("activity_insert");
        const record = await repository.insert({
          submissionId: data.submissionId,
          recordNumber,
          ...applicationValues(data.values),
          createdBy: actor,
          updatedBy: actor,
        });
        setStage("audit_insert");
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
    listSchools() {
      return authorized("cdsp.view", async (tx) =>
        createCdspParticipantRepository(tx).listSchools(),
      );
    },
    getSchool(input: unknown) {
      return authorized("cdsp.view", async (tx) => {
        const id = parse(cdspSchoolIdSchema, input);
        const school = await createCdspParticipantRepository(tx).getSchool(id);
        if (!school) throw new CdspPersistenceError("not_found");
        return school;
      });
    },
    createSchool(input: unknown) {
      return authorized("cdsp.create", async (tx, actor) => {
        const data = parse(createCdspSchoolSchema, input);
        const school = await createCdspParticipantRepository(tx).insertSchool(data);
        await audit(tx, actor, "CREATE", school.id, {}, "cdsp_schools");
        return school;
      });
    },
    listParticipants(input: unknown) {
      return authorized("cdsp.view", async (tx) => {
        const data = parse(listCdspParticipantsSchema, input);
        const repository = createCdspParticipantRepository(tx);
        if (!(await repository.getSchool(data.schoolId))) {
          throw new CdspPersistenceError("not_found");
        }
        return repository.listParticipants(data);
      });
    },
    getParticipant(input: unknown) {
      return authorized("cdsp.view", async (tx) => {
        const data = parse(cdspParticipantLookupSchema, input);
        const participant = await createCdspParticipantRepository(tx).getParticipant(
          data.id,
          data.schoolId,
        );
        if (!participant) throw new CdspPersistenceError("not_found");
        return participant;
      });
    },
    createParticipant(input: unknown) {
      return authorized("cdsp.create", async (tx, actor) => {
        const data = parse(createCdspParticipantSchema, input);
        const repository = createCdspParticipantRepository(tx);
        if (!(await repository.getSchool(data.schoolId))) {
          throw new CdspPersistenceError("not_found");
        }
        const participant = await repository.insertParticipant({
          schoolId: data.schoolId,
          submissionId: data.submissionId,
          ...data.values,
          createdBy: actor,
          updatedBy: actor,
        });
        await audit(
          tx,
          actor,
          "CREATE",
          participant.id,
          { schoolId: participant.schoolId, version: participant.version },
          "cdsp_participants",
        );
        return participant;
      });
    },
    updateParticipant(input: unknown) {
      return authorized("cdsp.update", async (tx, actor) => {
        const data = parse(updateCdspParticipantSchema, input);
        const participant = await createCdspParticipantRepository(tx).updateParticipant(
          data.id,
          data.schoolId,
          data.expectedVersion,
          { ...data.values, updatedBy: actor },
        );
        if (!participant) throw new CdspPersistenceError("conflict");
        await audit(
          tx,
          actor,
          "UPDATE",
          participant.id,
          { schoolId: participant.schoolId, version: participant.version },
          "cdsp_participants",
        );
        return participant;
      });
    },
    archiveParticipant(input: unknown) {
      return authorized("cdsp.archive", async (tx, actor) => {
        const data = parse(cdspParticipantActionSchema, input);
        const participant = await createCdspParticipantRepository(tx).archiveParticipant(
          data,
          actor,
        );
        if (!participant) throw new CdspPersistenceError("conflict");
        await audit(
          tx,
          actor,
          "ARCHIVE",
          participant.id,
          { schoolId: participant.schoolId, version: participant.version },
          "cdsp_participants",
        );
        return participant;
      });
    },
    restoreParticipant(input: unknown) {
      return authorized("cdsp.restore", async (tx, actor) => {
        const data = parse(cdspParticipantActionSchema, input);
        const participant = await createCdspParticipantRepository(tx).restoreParticipant(
          data,
          actor,
        );
        if (!participant) throw new CdspPersistenceError("conflict");
        await audit(
          tx,
          actor,
          "RESTORE",
          participant.id,
          { schoolId: participant.schoolId, version: participant.version },
          "cdsp_participants",
        );
        return participant;
      });
    },
    listDeletedParticipants(input: unknown) {
      return authorized("cdsp.view", async (tx) => {
        const schoolId = parse(cdspSchoolIdSchema, input);
        const repository = createCdspParticipantRepository(tx);
        if (!(await repository.getSchool(schoolId))) {
          throw new CdspPersistenceError("not_found");
        }
        return repository.listDeletedParticipants(schoolId);
      });
    },
  };
}
