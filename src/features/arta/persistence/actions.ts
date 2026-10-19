"use server";

import { requireUser } from "@/lib/auth/server";
import { requireArtaActionOrigin } from "./action-origin";
import { getArtaActionDatabase } from "./action-runtime";
import { createArtaPersistenceService } from "./service";
import { createApplicationSchema, updateApplicationSchema } from "./validation";
import { sanitizeArtaFailure, type ArtaPersistenceResult } from "./errors";

async function execute(mode: "create" | "update", input: unknown): Promise<ArtaPersistenceResult<{ id: string; version: number }>> {
  try {
    await requireArtaActionOrigin();
    const user = await requireUser();
    const parsed = (mode === "create" ? createApplicationSchema : updateApplicationSchema).safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation" };
    const service = createArtaPersistenceService({ db: await getArtaActionDatabase(), getVerifiedUser: async () => user });
    const result = mode === "create" ? await service.createApplication(parsed.data) : await service.updateApplication(parsed.data);
    if (!result.ok) return { ok: false, error: result.error };
    return { ok: true, data: { id: result.data.id, version: result.data.version } };
  } catch (error) { return { ok: false, error: sanitizeArtaFailure(error) }; }
}
export async function createArtaApplication(input: unknown) { return execute("create", input); }
export async function editArtaApplication(input: unknown) { return execute("update", input); }
