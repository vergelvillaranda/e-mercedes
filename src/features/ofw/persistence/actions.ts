"use server";

import { requireUser } from "@/lib/auth/server";
import { requireOfwActionOrigin } from "./action-origin";
import { getOfwActionDatabase } from "./action-runtime";
import { createOfwPersistenceService } from "./service";
import { createApplicationSchema, updateApplicationSchema } from "./validation";
import { sanitizeOfwFailure, type OfwPersistenceResult } from "./errors";

async function execute(mode: "create" | "update", input: unknown): Promise<OfwPersistenceResult<{ id: string; version: number }>> {
  try {
    await requireOfwActionOrigin();
    const user = await requireUser();
    const parsed = (mode === "create" ? createApplicationSchema : updateApplicationSchema).safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation" };
    const service = createOfwPersistenceService({ db: await getOfwActionDatabase(), getVerifiedUser: async () => user });
    const result = mode === "create" ? await service.createApplication(parsed.data) : await service.updateApplication(parsed.data);
    if (!result.ok) return { ok: false, error: result.error };
    return { ok: true, data: { id: result.data.id, version: result.data.version } };
  } catch (error) { return { ok: false, error: sanitizeOfwFailure(error) }; }
}
export async function createOfwApplication(input: unknown) { return execute("create", input); }
export async function editOfwApplication(input: unknown) { return execute("update", input); }
