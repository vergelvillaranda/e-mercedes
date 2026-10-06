import { sql } from "drizzle-orm";
import { boolean, check, text, uuid } from "drizzle-orm/pg-core";
import { appSchema, timestamps } from "./common";

// Controlled office-approved lookup, not an employee list or positions CMS.
export const positions = appSchema.table(
  "positions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    key: text("key").notNull().unique("positions_key_unique"),
    name: text("name").notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    ...timestamps(),
  },
  (table) => [
    check("positions_key_format", sql`${table.key} ~ '^[A-Z][A-Z0-9_]*$'`),
    check("positions_name_nonempty", sql`btrim(${table.name}) <> ''`),
  ],
);
