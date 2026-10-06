import { pgSchema, uuid } from "drizzle-orm/pg-core";

// Reference ONLY. Supabase owns this table. Never export through schema/index.ts
// or include this file in drizzle-kit schema globs; never migrate auth.users.
export const authUsers = pgSchema("auth").table("users", {
  id: uuid("id").primaryKey(),
});
