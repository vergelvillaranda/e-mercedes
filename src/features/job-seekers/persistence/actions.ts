"use server";

import { requireUser } from "@/lib/auth/server";
import { requireJobSeekerActionOrigin } from "./action-origin";
import { getJobSeekerActionDatabase } from "./action-runtime";
import { createJobSeekerPersistenceService } from "./service";
import { createApplicationSchema, updateApplicationSchema } from "./validation";
import { sanitizeJobSeekerFailure, type JobSeekerPersistenceResult } from "./errors";

async function execute(mode: "create" | "update", input: unknown): Promise<JobSeekerPersistenceResult<{ id: string; version: number }>> {
  try {
    await requireJobSeekerActionOrigin();
    const user = await requireUser();
    const parsed = (mode === "create" ? createApplicationSchema : updateApplicationSchema).safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation" };
    const service = createJobSeekerPersistenceService({ db: await getJobSeekerActionDatabase(), getVerifiedUser: async () => user });
    const result = mode === "create" ? await service.createApplication(parsed.data) : await service.updateApplication(parsed.data);
    if (!result.ok) return { ok: false, error: result.error };
    return { ok: true, data: { id: result.data.id, version: result.data.version } };
  } catch (error) { return { ok: false, error: sanitizeJobSeekerFailure(error) }; }
}
export async function createJobSeeker(input: unknown) { return execute("create", input); }
export async function editJobSeeker(input: unknown) { return execute("update", input); }
