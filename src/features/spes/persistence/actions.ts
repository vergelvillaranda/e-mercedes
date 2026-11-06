"use server";

import { requireUser } from "@/lib/auth/server";
import { revalidatePath } from "next/cache";
import { requireSpesActionOrigin } from "./action-origin";
import { getSpesActionDatabase } from "./action-runtime";
import { createSpesPersistenceService } from "./service";
import { createApplicationSchema, updateApplicationSchema } from "./validation";
import { sanitizeSpesFailure, type SpesPersistenceResult } from "./errors";

async function execute(mode: "create" | "update", input: unknown): Promise<SpesPersistenceResult<{ id: string; version: number }>> {
  try {
    await requireSpesActionOrigin();
    const user = await requireUser();
    const parsed = (mode === "create" ? createApplicationSchema : updateApplicationSchema).safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation" };
    const service = createSpesPersistenceService({ db: await getSpesActionDatabase(), getVerifiedUser: async () => user });
    const result = mode === "create" ? await service.createApplication(parsed.data) : await service.updateApplication(parsed.data);
    if (!result.ok) return { ok: false, error: result.error };
    for (const path of ["/programs/spes/applicants", "/programs/spes/beneficiaries"]) revalidatePath(path);
    return { ok: true, data: { id: result.data.id, version: result.data.version } };
  } catch (error) { return { ok: false, error: sanitizeSpesFailure(error) }; }
}
export async function createSpesApplication(input: unknown) { return execute("create", input); }
export async function editSpesApplication(input: unknown) { return execute("update", input); }
