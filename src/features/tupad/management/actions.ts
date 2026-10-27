"use server";
import { requireUser } from "@/lib/auth/server";
import { getTupadActionDatabase } from "../persistence/action-runtime";
import { requireTupadActionOrigin } from "../persistence/action-origin";
import { sanitizeTupadFailure } from "../persistence/errors";
import { createManagedTupadService } from "./service";

/** Hosted connector stays deliberately unbound. An isolated fixture can bind
 * this boundary; it never falls back to DATABASE_URL or maintenance credentials. */
export async function createManagedTupadRecord(input:unknown){
  try{
    await requireTupadActionOrigin();const user=await requireUser();
    return await createManagedTupadService({db:await getTupadActionDatabase(),getVerifiedUser:async()=>user}).create(input);
  }catch(error){return {ok:false as const,error:sanitizeTupadFailure(error)};}
}

export async function decideManagedTupadApplication(input:unknown){
  try{
    await requireTupadActionOrigin();const user=await requireUser();
    return await createManagedTupadService({db:await getTupadActionDatabase(),getVerifiedUser:async()=>user}).decide(input);
  }catch(error){return {ok:false as const,error:sanitizeTupadFailure(error)};}
}
