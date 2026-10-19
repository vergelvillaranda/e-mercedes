import { z } from "zod";
import { BootstrapFailure, type BootstrapStage, type IdentityDiagnostic } from "./bootstrap-diagnostics";
export { hiddenPrompt } from "./bootstrap-hidden-input";

export const bootstrapIdentitySchema = z.object({
  email: z.email().max(254).trim(),
  username: z.string().regex(/^[a-z0-9][a-z0-9._-]{2,63}$/),
  fullName: z.string().trim().min(1).max(200),
  password: z.string().min(16).max(128),
});
export type BootstrapIdentity = z.infer<typeof bootstrapIdentitySchema>;

export function validateBootstrapIdentity(input: unknown): BootstrapIdentity {
  const parsed = bootstrapIdentitySchema.safeParse(input);
  if (parsed.success) return parsed.data;
  const diagnostics: IdentityDiagnostic[] = [];
  const email = input && typeof input === "object" && "email" in input ? input.email : undefined;
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if (field === "email") diagnostics.push({ field, code:
      typeof email === "string" && email !== email.trim() ? "email_has_surrounding_whitespace"
        : issue.code === "too_big" ? "email_too_long" : "invalid_email" });
    if (field === "username") diagnostics.push({ field, code: "invalid_username_format" });
    if (field === "fullName") diagnostics.push({ field, code:
      issue.code === "too_small" ? "full_name_empty" : issue.code === "too_big" ? "full_name_too_long" : "invalid_full_name" });
    if (field === "password") diagnostics.push({ field, code:
      issue.code === "too_small" ? "password_too_short" : issue.code === "too_big" ? "password_too_long" : "invalid_password" });
  }
  const unique = diagnostics.filter((issue, index) => diagnostics.findIndex((candidate) =>
    candidate.field === issue.field && candidate.code === issue.code) === index);
  throw new BootstrapFailure(false, "identity_input_validation", "identity_validation_failed", unique);
}

export function confirmBootstrapPassword(password: string, confirmation: string) {
  if (password !== confirmation) throw new BootstrapFailure(false, "password_confirmation", "password_confirmation_mismatch");
}

export type BootstrapPrompt = (label: string, stage: BootstrapStage) => Promise<string>;
export async function collectBootstrapIdentity(prompt: BootstrapPrompt) {
  const identity = validateBootstrapIdentity({
    email: await prompt("Auth email", "identity_input_validation"),
    username: await prompt("Canonical application username", "identity_input_validation"),
    fullName: await prompt("Full name", "identity_input_validation"),
    password: await prompt("Password (16–128 characters)", "identity_input_validation"),
  });
  confirmBootstrapPassword(identity.password, await prompt("Confirm password", "password_confirmation"));
  return identity;
}
