import "server-only";
import { eq } from "drizzle-orm";
import type { AuthorizationContext } from "@/lib/auth/types";
import { canPerformProgramOperation } from "@/lib/auth/policy";
import { getTupadActionDatabase } from "../persistence/action-runtime";
import { canCreateManagedTupad, canReviewManagedTupad } from "./policy";
import { tupadCreatorAuthorizations, tupadReviewerAuthorizations } from "./schema";

export async function managedTupadCapabilities(context:AuthorizationContext){
  let individual=false;
  if(context.role.key==="STAFF"){
    try{
      const db=await getTupadActionDatabase(); // unbound in hosted application
      const [row]=await db.select({id:tupadCreatorAuthorizations.userId}).from(tupadCreatorAuthorizations).where(eq(tupadCreatorAuthorizations.userId,context.user.id)).limit(1);
      individual=Boolean(row);
    }catch{ /* No designation/configuration means no STAFF create affordance. */ }
  }
  let decide=false,reopen=false;
  if(context.role.key!=="SUPER_ADMIN"&&["ADMIN","STAFF"].includes(context.role.key)){
    try{
      const db=await getTupadActionDatabase();
      const rows=await db.select({capability:tupadReviewerAuthorizations.capability}).from(tupadReviewerAuthorizations).where(eq(tupadReviewerAuthorizations.userId,context.user.id));
      decide=rows.some(row=>row.capability==="decide");reopen=rows.some(row=>row.capability==="reopen");
    }catch{ /* Unbound connector/missing designation fails closed. */ }
  }
  return {view:canPerformProgramOperation(context,"TUPAD","tupad.view"),create:canCreateManagedTupad(context,individual),decide:canReviewManagedTupad(context,decide),reopen:canReviewManagedTupad(context,reopen)};
}
