"use server";

import { requireUser } from "@/lib/auth/server";
import { requireTesdaActionOrigin } from "./action-origin";
import { getTesdaActionDatabase } from "./action-runtime";
import { createTesdaPersistenceService } from "./service";
import { createApplicationSchema, updateApplicationSchema } from "./validation";
import { sanitizeTesdaFailure, type TesdaPersistenceResult } from "./errors";

async function execute(mode: "create" | "update", input: unknown): Promise<TesdaPersistenceResult<{ id: string; version: number }>> {
  try {
    await requireTesdaActionOrigin();
    const user = await requireUser();
    const parsed = (mode === "create" ? createApplicationSchema : updateApplicationSchema).safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation" };
    const service = createTesdaPersistenceService({ db: await getTesdaActionDatabase(), getVerifiedUser: async () => user });
    const result = mode === "create" ? await service.createApplication(parsed.data) : await service.updateApplication(parsed.data);
    if (!result.ok) return { ok: false, error: result.error };
    return { ok: true, data: { id: result.data.id, version: result.data.version } };
  } catch (error) { return { ok: false, error: sanitizeTesdaFailure(error) }; }
}
export async function createTesdaApplication(input: unknown) { return execute("create", input); }
export async function editTesdaApplication(input: unknown) { return execute("update", input); }
