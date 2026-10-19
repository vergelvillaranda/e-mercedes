import { dashboardContext } from "../dashboard/fixtures";
import { AccessError } from "../../src/lib/auth/policy";
/** Isolated test identities ONLY, never used by application guards. */
export function usersFixtureContext(scope:string|null) {
  if(scope==="anonymous")throw new AccessError("unauthenticated");
  if(scope==="unavailable")throw new Error("SYNTHETIC_PRIVATE_ADMIN_DIAGNOSTIC");
  const known=[null,"","allowed","admin","staff","encoder","viewer","disabled","mismatched","revoked","no-role","no-update","no-disable","forged-admin","self"];
  if(!known.includes(scope))throw new AccessError("forbidden");
  const context=dashboardContext(scope==="admin"||scope==="forged-admin"?"ADMIN":scope==="staff"?"STAFF":scope==="encoder"?"ENCODER":scope==="viewer"?"VIEWER":"SUPER_ADMIN");
  if(scope==="disabled")context.profile.accountStatus="DISABLED" as never;
  if(scope==="mismatched")context.user.id="00000000-0000-4000-8000-000000000099";
  if(scope==="self"){context.user.id="demo-user-003";context.profile.id=context.user.id;}
  if(scope==="revoked")context.permissions=[];
  if(scope==="no-role")context.permissions=context.permissions.filter(key=>key!=="users.assign_role");
  if(scope==="no-update")context.permissions=context.permissions.filter(key=>key!=="users.update");
  if(scope==="no-disable")context.permissions=context.permissions.filter(key=>key!=="users.disable");
  if(scope==="forged-admin")context.permissions=dashboardContext().permissions;
  return context;
}
