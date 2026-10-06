import "server-only";
import { sql } from "drizzle-orm";
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_KEYS,
  SYSTEM_ROLES,
} from "./catalog";
import type { Database } from "./connection";
import { permissions, rolePermissions, roles } from "./schema";

export async function seedFoundation(db: Database) {
  return db.transaction(async (transaction) => {
    // Serializes concurrent seeds; released automatically at transaction end.
    await transaction.execute(sql`SELECT pg_advisory_xact_lock(194805, 4)`);
    const insertedRoles = await transaction
      .insert(roles)
      .values(SYSTEM_ROLES.map((role) => ({ ...role, isSystem: true })))
      .onConflictDoNothing({ target: roles.key })
      .returning({ id: roles.id, key: roles.key });
    await transaction
      .insert(permissions)
      .values(
        PERMISSION_KEYS.map((key) => ({
          key,
          description: `Allows ${key}. Program scope and authorization checks still apply.`,
        })),
      )
      .onConflictDoNothing({ target: permissions.key });
    const permissionRows = await transaction
      .select({ id: permissions.id, key: permissions.key })
      .from(permissions);
    const permissionIds = new Map(
      permissionRows.map((permission) => [permission.key, permission.id]),
    );
    let grantsCreated = 0;
    for (const role of insertedRoles) {
      const definition = SYSTEM_ROLES.find((item) => item.key === role.key);
      if (!definition) throw new Error("Unexpected bootstrap role.");
      const grants = DEFAULT_ROLE_PERMISSIONS[definition.key].map((key) => {
        const permissionId = permissionIds.get(key);
        if (!permissionId)
          throw new Error("Missing bootstrap permission definition.");
        return { roleId: role.id, permissionId };
      });
      if (grants.length) {
        const inserted = await transaction
          .insert(rolePermissions)
          .values(grants)
          .onConflictDoNothing()
          .returning({ roleId: rolePermissions.roleId });
        grantsCreated += inserted.length;
      }
    }
    // Existing labels/grants are not overwritten; removed access stays removed.
    // New permissions require a reviewed grant migration for existing roles.
    return { rolesCreated: insertedRoles.length, grantsCreated };
  });
}
