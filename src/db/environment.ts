// Pure validation shared with CLI tooling. Reads no process.env at import time.
// Only server/CLI entry points may supply secret environment values.
export class DatabaseConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigurationError";
  }
}

export function readDatabaseEnvironment(
  environment: Record<string, string | undefined>,
  purpose: "runtime" | "administration" = "runtime",
) {
  const variable =
    purpose === "runtime" ? "DATABASE_URL" : "DATABASE_MIGRATION_URL";
  const connectionUrl = environment[variable]?.trim();
  if (!connectionUrl) {
    throw new DatabaseConfigurationError(
      `${variable} is required for database ${purpose}. Configure it in the server environment; never use NEXT_PUBLIC_.`,
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(connectionUrl);
    if (
      !["postgres:", "postgresql:"].includes(parsed.protocol) ||
      !parsed.hostname ||
      !parsed.username ||
      parsed.pathname.length <= 1
    )
      throw new Error();
    decodeURIComponent(parsed.username);
    decodeURIComponent(parsed.password);
    decodeURIComponent(parsed.pathname.slice(1));
  } catch {
    // Do not include the URL or the original parsing error (may contain secrets).
    throw new DatabaseConfigurationError(
      `${variable} must be a valid PostgreSQL connection URL with a user, host and database.`,
    );
  }
  const mode = parsed.searchParams.get("sslmode");
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
  const disableTls =
    mode === "disable" && local && environment.NODE_ENV !== "production";
  if (mode && mode !== "verify-full" && !disableTls) {
    throw new DatabaseConfigurationError(
      `${variable}: use sslmode=verify-full (default), or sslmode=disable only for a non-production loopback database.`,
    );
  }
  // Other URL options would be lost by Studio's discrete credential config.
  if ([...parsed.searchParams.keys()].some((key) => key !== "sslmode")) {
    throw new DatabaseConfigurationError(
      `${variable}: only sslmode is supported as a URL option. Configure the CA using DATABASE_SSL_CA.`,
    );
  }
  const ca = environment.DATABASE_SSL_CA?.trim();
  return {
    connectionUrl,
    ssl: disableTls
      ? (false as const)
      : { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
    credentials: {
      host: parsed.hostname.replace(/^\[|\]$/g, ""),
      port: parsed.port ? Number(parsed.port) : 5432,
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: decodeURIComponent(parsed.pathname.slice(1)),
    },
  };
}
