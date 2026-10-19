import { sql } from "drizzle-orm";
import { check, index, integer, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { appSchema, timestamps } from "@/db/schema/common";
import { profiles } from "@/db/schema/profiles";
import { TESDA_STATUSES } from "../demo-records";

// CANDIDATE ONLY: not exported by the active DB schema or migration journal.
// Trainee Name/status requiredness and limits remain provisional engineering rules.
export const tesdaStatus = appSchema.enum("tesda_status", TESDA_STATUSES);
export const tesdaApplications = appSchema.table("tesda_applications", {
  id: uuid("id").defaultRandom().primaryKey(),
  submissionId: uuid("submission_id").notNull(),
  traineeName: varchar("trainee_name", { length: 240 }).notNull(),
  course: varchar("course", { length: 240 }),
  trainingProvider: varchar("training_provider", { length: 240 }),
  schedule: varchar("schedule", { length: 240 }),
  status: tesdaStatus("status").notNull(),
  version: integer("version").default(1).notNull(),
  createdBy: uuid("created_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  updatedBy: uuid("updated_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  ...timestamps(),
}, table => [
  unique("tesda_submission_unique").on(table.submissionId),
  check("tesda_trainee_name_nonempty", sql`btrim(${table.traineeName}) <> ''`),
  check("tesda_version_check", sql`${table.version} > 0`),
  index("tesda_created_id_idx").on(table.createdAt, table.id),
  index("tesda_status_created_id_idx").on(table.status, table.createdAt, table.id),
]);
export type TesdaApplication = typeof tesdaApplications.$inferSelect;
