export type BootstrapStage =
  | "configuration_validation"
  | "identity_input_validation"
  | "password_confirmation"
  | "operator_confirmation"
  | "database_preconditions"
  | "supabase_admin_authentication"
  | "auth_identity_creation"
  | "application_profile_creation"
  | "database_commit"
  | "auth_identity_activation"
  | "rollback_cleanup";

const failureReasons = {
  interactive_terminal_required: "Use an interactive terminal without command arguments.",
  configuration_invalid: "Check authentication and administrative database configuration. Values are suppressed.",
  invalid_secret_key_type: "Enter a server-only sb_secret_ API key, without surrounding whitespace or delimiters.",
  input_cancelled: "Hidden input was cancelled.",
  input_invalid_utf8: "Hidden input contained invalid or incomplete UTF-8. Re-enter the field.",
  input_too_long: "Hidden input exceeded the reader safety limit. No input was accepted.",
  input_control_sequence_invalid: "Hidden input contained an unsupported or incomplete terminal control sequence.",
  input_failed: "Hidden input could not be read safely.",
  input_cleanup_failed: "Terminal cleanup failed. Restore the terminal before retrying.",
  identity_validation_failed: "Correct the listed identity field rules. No values are displayed.",
  password_confirmation_mismatch: "Password confirmation failed: passwords do not match.",
  operator_confirmation_mismatch: "Final operator confirmation did not match the required phrase.",
  precondition_failed: "Database preconditions failed. Check connectivity, privileges and foundation state.",
  super_admin_role_missing: "The canonical system SUPER_ADMIN role is missing or invalid.",
  super_admin_already_exists: "A SUPER_ADMIN application profile already exists. Automatic recovery is prohibited.",
  username_already_exists: "The requested application username is already in use. Its value is suppressed.",
  admin_api_authentication_failed: "The Supabase Admin API verification request failed. Check the server-only key, target project, privileges and connectivity.",
  auth_identity_creation_failed: "Auth identity creation did not complete or could not be confirmed. Provider details are suppressed.",
  application_profile_creation_failed: "Application profile/audit creation failed. Database details are suppressed.",
  database_commit_unconfirmed: "Application transaction commit could not be confirmed.",
  auth_identity_activation_failed: "The profile transaction committed, but Auth activation could not be confirmed. Do not retry bootstrap blindly.",
  database_rollback_unconfirmed: "Transaction rollback could not be confirmed. Operator reconciliation is required.",
  connection_cleanup_failed: "Database connection cleanup failed. Review the preceding stage and provisioning state.",
} as const;
export type BootstrapFailureCode = keyof typeof failureReasons;
export type IdentityField = "email" | "username" | "fullName" | "password";

const identityReasons = {
  invalid_email: { field: "email", reason: "Enter a valid email address; maximum 254 characters." },
  email_has_surrounding_whitespace: { field: "email", reason: "Email must not have surrounding whitespace." },
  email_too_long: { field: "email", reason: "Email must be at most 254 characters." },
  invalid_username_format: { field: "username", reason: "Username must match ^[a-z0-9][a-z0-9._-]{2,63}$: 3–64 lowercase ASCII characters, starting with a letter or digit; remaining characters may include dots, underscores and hyphens. No spaces or automatic lowercasing." },
  full_name_empty: { field: "fullName", reason: "Full name must not be empty after trimming surrounding whitespace." },
  full_name_too_long: { field: "fullName", reason: "Full name must be at most 200 characters after trimming." },
  invalid_full_name: { field: "fullName", reason: "Full name must be text. Unicode names are supported." },
  password_too_short: { field: "password", reason: "Password must contain at least 16 characters." },
  password_too_long: { field: "password", reason: "Password must contain at most 128 characters." },
  invalid_password: { field: "password", reason: "Password must be text and is never trimmed or normalized." },
} as const satisfies Record<string, { field: IdentityField; reason: string }>;
export type IdentityFailureCode = keyof typeof identityReasons;
export type IdentityDiagnostic = { field: IdentityField; code: IdentityFailureCode };

const stages = new Set<BootstrapStage>([
  "configuration_validation", "identity_input_validation", "password_confirmation",
  "operator_confirmation", "database_preconditions", "supabase_admin_authentication",
  "auth_identity_creation", "application_profile_creation", "database_commit",
  "auth_identity_activation", "rollback_cleanup",
]);

export class BootstrapFailure extends Error {
  public readonly stage: BootstrapStage;
  public readonly code: BootstrapFailureCode;
  public readonly diagnostics: readonly IdentityDiagnostic[];

  constructor(
    public readonly recoveryRequired: boolean,
    stage: BootstrapStage = "database_preconditions",
    code: BootstrapFailureCode = "precondition_failed",
    diagnostics: readonly IdentityDiagnostic[] = [],
    public readonly cleanupFailed = false,
  ) {
    // Even malformed/forged diagnostic objects cannot reflect raw input or
    // third-party messages. Output is reconstructed from fixed allowlists.
    const safeStage = stages.has(stage) ? stage : "configuration_validation";
    const safeCode = Object.hasOwn(failureReasons, code) ? code : "configuration_invalid";
    const safeIssues = diagnostics.filter((issue) => issue &&
      Object.hasOwn(identityReasons, issue.code) && identityReasons[issue.code].field === issue.field)
      .map(({ field, code: reasonCode }) => ({ field, code: reasonCode }));
    const details = safeIssues.map((issue) =>
      `${issue.field}: ${issue.code}. ${identityReasons[issue.code].reason}`);
    super([
      `Bootstrap failed [${safeStage}/${safeCode}]. ${failureReasons[safeCode]}`,
      ...details,
      recoveryRequired
        ? "Identity creation was attempted or completed. A banned Auth identity and/or application profile may remain. Reconcile privately before any retry; no automatic deletion was performed."
        : "No Auth identity creation was attempted by this workflow.",
      ...(cleanupFailed ? ["Additional failure [rollback_cleanup/connection_cleanup_failed]. Connection cleanup could not be confirmed."] : []),
    ].join("\n"));
    this.name = "BootstrapFailure";
    this.stage = safeStage;
    this.code = safeCode;
    this.diagnostics = safeIssues;
  }
}

export function sanitizeBootstrapFailure(error: unknown, recoveryRequired: boolean, stage: BootstrapStage) {
  if (error instanceof BootstrapFailure) {
    return new BootstrapFailure(recoveryRequired || error.recoveryRequired, error.stage,
      error.code, error.diagnostics, error.cleanupFailed);
  }
  const code: BootstrapFailureCode = stage === "supabase_admin_authentication" ? "admin_api_authentication_failed"
    : stage === "auth_identity_creation" ? "auth_identity_creation_failed"
    : stage === "application_profile_creation" ? "application_profile_creation_failed"
    : stage === "database_commit" ? "database_commit_unconfirmed"
    : stage === "auth_identity_activation" ? "auth_identity_activation_failed"
    : stage === "rollback_cleanup" ? "database_rollback_unconfirmed"
    : stage === "database_preconditions" ? "precondition_failed" : "configuration_invalid";
  return new BootstrapFailure(recoveryRequired, stage, code);
}

export function withCleanupFailure(failure: BootstrapFailure) {
  return new BootstrapFailure(failure.recoveryRequired, failure.stage, failure.code, failure.diagnostics, true);
}
