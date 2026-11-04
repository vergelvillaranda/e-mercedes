"use server";
import { tupadLifecycleEnabled } from "./lifecycle";
import { createTupadLifecycleService } from "./lifecycle.server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/server";
import { requireTupadActionOrigin } from "../persistence/action-origin";
import { sanitizeTupadFailure } from "../persistence/errors";
import { createManagedTupadService } from "./service";
import { getTupadRuntimeDatabase } from "./runtime.server";
import { loadTupadDetail } from "./live-records.server";

async function mutate(mode: "create" | "update" | "decide", input: unknown) {
  try {
    await requireTupadActionOrigin();
    const user = await requireUser();
    const result = await createManagedTupadService({ db: await getTupadRuntimeDatabase(), getVerifiedUser: async () => user })[mode](input);
    if (result.ok) for (const path of ["/programs/tupad/beneficiaries", "/programs/tupad/applicants", "/dashboard", "/search", "/reports"]) revalidatePath(path);
    if (result.ok && tupadLifecycleEnabled()) revalidatePath("/", "layout");
    return result;
  } catch (error) { return { ok: false as const, error: sanitizeTupadFailure(error) }; }
}
export async function createManagedTupadRecord(input: unknown) { return mutate("create", input); }
export async function editManagedTupadRecord(input: unknown) { return mutate("update", input); }
export async function decideManagedTupadApplication(input: unknown) { return mutate("decide", input); }
export async function getManagedTupadDetail(input: unknown) {
  try { await requireTupadActionOrigin(); return { ok: true as const, data: await loadTupadDetail(input) }; }
  catch (error) { return { ok: false as const, error: sanitizeTupadFailure(error) }; }
}

async function trashAction(action: "archive" | "restore", input: unknown) {
  try {
    await requireTupadActionOrigin();
    const user = await requireUser();
    const result = await createTupadLifecycleService(await getTupadRuntimeDatabase(), async () => user)(action, input);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) { return { ok: false as const, error: sanitizeTupadFailure(error) }; }
}
export async function deleteManagedTupadApplicant(input: unknown) { return trashAction("archive", input); }
export async function restoreManagedTupadApplicant(input: unknown) { return trashAction("restore", input); }
