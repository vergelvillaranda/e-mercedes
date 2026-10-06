import { sql } from "drizzle-orm";
import { boolean, check, text, uuid } from "drizzle-orm/pg-core";
import { appSchema, timestamps } from "./common";

export const roles = appSchema.table(
  "roles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    key: text("key").notNull().unique("roles_key_unique"),
    name: text("name").notNull(),
    description: text("description"),
    isSystem: boolean("is_system").default(false).notNull(),
    ...timestamps(),
  },
  (table) => [
    check("roles_key_format", sql`${table.key} ~ '^[A-Z][A-Z0-9_]*$'`),
    check("roles_name_nonempty", sql`btrim(${table.name}) <> ''`),
  ],
);
