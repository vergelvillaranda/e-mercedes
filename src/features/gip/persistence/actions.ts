"use server";

import { requireUser } from "@/lib/auth/server";
import { requireGipActionOrigin } from "./action-origin";
import { getGipActionDatabase } from "./action-runtime";
import { createGipPersistenceService } from "./service";
import { createApplicationSchema, updateApplicationSchema } from "./validation";
import { sanitizeGipFailure, type GipPersistenceResult } from "./errors";

async function execute(mode: "create" | "update", input: unknown): Promise<GipPersistenceResult<{ id: string; version: number }>> {
  try {
    await requireGipActionOrigin();
    const user = await requireUser();
    const parsed = (mode === "create" ? createApplicationSchema : updateApplicationSchema).safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation" };
    const service = createGipPersistenceService({ db: await getGipActionDatabase(), getVerifiedUser: async () => user });
    const result = mode === "create" ? await service.createApplication(parsed.data) : await service.updateApplication(parsed.data);
    if (!result.ok) return { ok: false, error: result.error };
    return { ok: true, data: { id: result.data.id, version: result.data.version } };
  } catch (error) { return { ok: false, error: sanitizeGipFailure(error) }; }
}
export async function createGipApplication(input: unknown) { return execute("create", input); }
export async function editGipApplication(input: unknown) { return execute("update", input); }
