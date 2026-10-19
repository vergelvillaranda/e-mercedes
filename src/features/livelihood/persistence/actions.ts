"use server";

import { requireUser } from "@/lib/auth/server";
import { requireLivelihoodActionOrigin } from "./action-origin";
import { getLivelihoodActionDatabase } from "./action-runtime";
import { createLivelihoodPersistenceService } from "./service";
import { createApplicationSchema, updateApplicationSchema } from "./validation";
import { sanitizeLivelihoodFailure, type LivelihoodPersistenceResult } from "./errors";

async function execute(mode: "create" | "update", input: unknown): Promise<LivelihoodPersistenceResult<{ id: string; version: number }>> {
  try {
    await requireLivelihoodActionOrigin();
    const user = await requireUser();
    const parsed = (mode === "create" ? createApplicationSchema : updateApplicationSchema).safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation" };
    const service = createLivelihoodPersistenceService({ db: await getLivelihoodActionDatabase(), getVerifiedUser: async () => user });
    const result = mode === "create" ? await service.createApplication(parsed.data) : await service.updateApplication(parsed.data);
    if (!result.ok) return { ok: false, error: result.error };
    return { ok: true, data: { id: result.data.id, version: result.data.version } };
  } catch (error) { return { ok: false, error: sanitizeLivelihoodFailure(error) }; }
}
export async function createLivelihoodApplication(input: unknown) { return execute("create", input); }
export async function editLivelihoodApplication(input: unknown) { return execute("update", input); }
