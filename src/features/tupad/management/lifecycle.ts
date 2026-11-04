import { z } from "zod";
import type { AuthorizationContext } from "@/lib/auth/types";
import { canPerformProgramOperation } from "@/lib/auth/policy";

export const RECOVERY_HOURS = 72;
export const RECENTLY_DELETED_HREF = "/programs/tupad/applicants#recently-deleted";
export const trashActionInput = z.strictObject({ id: z.uuid(), expectedVersion: z.number().int().positive() });
export function tupadLifecycleEnabled() { return process.env.VERCEL_ENV !== "production" && process.env.TUPAD_LIFECYCLE_ENABLED === "true"; }
export function canManageTupadTrash(context: AuthorizationContext, action: "archive" | "restore") {
  return ["ADMIN", "SUPER_ADMIN"].includes(context.role.key) &&
    canPerformProgramOperation(context, "TUPAD", "tupad.view") &&
    canPerformProgramOperation(context, "TUPAD", `tupad.${action}`);
}
export type DeletedApplicant = { id: string; name: string; version: number; deletedAt: string; expiresAt: string; deletedBy: string };
export type ApplicantTrashPage = { rows: DeletedApplicant[]; total: number; page: number; pageSize: number; reference: string };
export function recoveryTime(expiresAt: string, now = Date.now()) {
  const minutes = Math.ceil((Date.parse(expiresAt) - now) / 60000);
  return minutes <= 0 ? "Recovery expired · retention review required" : `${Math.floor(minutes / 60)}h ${minutes % 60}m remaining`;
}
