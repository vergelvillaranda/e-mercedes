import { canPerformProgramOperation } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";

/** Role grants are necessary but insufficient for STAFF. An individual,
 * maintenance-managed authorization must also exist. No new role/grants. */
export function canCreateManagedTupad(context:AuthorizationContext,individualAuthorization=false){
  if(!canPerformProgramOperation(context,"TUPAD","tupad.view")||!canPerformProgramOperation(context,"TUPAD","tupad.create"))return false;
  if(context.role.key==="STAFF")return context.programs.includes("TUPAD")&&individualAuthorization;
  return context.role.key==="SUPER_ADMIN"||context.role.key==="ADMIN";
}

/** New decisions are not implied by create/update grants. ADMIN/STAFF need
 * separate maintenance-managed designations for decide and reopen. No cloud
 * grants or new roles are introduced. SUPER_ADMIN still needs actual grants. */
export function canReviewManagedTupad(context:AuthorizationContext,individualAuthorization=false){
  if(!canPerformProgramOperation(context,"TUPAD","tupad.view")||!canPerformProgramOperation(context,"TUPAD","tupad.update"))return false;
  if(context.role.key==="SUPER_ADMIN")return true;
  return (context.role.key==="ADMIN"||context.role.key==="STAFF")&&context.programs.includes("TUPAD")&&individualAuthorization;
}

export { canManageTupadTrash } from "./lifecycle";
