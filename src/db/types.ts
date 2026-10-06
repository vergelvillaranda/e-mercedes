import type {
  auditLogs,
  permissions,
  positions,
  profiles,
  rolePermissions,
  roles,
  userProgramAssignments,
} from "./schema";

// Server/repository types. UI must use explicitly minimized DTOs, not DB rows.
export type Profile = typeof profiles.$inferSelect;
export type NewProfile = typeof profiles.$inferInsert;
export type Role = typeof roles.$inferSelect;
export type NewRole = typeof roles.$inferInsert;
export type Permission = typeof permissions.$inferSelect;
export type NewPermission = typeof permissions.$inferInsert;
export type RolePermission = typeof rolePermissions.$inferSelect;
export type NewRolePermission = typeof rolePermissions.$inferInsert;
export type Position = typeof positions.$inferSelect;
export type NewPosition = typeof positions.$inferInsert;
export type UserProgramAssignment = typeof userProgramAssignments.$inferSelect;
export type NewUserProgramAssignment =
  typeof userProgramAssignments.$inferInsert;
export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;
