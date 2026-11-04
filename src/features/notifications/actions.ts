"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireActiveProfile } from "@/lib/auth/server";
import { requireTupadActionOrigin } from "@/features/tupad/persistence/action-origin";
import { getTupadRuntimeDatabase } from "@/features/tupad/management/runtime.server";
import { tupadLifecycleEnabled } from "@/features/tupad/management/lifecycle";
import { canPerformProgramOperation } from "@/lib/auth/policy";
import { markNotificationReads } from "./live.server";
export async function markTupadNotificationsRead(input: unknown) {
  try {
    await requireTupadActionOrigin();
    if (!tupadLifecycleEnabled()) return { ok:false };
    const ids=z.array(z.uuid()).max(50).parse(input);
    const context=await requireActiveProfile();
    if (!canPerformProgramOperation(context,"TUPAD","tupad.view")) return {ok:false};
    if (!ids.length) return {ok:true};
    const db=await getTupadRuntimeDatabase();
    await db.transaction(tx=>markNotificationReads(tx,context,ids));
    revalidatePath("/","layout");return {ok:true};
  } catch {return {ok:false};}
}
