import { sql } from "drizzle-orm";
import { check, date, index, integer, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { appSchema, timestamps } from "@/db/schema/common";
import { profiles } from "@/db/schema/profiles";
import { JOB_SEEKERS_STATUSES } from "../demo-records";

// CANDIDATE ONLY: not exported by the active DB schema or migration journal.
// Full Name/status requiredness and limits remain provisional engineering rules.
export const jobSeekerStatus = appSchema.enum("job_seekers_status", JOB_SEEKERS_STATUSES);
export const jobSeekers = appSchema.table("job_seekers", {
  // Stable record key for a future optional referral FK, not a person-match key.
  // No referral table, link requiredness or automatic status change is defined.
  id: uuid("id").defaultRandom().primaryKey(),
  submissionId: uuid("submission_id").notNull(),
  fullName: varchar("full_name", { length: 240 }).notNull(),
  skillField: varchar("skill_field", { length: 240 }),
  dateRegistered: date("date_registered", { mode: "string" }),
  contact: varchar("contact", { length: 80 }),
  status: jobSeekerStatus("status").notNull(),
  version: integer("version").default(1).notNull(),
  createdBy: uuid("created_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  updatedBy: uuid("updated_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  ...timestamps(),
}, table => [
  unique("job_seekers_submission_unique").on(table.submissionId),
  check("job_seekers_full_name_nonempty", sql`btrim(${table.fullName}) <> ''`),
  check("job_seekers_date_registered_check", sql`${table.dateRegistered} >= DATE '0001-01-01' AND ${table.dateRegistered} <= DATE '9999-12-31'`),
  check("job_seekers_version_check", sql`${table.version} > 0`),
  index("job_seekers_created_id_idx").on(table.createdAt, table.id),
  index("job_seekers_status_created_id_idx").on(table.status, table.createdAt, table.id),
]);
export type JobSeekerApplication = typeof jobSeekers.$inferSelect;
