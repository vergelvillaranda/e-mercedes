import { pgSchema, timestamp } from "drizzle-orm/pg-core";

import { applicationNamespace } from "../namespace";

export const appSchema = pgSchema(applicationNamespace);
export const accountStatus = appSchema.enum("account_status", [
  "ACTIVE",
  "DISABLED",
]);
export const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).defaultNow().notNull();
export const timestamps = () => ({
  createdAt: createdAt(),
  // Maintained by the database trigger, not just an ORM update hook.
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
