import { sql } from "drizzle-orm";
import { check, index, primaryKey, text, uuid } from "drizzle-orm/pg-core";
import { PROGRAM_KEYS, type ProgramKey } from "../catalog";
import { appSchema, createdAt } from "./common";
import { profiles } from "./profiles";

export const userProgramAssignments = appSchema.table(
  "user_program_assignments",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    programKey: text("program_key").$type<ProgramKey>().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({
      name: "user_program_assignments_pk",
      columns: [table.userId, table.programKey],
    }),
    // SQL literals from trusted source constants ONLY, never user input.
    check(
      "user_program_assignments_program_key",
      sql`${table.programKey} IN (${sql.raw(PROGRAM_KEYS.map((key) => `'${key}'`).join(", "))})`,
    ),
    index("user_program_assignments_program_user_idx").on(
      table.programKey,
      table.userId,
    ),
  ],
);
