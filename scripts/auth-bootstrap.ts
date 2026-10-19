import "server-only";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { eq, sql } from "drizzle-orm";
import { createDatabaseConnection } from "../src/db/connection";
import { readDatabaseEnvironment } from "../src/db/environment";
import { auditLogs, profiles, roles } from "../src/db/schema";
import { readSupabaseEnvironment } from "../src/lib/supabase/environment";
import { safeAuthFetch } from "../src/lib/supabase/safe-fetch";
import { loadDatabaseEnvironment } from "./db-cli";
import { collectBootstrapIdentity, hiddenPrompt, type BootstrapPrompt } from "./bootstrap-input";
import { runBootstrap } from "./bootstrap-workflow";
import { BootstrapFailure, sanitizeBootstrapFailure, withCleanupFailure } from "./bootstrap-diagnostics";

async function main() {
  if (process.argv.length !== 2 || !process.stdin.isTTY || !process.stdout.isTTY) {
    throw new BootstrapFailure(false, "configuration_validation", "interactive_terminal_required");
  }
  let configuration;
  try {
    loadDatabaseEnvironment();
    configuration = readSupabaseEnvironment(process.env);
    const database = readDatabaseEnvironment(process.env, "administration");
    if (database.ssl === false || database.ssl.rejectUnauthorized !== true) throw new Error();
  } catch {
    throw new BootstrapFailure(false, "configuration_validation", "configuration_invalid");
  }
  console.info("One-time first-SUPER_ADMIN bootstrap. Administrative writes run only after explicit confirmation. Review the target database first. All input is hidden.");
  const prompt: BootstrapPrompt = (label, stage) => hiddenPrompt(label, process.stdin, process.stdout, stage);
  // Never read this key from .env.local, browser config, arguments or logs.
  const adminKey = await prompt("Supabase server-only secret API key (sb_secret_...)", "configuration_validation");
  if (!/^sb_secret_[A-Za-z0-9_-]{20,}$/.test(adminKey)) {
    throw new BootstrapFailure(false, "configuration_validation", "invalid_secret_key_type");
  }
  // Confirmation is requested only after successful field validation.
  const identity = await collectBootstrapIdentity(prompt);
  if (await prompt("Type CREATE FIRST SUPER ADMIN to confirm reviewed target", "operator_confirmation") !== "CREATE FIRST SUPER ADMIN") {
    throw new BootstrapFailure(false, "operator_confirmation", "operator_confirmation_mismatch");
  }

  let admin;
  let connection;
  try {
    admin = createClient(configuration.url, adminKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: safeAuthFetch },
    });
    connection = createDatabaseConnection("administration");
  } catch {
    throw new BootstrapFailure(false, "configuration_validation", "configuration_invalid");
  }
  const id = randomUUID();
  let failure: BootstrapFailure | undefined;
  try {
    await runBootstrap(identity, {
      provision: async (input, markCreationAttempt, setStage) => {
        let callbackFailed = false;
        let callbackFailure: unknown;
        try {
          await connection.db.transaction(async (tx) => {
            try {
              setStage("database_preconditions");
              await tx.execute(sql`select pg_advisory_xact_lock(794205, 5)`);
              const [role] = await tx.select().from(roles).where(eq(roles.key, "SUPER_ADMIN")).for("update");
              if (!role?.isSystem) throw new BootstrapFailure(false, "database_preconditions", "super_admin_role_missing");
              const existing = await tx.select({ id: profiles.id }).from(profiles).where(eq(profiles.roleId, role.id)).limit(1);
              if (existing.length) throw new BootstrapFailure(false, "database_preconditions", "super_admin_already_exists");
              const duplicateUsername = await tx.select({ id: profiles.id }).from(profiles).where(eq(profiles.username, input.username)).limit(1);
              if (duplicateUsername.length) throw new BootstrapFailure(false, "database_preconditions", "username_already_exists");

              // Read-only Admin authentication preflight. Returned identities
              // are not retained, printed or used as diagnostics.
              setStage("supabase_admin_authentication");
              const { error: verificationError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
              if (verificationError) throw new BootstrapFailure(false, "supabase_admin_authentication", "admin_api_authentication_failed");

              setStage("auth_identity_creation");
              markCreationAttempt(); // BEFORE request: a timeout can be ambiguous.
              const { data, error } = await admin.auth.admin.createUser({
                id, email: input.email, password: input.password,
                email_confirm: true, ban_duration: "876000h",
                app_metadata: { provisioning_source: "local_first_super_admin" },
              });
              if (error?.status === 401 || error?.status === 403) {
                throw new BootstrapFailure(false, "supabase_admin_authentication", "admin_api_authentication_failed");
              }
              if (error || data.user?.id !== id) throw new BootstrapFailure(false, "auth_identity_creation", "auth_identity_creation_failed");

              setStage("application_profile_creation");
              // Same Auth UUID; FK also prevents a cross-project profile.
              await tx.insert(profiles).values({ id, username: input.username, fullName: input.fullName,
                roleId: role.id, accountStatus: "ACTIVE" });
              await tx.insert(auditLogs).values({ actorKind: "SYSTEM", actorUserId: null, action: "USER_CREATE",
                entityType: "profiles", entityId: id, metadata: { source: "local_first_super_admin" } });
              setStage("database_commit");
            } catch (error) {
              callbackFailed = true;
              callbackFailure = error;
              throw error; // Driver must roll back; never swallow the error.
            }
          });
        } catch (error) {
          // Postgres.js normally rethrows the callback error after ROLLBACK.
          // A replacement error means rollback/connection state is uncertain.
          if (callbackFailed && error !== callbackFailure) {
            throw new BootstrapFailure(false, "rollback_cleanup", "database_rollback_unconfirmed");
          }
          throw error;
        }
      },
      enableAuthIdentity: async () => {
        // Reached only after profile + audit commit. Never activate after a
        // failed/ambiguous commit; no automatic deletion of retained records.
        const { data, error } = await admin.auth.admin.updateUserById(id, { ban_duration: "none" });
        if (error || data.user?.id !== id) throw new BootstrapFailure(true, "auth_identity_activation", "auth_identity_activation_failed");
      },
    });
  } catch (error) {
    failure = sanitizeBootstrapFailure(error, false, "database_preconditions");
  } finally {
    try { await connection.client.end({ timeout: 5 }); }
    catch {
      failure = failure ? withCleanupFailure(failure)
        : new BootstrapFailure(true, "rollback_cleanup", "connection_cleanup_failed");
    }
  }
  if (failure) throw failure;
  console.info("First SUPER_ADMIN bootstrap complete. Auth and application share one UUID. No credentials were printed.");
}

main().catch((error: unknown) => {
  console.error(sanitizeBootstrapFailure(error, false, "configuration_validation").message);
  process.exitCode = 1;
});
