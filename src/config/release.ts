import type { PermissionKey, ProgramKey } from "@/db/catalog";

// Operational modules remain database-backed; GIP may expose an authenticated setup notice only.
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
  "/programs/tupad/beneficiaries/export", "/programs/tupad/applicants/export",
  "/programs/livelihood", "/programs/tesda", "/cdsp", "/cdsp/export", "/arta",
]);
const demoProgramPermissionPrefixes = [
  "livelihood.", "tesda.", "cdsp.", "arta.",
];
const demoProgramKeys: readonly ProgramKey[] = [
  "LIVELIHOOD", "TESDA", "CDSP", "ARTA",
];

export function isGipNavigationEnabled(environment:Record<string,string|undefined>=process.env){return environment.GIP_NAVIGATION_ENABLED==='true';}

export function isReleaseRouteEnabled(pathname: string) {
  const cdspId = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
  if (new RegExp(`^/cdsp/${cdspId}(?:/participants(?:/new|/${cdspId}(?:/edit)?)?)?$`, "i").test(pathname)) {
    return true;
  }
  if(pathname.replace(/\/+$/, '')==='/gip')return isGipNavigationEnabled();
  if(pathname==='/programs/ofw'||pathname==='/programs/ofw/export')return process.env.OFW_REGISTRY_ENABLED==='true';
  if(pathname==='/programs/child-labor'||pathname==='/programs/child-labor/export')return process.env.CHILD_LABOR_ENABLED==='true';
  if(["/calendar","/calendar/export"].includes(pathname.replace(/\/+$/, "")))return isDashboardCalendarEnabled();
  if(pathname==='/programs/job-fairs'||pathname==='/programs/job-fairs/export')return isJobFairsEnabled();
  if(pathname==='/session-scope')return true;
  if (pathname.replace(/\/+$/, "") === "/programs/tupad/historical") return isTupadHistoricalViewEnabled();
  if (isSpesStagingEnabled() && ["/programs/spes", "/programs/spes/applicants", "/programs/spes/beneficiaries", "/programs/spes/applicants/export", "/programs/spes/beneficiaries/export"].includes(pathname.replace(/\/+$/, ""))) return true;
  return !isTupadOnlyRelease() || releaseRoutes.has(pathname.replace(/\/+$/, "") || "/");
}

export function isReleaseProgramEnabled(program: ProgramKey) {
  return !isTupadOnlyRelease() || program === "TUPAD" ||
    demoProgramKeys.includes(program) ||
    (program === "JOB_FAIRS" && isJobFairsEnabled()) ||
    (program === "SPES" && isSpesStagingEnabled()) ||
    (program === "GIP" && isGipNavigationEnabled());
}

export function isReleasePermissionEnabled(permission: PermissionKey) {
  // Navigation visibility is not authorization for records, exports or mutations.
  if(permission.startsWith('gip.'))return permission==='gip.view'&&isGipNavigationEnabled();
  if(permission.startsWith('ofw.'))return process.env.OFW_REGISTRY_ENABLED==='true';
  if(permission==="calendar.view"||permission==="calendar.manage")return isDashboardCalendarEnabled();
  if(permission.startsWith('job_fairs.'))return isJobFairsEnabled();
  if(demoProgramPermissionPrefixes.some((prefix)=>permission.startsWith(prefix)))return true;
  if (isSpesStagingEnabled() && permission.startsWith("spes.")) return true;
  return !isTupadOnlyRelease() || permission.startsWith("tupad.") ||
    ["dashboard.view", "search.use", "reports.view", "reports.generate", "reports.export"].includes(permission);
}

export function isJobFairsEnabled(){return process.env.JOB_FAIRS_ENABLED==='true';}

export function isDashboardCalendarEnabled(){return process.env.DASHBOARD_CALENDAR_ENABLED==='true';}
