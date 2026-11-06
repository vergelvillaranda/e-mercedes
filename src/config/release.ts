import type { PermissionKey } from "@/db/catalog";

// Runtime exposes only database-backed modules. Demo components remain test fixtures.
export function isTupadOnlyRelease() {
  return true;
}

export function isSpesEnabled(environment:Record<string,string|undefined>=process.env) {
  const namespace=environment.APP_DATABASE_SCHEMA??"app";
  // Shared-schema activation requires an explicit, separately approved flag.
  if(namespace==="app")return environment.SPES_ENABLED==="true";
  return namespace==="app_staging"&&environment.NODE_ENV==="development"&&environment.VERCEL_ENV!=="production"&&environment.SPES_STAGING_ENABLED==="true";
}
// Retain existing callers while supporting the approved shared-schema release.
export const isSpesStagingEnabled=isSpesEnabled;

export function isTupadHistoricalViewEnabled() {
  return process.env.NODE_ENV === "development" && process.env.APP_DATABASE_SCHEMA === "app_staging" && Boolean(process.env.TUPAD_HISTORICAL_READ_DATABASE_URL);
}

const releaseRoutes = new Set([
  "/", "/login", "/access-denied", "/dashboard", "/search", "/search/query",
  "/reports", "/reports/preview", "/reports/export", "/programs/tupad",
  "/programs/tupad/beneficiaries", "/programs/tupad/applicants",
]);

export function isReleaseRouteEnabled(pathname: string) {
  if (pathname.replace(/\/+$/, "") === "/programs/tupad/historical") return isTupadHistoricalViewEnabled();
  if (isSpesStagingEnabled() && ["/programs/spes", "/programs/spes/applicants", "/programs/spes/beneficiaries"].includes(pathname.replace(/\/+$/, ""))) return true;
  return !isTupadOnlyRelease() || releaseRoutes.has(pathname.replace(/\/+$/, "") || "/");
}

export function isReleasePermissionEnabled(permission: PermissionKey) {
  if (isSpesStagingEnabled() && permission.startsWith("spes.")) return true;
  return !isTupadOnlyRelease() || permission.startsWith("tupad.") ||
    ["dashboard.view", "search.use", "reports.view", "reports.generate", "reports.export"].includes(permission);
}
