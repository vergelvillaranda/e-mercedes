import type { PermissionKey } from "@/db/catalog";

// Vercel previews and Production both run production builds. Development keeps
// the unfinished modules available without enabling them in a release.
export function isTupadOnlyRelease() {
  return process.env.NODE_ENV === "production";
}

const releaseRoutes = new Set([
  "/", "/login", "/access-denied", "/dashboard", "/search", "/search/query",
  "/reports", "/reports/preview", "/reports/export", "/programs/tupad",
  "/programs/tupad/beneficiaries", "/programs/tupad/applicants",
]);

export function isReleaseRouteEnabled(pathname: string) {
  return !isTupadOnlyRelease() || releaseRoutes.has(pathname.replace(/\/+$/, "") || "/");
}

export function isReleasePermissionEnabled(permission: PermissionKey) {
  return !isTupadOnlyRelease() || permission.startsWith("tupad.") ||
    ["dashboard.view", "search.use", "reports.view", "reports.generate", "reports.export"].includes(permission);
}
