"use server";

import { requireUser } from "@/lib/auth/server";
import { createTupadPersistenceService } from "./service";
import { createManualSchema, updateManualSchema } from "./validation";
import { getTupadActionDatabase } from "./action-runtime";
import { requireTupadActionOrigin } from "./action-origin";
import { sanitizeTupadFailure, type PersistenceResult } from "./errors";

type ActionResult = PersistenceResult<{ id: string; version: number }>;

async function execute(mode: "create" | "update", input: unknown): Promise<ActionResult> {
  try {
    await requireTupadActionOrigin();
    const user = await requireUser(); // existing verified Supabase getUser boundary
    const parsed = (mode === "create" ? createManualSchema : updateManualSchema).safeParse(input);
    if (!parsed.success) return {ok:false,error:"validation"};
    const service = createTupadPersistenceService({db:await getTupadActionDatabase(),getVerifiedUser:async()=>user});
    // Service reloads ACTIVE profile, actual grants and program assignments in
    // the same transaction as the mutation/audit. No browser permission flags.
    const result = mode === "create" ? await service.createManual(parsed.data) : await service.updateManual(parsed.data);
    if (!result.ok) return {ok:false,error:result.error};
    // Explicit minimized DTO, never a DB row, provider error or request object.
    return {ok:true,data:{id:result.data.id,version:result.data.version}};
  } catch(error) { return {ok:false,error:sanitizeTupadFailure(error)}; }
}

export async function createTupadApplication(input: unknown): Promise<ActionResult> { return execute("create",input); }
export async function editTupadApplication(input: unknown): Promise<ActionResult> { return execute("update",input); }
