"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/server";
import { requireCdspActionOrigin } from "./action-origin";
import { getCdspActionDatabase } from "./action-runtime";
import { createCdspPersistenceService } from "./service";
import { createApplicationSchema, recordActionSchema, updateApplicationSchema } from "./validation";
import { getCdspDiagnosticFields, getCdspPermissionTarget, getCdspSqlState, sanitizeCdspFailure, type CdspPersistenceResult } from "./errors";

type Mutation = "create" | "update" | "archive" | "restore";
async function execute(mode: Mutation, input: unknown): Promise<CdspPersistenceResult<{ id: string; version: number }>> {
  try {
    await requireCdspActionOrigin();
    const user = await requireUser();
    const parsed = (mode === "create" ? createApplicationSchema : mode === "update" ? updateApplicationSchema : recordActionSchema).safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation" };
    const service = createCdspPersistenceService({ db: await getCdspActionDatabase(), getVerifiedUser: async () => user });
    const result = mode === "create" ? await service.createApplication(parsed.data)
      : mode === "update" ? await service.updateApplication(parsed.data)
      : mode === "archive" ? await service.archive(parsed.data)
      : await service.restore(parsed.data);
    if (!result.ok) return { ok: false, error: result.error };
    return { ok: true, data: { id: result.data.id, version: result.data.version } };
  } catch (error) {
    const failure = sanitizeCdspFailure(error);
    const sqlState = getCdspSqlState(error);
    if (failure === "unavailable" || sqlState) {
      console.error(JSON.stringify({
        event: "cdsp_action_failure",
        operation: mode,
        failure,
        ...getCdspDiagnosticFields(error),
        ...getCdspPermissionTarget(error),
        ...(sqlState ? { sqlState } : {}),
      }));
    }
    return { ok: false, error: failure };
  }
}
export async function createCdspApplication(input: unknown) { return execute("create", input); }
export async function editCdspApplication(input: unknown) { return execute("update", input); }
export async function archiveCdspActivity(input: unknown) { return execute("archive", input); }
export async function restoreCdspActivity(input: unknown) { return execute("restore", input); }

export async function createCdspSchool(input: unknown) {
  try {
    await requireCdspActionOrigin();
    const user = await requireUser();
    const service = createCdspPersistenceService({
      db: await getCdspActionDatabase(),
      getVerifiedUser: async () => user,
    });
    const result = await service.createSchool(input);
    if (!result.ok) return result;
    revalidatePath("/cdsp");
    return { ok: true as const, data: { id: result.data.id, name: result.data.name } };
  } catch (error) {
    return { ok: false as const, error: sanitizeCdspFailure(error) };
  }
}

type ParticipantMutation = "create" | "update" | "archive" | "restore";

async function mutateParticipant(input: unknown, mode: ParticipantMutation) {
  try {
    await requireCdspActionOrigin();
    const user = await requireUser();
    const service = createCdspPersistenceService({
      db: await getCdspActionDatabase(),
      getVerifiedUser: async () => user,
    });
    const result =
      mode === "create"
        ? await service.createParticipant(input)
        : mode === "update"
          ? await service.updateParticipant(input)
          : mode === "archive"
            ? await service.archiveParticipant(input)
            : await service.restoreParticipant(input);
    if (!result.ok) return result;
    revalidatePath("/cdsp");
    revalidatePath(`/cdsp/${result.data.schoolId}`);
    return result;
  } catch (error) {
    return { ok: false as const, error: sanitizeCdspFailure(error) };
  }
}

export async function createCdspParticipant(input: unknown) {
  return mutateParticipant(input, "create");
}

export async function editCdspParticipant(input: unknown) {
  return mutateParticipant(input, "update");
}

export async function archiveCdspParticipant(input: unknown) {
  return mutateParticipant(input, "archive");
}

export async function restoreCdspParticipant(input: unknown) {
  return mutateParticipant(input, "restore");
}
