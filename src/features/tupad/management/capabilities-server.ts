import "server-only";
import { canManageTupadTrash, tupadLifecycleEnabled } from "./lifecycle";
import { eq } from "drizzle-orm";
import type { AuthorizationContext } from "@/lib/auth/types";
import { canPerformProgramOperation } from "@/lib/auth/policy";
import { getTupadRuntimeDatabase as getTupadActionDatabase } from "./runtime.server";
import { canCreateManagedTupad, canReviewManagedTupad } from "./policy";
import { tupadCreatorAuthorizations, tupadReviewerAuthorizations } from "./schema";

export async function managedTupadCapabilities(context:AuthorizationContext){
  let writable=false;
  try { await getTupadActionDatabase(); writable=true; } catch { /* Read-only until a restricted writer is configured. */ }
  let individual=false;
  if(context.role.key==="STAFF"){
    try{
      const db=await getTupadActionDatabase();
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
    }catch{ /* Missing configuration/designation fails closed. */ }
  }
  return {approvalVisible:context.role.key==="SUPER_ADMIN"&&canReviewManagedTupad(context),approve:writable&&context.role.key==="SUPER_ADMIN"&&canReviewManagedTupad(context),approvedTrash:writable&&process.env.TUPAD_APPROVED_TRASH_ENABLED==="true"&&context.role.key==="SUPER_ADMIN"&&canManageTupadTrash(context,"archive"),archive:writable&&tupadLifecycleEnabled()&&canManageTupadTrash(context,"archive"),restore:writable&&tupadLifecycleEnabled()&&canManageTupadTrash(context,"restore"),view:canPerformProgramOperation(context,"TUPAD","tupad.view"),writable,update:writable&&canPerformProgramOperation(context,"TUPAD","tupad.update"),create:writable&&canCreateManagedTupad(context,individual),decide:writable&&canReviewManagedTupad(context,decide),reopen:writable&&canReviewManagedTupad(context,reopen)};
}
