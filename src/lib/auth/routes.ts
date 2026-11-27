import type { PermissionKey, ProgramKey } from "@/db/catalog";

export const protectedRoutes: Record<string, { permission: PermissionKey; program?: ProgramKey }> = {
  // Metadata for navigation only; sensitive Child Labor access is separately enforced.
  "/programs/child-labor": {permission:"dashboard.view"},
  "/programs/job-fairs": {permission:"job_fairs.view",program:"JOB_FAIRS"},
  "/dashboard": { permission: "dashboard.view" },
  "/search": { permission: "search.use" },
  "/calendar": { permission: "calendar.view" },
  "/programs/tupad": { permission: "tupad.view", program: "TUPAD" },
  "/programs/tupad/beneficiaries": { permission: "tupad.view", program: "TUPAD" },
  "/programs/tupad/applicants": { permission: "tupad.view", program: "TUPAD" },
  "/programs/tupad/historical": { permission: "tupad.view", program: "TUPAD" },
  "/programs/spes": { permission: "spes.view", program: "SPES" },
  "/programs/spes/beneficiaries": { permission: "spes.view", program: "SPES" },
  "/programs/spes/applicants": { permission: "spes.view", program: "SPES" },
  "/programs/livelihood": { permission: "livelihood.view", program: "LIVELIHOOD" },
  "/programs/ofw": { permission: "ofw.view", program: "OFW" },
  "/programs/tesda": { permission: "tesda.view", program: "TESDA" },
  "/job-seekers": { permission: "job_seekers.view", program: "JOB_SEEKERS" },
  "/job-referrals": { permission: "job_referrals.view", program: "JOB_REFERRALS" },
  "/cdsp": { permission: "cdsp.view", program: "CDSP" },
  "/gip": { permission: "gip.view", program: "GIP" },
  "/arta": { permission: "arta.view", program: "ARTA" },
  "/reports": { permission: "reports.view" },
  "/administration/users": { permission: "users.view" },
  "/administration/audit-logs": { permission: "audit.view" },
  "/administration/settings": { permission: "settings.view" },
};
