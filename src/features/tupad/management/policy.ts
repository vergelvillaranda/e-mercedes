import { canPerformProgramOperation } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";

/** Role grants are necessary but insufficient for STAFF. An individual,
 * maintenance-managed authorization must also exist. No new role/grants. */
export function canCreateManagedTupad(context:AuthorizationContext,individualAuthorization=false){
  if(!canPerformProgramOperation(context,"TUPAD","tupad.view")||!canPerformProgramOperation(context,"TUPAD","tupad.create"))return false;
  if(context.role.key==="STAFF")return context.programs.includes("TUPAD")&&individualAuthorization;
  return context.role.key==="SUPER_ADMIN"||context.role.key==="ADMIN";
}
