"use server";

import { requireUser } from "@/lib/auth/server";
import { requireJobReferralActionOrigin } from "./action-origin";
import { getJobReferralActionDatabase } from "./action-runtime";
import { createJobReferralPersistenceService } from "./service";
import { createApplicationSchema, updateApplicationSchema } from "./validation";
import { sanitizeJobReferralFailure, type JobReferralPersistenceResult } from "./errors";

async function execute(mode: "create" | "update", input: unknown): Promise<JobReferralPersistenceResult<{ id: string; version: number }>> {
  try {
    await requireJobReferralActionOrigin();
    const user = await requireUser();
    const parsed = (mode === "create" ? createApplicationSchema : updateApplicationSchema).safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation" };
    const service = createJobReferralPersistenceService({ db: await getJobReferralActionDatabase(), getVerifiedUser: async () => user });
    const result = mode === "create" ? await service.createApplication(parsed.data) : await service.updateApplication(parsed.data);
    if (!result.ok) return { ok: false, error: result.error };
    return { ok: true, data: { id: result.data.id, version: result.data.version } };
  } catch (error) { return { ok: false, error: sanitizeJobReferralFailure(error) }; }
}
export async function createJobReferral(input: unknown) { return execute("create", input); }
export async function editJobReferral(input: unknown) { return execute("update", input); }
