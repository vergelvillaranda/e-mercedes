import { sql } from "drizzle-orm";
import { check, index, primaryKey, text, uuid } from "drizzle-orm/pg-core";
import type { PermissionKey } from "../catalog";
import { appSchema, createdAt, timestamps } from "./common";
import { roles } from "./roles";

export const permissions = appSchema.table(
  "permissions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    key: text("key")
      .$type<PermissionKey>()
      .notNull()
      .unique("permissions_key_unique"),
    description: text("description").notNull(),
    ...timestamps(),
  },
  (table) => [
    check(
      "permissions_key_format",
      sql`${table.key} ~ '^[a-z][a-z0-9_]*[.][a-z][a-z0-9_]*$'`,
    ),
  ],
);

export const rolePermissions = appSchema.table(
  "role_permissions",
  {
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    permissionId: uuid("permission_id")
      .notNull()
      .references(() => permissions.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({
      name: "role_permissions_pk",
      columns: [table.roleId, table.permissionId],
    }),
    index("role_permissions_permission_id_idx").on(table.permissionId),
  ],
);
