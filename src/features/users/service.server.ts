import "server-only";
import { AccessError, assertPermission, hasPermission } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";
import { USER_DRAFT_INPUT, findDemoAccount, type UsersCapabilities, type UserDraft } from "./model";
import { DEMO_ACCOUNTS } from "./demo-data.server";

export class UserReviewError extends Error { constructor(public readonly category: "invalid" | "conflict") { super("USER_DRAFT_REVIEW_UNAVAILABLE"); } }
export function assertDirectoryAccess(context: AuthorizationContext) {
  if(!context.user?.id)throw new AccessError("unauthenticated");
  if(context.user.id!==context.profile?.id)throw new AccessError("forbidden");
  assertPermission(context,"users.view");
}
export function getUsersCapabilities(context: AuthorizationContext): UsersCapabilities {
  assertDirectoryAccess(context);
  const reserved=context.role.key==="SUPER_ADMIN";
  return { view:true, profileDraft:reserved&&hasPermission(context,"users.update"),roleDraft:reserved&&hasPermission(context,"users.assign_role"),
    disableDraft:reserved&&hasPermission(context,"users.disable"),creationChecklist:reserved&&hasPermission(context,"users.create"),
    assignmentDraft:false,apply:false,create:false };
}
export function getSyntheticDirectory(context: AuthorizationContext) {
  const capabilities=getUsersCapabilities(context);
  return { capabilities, records:DEMO_ACCOUNTS.map(row=>({ id:row.id,fullName:row.fullName,username:row.username,role:row.role,
    accountStatus:row.accountStatus,programs:[...row.programs],version:row.version })) };
}
/** Review ONLY a local planning draft. Never approves or applies any mutation.
 * Future live scope/delegation, last-admin locking, provider/SQL recovery and
 * transactional audit policy are NOT inferred from permission names here. */
export function reviewUserDraft(context: AuthorizationContext, input: unknown): UserDraft {
  const capabilities=getUsersCapabilities(context);
  if(context.role.key!=="SUPER_ADMIN")throw new AccessError("forbidden");
  const parsed=USER_DRAFT_INPUT.safeParse(input);if(!parsed.success)throw new UserReviewError("invalid");
  const value=parsed.data;
  const permitted=value.operation==="profile-draft"?capabilities.profileDraft:value.operation==="role-draft"?capabilities.roleDraft:capabilities.disableDraft;
  if(!permitted)throw new AccessError("forbidden");
  const target=findDemoAccount(DEMO_ACCOUNTS,value.targetId);
  if(!target)throw new UserReviewError("invalid");
  // Conservatively block ALL SUPER_ADMIN and self targets, not just a count
  // check that would race. Real Auth UUIDs never match this synthetic namespace.
  if(target.role==="SUPER_ADMIN"||target.id===context.user.id)throw new AccessError("forbidden");
  if(target.version!==value.expectedVersion)throw new UserReviewError("conflict");
  if(value.operation==="disable-draft"&&target.accountStatus!=="ACTIVE")throw new UserReviewError("conflict");
  if(value.operation==="profile-draft"&&value.fullName===target.fullName || value.operation==="role-draft"&&value.proposedRole===target.role)throw new UserReviewError("conflict");
  const change=value.operation==="profile-draft"?{operation:value.operation,fullName:value.fullName}:value.operation==="role-draft"?{operation:value.operation,proposedRole:value.proposedRole}:{operation:value.operation,proposedStatus:value.proposedStatus};
  return {source:"synthetic-review",state:"LOCAL_DRAFT_NOT_APPLIED",targetId:target.id,targetVersion:target.version,submissionId:value.submissionId,change};
}
