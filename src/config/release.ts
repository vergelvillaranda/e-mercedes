import type { PermissionKey } from "@/db/catalog";

// Runtime exposes only database-backed modules. Demo components remain test fixtures.
export function isTupadOnlyRelease() {
  return true;
}

export function isSpesStagingEnabled() {
  return process.env.NODE_ENV === "development" && process.env.VERCEL_ENV !== "production" && process.env.APP_DATABASE_SCHEMA === "app_staging" && process.env.SPES_STAGING_ENABLED === "true";
}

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
