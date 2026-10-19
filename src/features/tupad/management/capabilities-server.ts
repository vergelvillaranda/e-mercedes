import "server-only";
import { eq } from "drizzle-orm";
import type { AuthorizationContext } from "@/lib/auth/types";
import { canPerformProgramOperation } from "@/lib/auth/policy";
import { getTupadActionDatabase } from "../persistence/action-runtime";
import { canCreateManagedTupad } from "./policy";
import { tupadCreatorAuthorizations } from "./schema";

export async function managedTupadCapabilities(context:AuthorizationContext){
  let individual=false;
  if(context.role.key==="STAFF"){
    try{
      const db=await getTupadActionDatabase(); // unbound in hosted application
      const [row]=await db.select({id:tupadCreatorAuthorizations.userId}).from(tupadCreatorAuthorizations).where(eq(tupadCreatorAuthorizations.userId,context.user.id)).limit(1);
      individual=Boolean(row);
    }catch{ /* No designation/configuration means no STAFF create affordance. */ }
  }
  return {view:canPerformProgramOperation(context,"TUPAD","tupad.view"),create:canCreateManagedTupad(context,individual)};
}
