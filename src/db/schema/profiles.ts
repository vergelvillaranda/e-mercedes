import { sql } from "drizzle-orm";
import {
  check,
  index,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { authUsers } from "../auth-identity";
import { accountStatus, appSchema, timestamps } from "./common";
import { positions } from "./positions";
import { roles } from "./roles";

export const profiles = appSchema.table(
  "profiles",
  {
    // No random default: this MUST be the existing Supabase Auth identity UUID.
    id: uuid("id")
      .primaryKey()
      .references(() => authUsers.id, { onDelete: "restrict" }),
    fullName: text("full_name").notNull(),
    username: varchar("username", { length: 64 })
      .notNull()
      .unique("profiles_username_unique"),
    positionId: uuid("position_id").references(() => positions.id, {
      onDelete: "restrict",
    }),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "restrict" }),
    accountStatus: accountStatus("account_status")
      .default("DISABLED")
      .notNull(),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    check(
      "profiles_username_canonical",
      sql`${table.username} ~ '^[a-z0-9][a-z0-9._-]{2,63}$'`,
    ),
    check("profiles_full_name_nonempty", sql`btrim(${table.fullName}) <> ''`),
    index("profiles_role_id_idx").on(table.roleId),
    index("profiles_position_id_idx").on(table.positionId),
  ],
);
