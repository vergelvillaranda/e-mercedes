"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/server";
import { requireSpesActionOrigin } from "./action-origin";
import { getSpesActionDatabase } from "./action-runtime";
import { createSpesPersistenceService } from "./service";
import { createApplicationSchema, updateApplicationSchema } from "./validation";
import { sanitizeSpesFailure, type SpesPersistenceResult } from "./errors";
import { moveSpesApplicant } from "./lifecycle.server";
import {approveSpesApplicant} from "./approval.server";

function refreshSpesLifecycle() {
  for (const path of ["/programs/spes/applicants", "/programs/spes/beneficiaries", "/dashboard", "/search", "/reports"]) revalidatePath(path);
}

export async function approveSpesApplication(input:unknown){
 try{await requireSpesActionOrigin();const user=await requireUser();const data=await approveSpesApplicant(await getSpesActionDatabase(),user,input);refreshSpesLifecycle();return {ok:true as const,data};}
 catch{return {ok:false as const,error:'Approval could not be saved. Refresh the record and check access.'};}
}

async function execute(mode: "create" | "update", input: unknown): Promise<SpesPersistenceResult<{ id: string; version: number }>> {
  try {
    await requireSpesActionOrigin();
    const user = await requireUser();
    const parsed = (mode === "create" ? createApplicationSchema : updateApplicationSchema).safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation" };
    const service = createSpesPersistenceService({ db: await getSpesActionDatabase(), getVerifiedUser: async () => user });
    const result = mode === "create" ? await service.createApplication(parsed.data) : await service.updateApplication(parsed.data);
    if (!result.ok) return { ok: false, error: result.error };
    refreshSpesLifecycle();
    return { ok: true, data: { id: result.data.id, version: result.data.version } };
  } catch (error) { return { ok: false, error: sanitizeSpesFailure(error) }; }
}
export async function createSpesApplication(input: unknown) { return execute("create", input); }
export async function editSpesApplication(input: unknown) { return execute("update", input); }
export async function changeSpesApplicantTrash(action:"archive"|"restore",input:unknown){
  try{
    await requireSpesActionOrigin();
    if(action!=="archive"&&action!=="restore")return {ok:false as const,error:"validation" as const};
    const user=await requireUser();
    const result=await moveSpesApplicant(await getSpesActionDatabase(),user,action,input);
    if(result.ok)refreshSpesLifecycle();
    return result;
  }catch(error){return {ok:false as const,error:sanitizeSpesFailure(error)};}
}
