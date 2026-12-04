/** Only the two reviewed namespaces are supported. No caller-supplied SQL. */
export function readApplicationNamespace(environment: Record<string, string | undefined>) {
  const name = environment.APP_DATABASE_SCHEMA ?? "app";
  if (!["app", "app_staging"].includes(name) || (environment.VERCEL_ENV === "production" && name !== "app")) {
    throw new Error("Application database namespace is invalid for this deployment.");
  }
  return name as "app" | "app_staging";
}
export const applicationNamespace = readApplicationNamespace(process.env);
export const tupadRuntimeRole = applicationNamespace === "app_staging" ? "epeso_tupad_staging_runtime" : "epeso_tupad_runtime";
export const cdspRuntimeRole = applicationNamespace === "app_staging" ? "epeso_cdsp_staging_runtime" : "epeso_cdsp_runtime";
