import { sql } from "drizzle-orm";
import { check, date, index, integer, unique, uuid, varchar, timestamp } from "drizzle-orm/pg-core";
import { appSchema, timestamps } from "@/db/schema/common";
import { profiles } from "@/db/schema/profiles";

// Candidate schema; activation remains separate from the foundation journal.
export const cdspActivities = appSchema.table("cdsp_activities", {
  id: uuid("id").defaultRandom().primaryKey(),
  submissionId: uuid("submission_id").notNull(),
  recordNumber: integer("record_number").notNull(),
  activityDate: date("activity_date", { mode: "string" }).notNull(),
  school: varchar("school", { length: 240 }).notNull(),
  participants: varchar("participants", { length: 120 }),
  version: integer("version").default(1).notNull(),
  createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "restrict" }),
  updatedBy: uuid("updated_by").references(() => profiles.id, { onDelete: "restrict" }),
  deletedAt: timestamp("deleted_at", { withTimezone: true, mode: "date" }),
  deletedBy: uuid("deleted_by").references(() => profiles.id, { onDelete: "restrict" }),
  ...timestamps(),
}, table => [
  unique("cdsp_submission_unique").on(table.submissionId),
  unique("cdsp_record_number_unique").on(table.recordNumber),
  check("cdsp_school_nonempty", sql`btrim(${table.school}) <> ''`),
  check("cdsp_record_number_check", sql`${table.recordNumber} > 0`),
  check("cdsp_activity_date_check", sql`${table.activityDate} >= DATE '0001-01-01' AND ${table.activityDate} <= DATE '9999-12-31'`),
  check("cdsp_version_check", sql`${table.version} > 0`),
  check("cdsp_deleted_actor_check", sql`(${table.deletedAt} IS NULL) = (${table.deletedBy} IS NULL)`),
  index("cdsp_active_date_idx").on(table.activityDate, table.recordNumber).where(sql`${table.deletedAt} IS NULL`),
  index("cdsp_deleted_date_idx").on(table.deletedAt, table.recordNumber).where(sql`${table.deletedAt} IS NOT NULL`),
]);
export type CdspActivity = typeof cdspActivities.$inferSelect;
