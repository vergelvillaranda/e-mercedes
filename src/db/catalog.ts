// Definitions only, not an authorization service. Prompt 06 must enforce scope.
export const SYSTEM_ROLES = [
  {
    key: "SUPER_ADMIN",
    name: "Super Admin",
    description: "Reserved security and system administration.",
  },
  {
    key: "ADMIN",
    name: "Admin",
    description:
      "Office operations and reporting; no reserved security powers.",
  },
  {
    key: "STAFF",
    name: "Staff",
    description: "Operations within assigned programs.",
  },
  {
    key: "ENCODER",
    name: "Encoder",
    description: "Data entry within assigned programs.",
  },
  {
    key: "VIEWER",
    name: "Viewer",
    description: "Read-only access within assigned programs.",
  },
] as const;
export type SystemRoleKey = (typeof SYSTEM_ROLES)[number]["key"];

export const PROGRAM_KEYS = [
  "JOB_FAIRS",
  "TUPAD",
  "SPES",
  "LIVELIHOOD",
  "OFW",
  "TESDA",
  "JOB_SEEKERS",
  "JOB_REFERRALS",
  "CDSP",
  "GIP",
  "ARTA",
] as const;
export type ProgramKey = (typeof PROGRAM_KEYS)[number];

export const PERMISSION_KEYS = [
  "job_fairs.create", "job_fairs.view", "job_fairs.export", "job_fairs.import", "job_fairs.update", "job_fairs.archive", "job_fairs.restore",
  "dashboard.view",
  "search.use",
  "calendar.view",
  "calendar.manage",
  "tupad.view",
  "tupad.create",
  "tupad.update",
  "tupad.archive",
  "tupad.restore",
  "tupad.export",
  "tupad.import",
  "spes.view",
  "spes.create",
  "spes.update",
  "spes.archive",
  "spes.restore",
  "spes.export",
  "spes.import",
  "livelihood.view",
  "livelihood.create",
  "livelihood.update",
  "livelihood.archive",
  "livelihood.restore",
  "ofw.view",
  "ofw.create",
  "ofw.update",
  "ofw.archive",
  "ofw.restore",
  "tesda.view",
  "tesda.create",
  "tesda.update",
  "tesda.archive",
  "tesda.restore",
  "job_seekers.view",
  "job_seekers.create",
  "job_seekers.update",
  "job_seekers.archive",
  "job_referrals.view",
  "job_referrals.create",
  "job_referrals.update",
  "job_referrals.archive",
  "cdsp.view",
  "cdsp.create",
  "cdsp.update",
  "cdsp.archive",
  "cdsp.restore",
  "cdsp.export",
  "gip.view",
  "gip.create",
  "gip.update",
  "gip.archive",
  "arta.view",
  "arta.create",
  "arta.update",
  "arta.archive",
  "reports.view",
  "reports.generate",
  "reports.export",
  "users.view",
  "users.create",
  "users.update",
  "users.disable",
  "users.assign_role",
  "audit.view",
  "settings.view",
  "settings.manage",
] as const;
export type PermissionKey = (typeof PERMISSION_KEYS)[number];

const PROGRAM_RESOURCES: readonly string[] = PROGRAM_KEYS.map((key) =>
  key.toLowerCase(),
);
const programPermissions = (actions: readonly string[]) =>
  PERMISSION_KEYS.filter((key) => {
    const [resource, action] = key.split(".");
    return PROGRAM_RESOURCES.includes(resource) && actions.includes(action);
  });
const basicRead: readonly PermissionKey[] = [
  "dashboard.view",
  "search.use",
  "calendar.view",
];

// Bootstrap defaults only. Not reapplied to existing roles by the seed.
export const DEFAULT_ROLE_PERMISSIONS: Record<
  SystemRoleKey,
  readonly PermissionKey[]
> = {
  SUPER_ADMIN: PERMISSION_KEYS,
  ADMIN: [
    ...basicRead,
    ...programPermissions([
      "view",
      "create",
      "update",
      "archive",
      "restore",
      "export",
      "import",
    ]),
    "calendar.manage",
    "reports.view",
    "reports.generate",
    "reports.export",
    "users.view",
    "audit.view",
  ],
  STAFF: [
    ...basicRead,
    ...programPermissions(["view", "create", "update", "archive", "restore"]),
    "reports.view",
    "reports.generate",
  ],
  ENCODER: [...basicRead, ...programPermissions(["view", "create", "update"])],
  VIEWER: [...basicRead, ...programPermissions(["view"]), "reports.view"],
};

export const AUDIT_ACTIONS = [
  "LOGIN",
  "LOGOUT",
  "CREATE",
  "UPDATE",
  "ARCHIVE",
  "RESTORE",
  "IMPORT",
  "EXPORT",
  "USER_CREATE",
  "USER_UPDATE",
  "USER_DISABLE",
  "ROLE_CHANGE",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
