import { z } from "zod";
import { SYSTEM_ROLES, PROGRAM_KEYS, type SystemRoleKey, type ProgramKey } from "@/db/catalog";
import { PROFILE_EDIT } from "@/features/profile/model";

export const USER_ROLES = SYSTEM_ROLES.map(role => role.key);
export const PROPOSABLE_ROLES = ["ADMIN", "STAFF", "ENCODER", "VIEWER"] as const;
export const ACCOUNT_STATUSES = ["ACTIVE", "DISABLED"] as const;
export type DemoAccount = { id: string; fullName: string; username: string; role: SystemRoleKey;
  accountStatus: typeof ACCOUNT_STATUSES[number]; programs: readonly ProgramKey[]; version: number };
export type UsersCapabilities = { view: boolean; profileDraft: boolean; roleDraft: boolean; disableDraft: boolean;
  creationChecklist: boolean; assignmentDraft: false; apply: false; create: false };
export type DraftOperation = "profile-draft" | "role-draft" | "disable-draft";
export const DEMO_ACCOUNT_ID = z.string().regex(/^demo-user-(?:00[1-9]|0[12][0-9])$/);
const envelope = { targetId: DEMO_ACCOUNT_ID, expectedVersion: z.number().int().positive().max(2147483647), submissionId: z.uuid() };
export const PROFILE_DRAFT_FORM = PROFILE_EDIT;
export const ROLE_DRAFT_FORM = z.strictObject({ proposedRole: z.enum(PROPOSABLE_ROLES) });
export const DISABLE_DRAFT_FORM = z.strictObject({ proposedStatus: z.literal("DISABLED") });
export const USER_DRAFT_INPUT = z.discriminatedUnion("operation", [
  z.strictObject({ ...envelope, operation: z.literal("profile-draft"), ...PROFILE_DRAFT_FORM.shape }),
  z.strictObject({ ...envelope, operation: z.literal("role-draft"), ...ROLE_DRAFT_FORM.shape }),
  z.strictObject({ ...envelope, operation: z.literal("disable-draft"), ...DISABLE_DRAFT_FORM.shape }),
]);
export const USER_DRAFT_REPLY = z.strictObject({ source: z.literal("synthetic-review"), state: z.literal("LOCAL_DRAFT_NOT_APPLIED"),
  targetId: DEMO_ACCOUNT_ID, targetVersion: z.number().int().positive(), submissionId: z.uuid(),
  change: z.discriminatedUnion("operation", [
    z.strictObject({ operation: z.literal("profile-draft"), ...PROFILE_DRAFT_FORM.shape }),
    z.strictObject({ operation: z.literal("role-draft"), ...ROLE_DRAFT_FORM.shape }),
    z.strictObject({ operation: z.literal("disable-draft"), ...DISABLE_DRAFT_FORM.shape }),
  ]) });
export type UserDraft = z.infer<typeof USER_DRAFT_REPLY>;
export function roleLabel(key: SystemRoleKey) { return SYSTEM_ROLES.find(role => role.key === key)?.name ?? "Unavailable"; }
export function accountSearchValues(row: DemoAccount) { return [row.fullName, row.username, row.role, roleLabel(row.role), row.accountStatus, ...row.programs]; }
export function findDemoAccount(rows: readonly DemoAccount[], id: unknown) {
  return DEMO_ACCOUNT_ID.safeParse(id).success ? rows.find(row => row.id === id) : undefined;
}
export function isDemoAccount(row: DemoAccount) {
  return DEMO_ACCOUNT_ID.safeParse(row.id).success && PROFILE_EDIT.safeParse({fullName:row.fullName}).success &&
    /^[a-z0-9][a-z0-9._-]{2,63}$/.test(row.username) && USER_ROLES.includes(row.role) && ACCOUNT_STATUSES.includes(row.accountStatus) &&
    row.version === 1 && new Set(row.programs).size === row.programs.length && row.programs.every(key => PROGRAM_KEYS.includes(key));
}
