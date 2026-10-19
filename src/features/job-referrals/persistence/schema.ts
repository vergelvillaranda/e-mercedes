import { sql } from "drizzle-orm";
import { check, date, index, integer, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { appSchema, timestamps } from "@/db/schema/common";
import { profiles } from "@/db/schema/profiles";
import { jobSeekers } from "@/features/job-seekers/persistence/schema";
import { JOB_REFERRALS_STATUSES } from "../demo-records";

// CANDIDATE ONLY: not exported by the active DB schema or migration journal.
// Applicant Name/status requiredness and limits remain provisional engineering rules.
export const jobReferralStatus = appSchema.enum("job_referrals_status", JOB_REFERRALS_STATUSES);
export const jobReferrals = appSchema.table("job_referrals", {
  // Independent referral identity. Applicant names are never foreign keys.
  id: uuid("id").defaultRandom().primaryKey(),
  submissionId: uuid("submission_id").notNull(),
  applicantName: varchar("applicant_name", { length: 240 }).notNull(),
  employer: varchar("employer", { length: 240 }),
  dateIssued: date("date_issued", { mode: "string" }),
  position: varchar("position", { length: 240 }),
  status: jobReferralStatus("status").notNull(),
  // Technical proposal only; neither a mandatory registration nor a person match.
  jobSeekerId: uuid("job_seeker_id").references(() => jobSeekers.id, { onDelete: "restrict" }),
  version: integer("version").default(1).notNull(),
  createdBy: uuid("created_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  updatedBy: uuid("updated_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  ...timestamps(),
}, table => [
  unique("job_referrals_submission_unique").on(table.submissionId),
  check("job_referrals_applicant_name_nonempty", sql`btrim(${table.applicantName}) <> ''`),
  check("job_referrals_date_issued_check", sql`${table.dateIssued} >= DATE '0001-01-01' AND ${table.dateIssued} <= DATE '9999-12-31'`),
  check("job_referrals_version_check", sql`${table.version} > 0`),
  index("job_referrals_created_id_idx").on(table.createdAt, table.id),
  index("job_referrals_status_created_id_idx").on(table.status, table.createdAt, table.id),
  index("job_referrals_job_seeker_idx").on(table.jobSeekerId),
]);
export type JobReferralApplication = typeof jobReferrals.$inferSelect;
