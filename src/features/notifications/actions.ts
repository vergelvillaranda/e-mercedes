"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireActiveProfile } from "@/lib/auth/server";
import { requireTupadActionOrigin } from "@/features/tupad/persistence/action-origin";
import { getTupadRuntimeDatabase } from "@/features/tupad/management/runtime.server";
import { tupadLifecycleEnabled } from "@/features/tupad/management/lifecycle";
import { canPerformProgramOperation } from "@/lib/auth/policy";
import { markNotificationReads } from "./live.server";
import { isSpesStagingEnabled } from "@/config/release";
import { markSpesNotificationReads } from "@/features/spes/persistence/insights.server";
export async function markTupadNotificationsRead(input: unknown) {
  try {
    await requireTupadActionOrigin();
    if (!tupadLifecycleEnabled()&&!isSpesStagingEnabled()) return { ok:false };
    const ids=z.array(z.uuid()).max(50).parse(input);
    const context=await requireActiveProfile();
    const tupad=tupadLifecycleEnabled()&&canPerformProgramOperation(context,"TUPAD","tupad.view"),spes=isSpesStagingEnabled()&&canPerformProgramOperation(context,"SPES","spes.view");
    if(!tupad&&!spes)return {ok:false};
    if (!ids.length) return {ok:true};
    const db=await getTupadRuntimeDatabase();
    await db.transaction(async tx=>{if(tupad)await markNotificationReads(tx,context,ids);if(spes)await markSpesNotificationReads(tx,context,ids);});
    revalidatePath("/","layout");return {ok:true};
  } catch {return {ok:false};}
}
