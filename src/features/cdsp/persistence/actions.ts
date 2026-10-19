"use server";

import { requireUser } from "@/lib/auth/server";
import { requireCdspActionOrigin } from "./action-origin";
import { getCdspActionDatabase } from "./action-runtime";
import { createCdspPersistenceService } from "./service";
import { createApplicationSchema, updateApplicationSchema } from "./validation";
import { sanitizeCdspFailure, type CdspPersistenceResult } from "./errors";

async function execute(mode: "create" | "update", input: unknown): Promise<CdspPersistenceResult<{ id: string; version: number }>> {
  try {
    await requireCdspActionOrigin();
    const user = await requireUser();
    const parsed = (mode === "create" ? createApplicationSchema : updateApplicationSchema).safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation" };
    const service = createCdspPersistenceService({ db: await getCdspActionDatabase(), getVerifiedUser: async () => user });
    const result = mode === "create" ? await service.createApplication(parsed.data) : await service.updateApplication(parsed.data);
    if (!result.ok) return { ok: false, error: result.error };
    return { ok: true, data: { id: result.data.id, version: result.data.version } };
  } catch (error) { return { ok: false, error: sanitizeCdspFailure(error) }; }
}
export async function createCdspApplication(input: unknown) { return execute("create", input); }
export async function editCdspApplication(input: unknown) { return execute("update", input); }
