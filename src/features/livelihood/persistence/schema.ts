import { sql } from "drizzle-orm";
import { check, date, index, integer, numeric, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { appSchema, timestamps } from "@/db/schema/common";
import { profiles } from "@/db/schema/profiles";
import { LIVELIHOOD_STATUSES } from "../demo-records";

// CANDIDATE ONLY: not exported by the active DB schema or migration journal.
// Applicant Name/status requiredness and limits remain provisional engineering rules.
export const livelihoodStatus = appSchema.enum("livelihood_status", LIVELIHOOD_STATUSES);
export const livelihoodApplications = appSchema.table("livelihood_applications", {
  id: uuid("id").defaultRandom().primaryKey(),
  submissionId: uuid("submission_id").notNull(),
  applicantName: varchar("applicant_name", { length: 240 }).notNull(),
  projectType: varchar("project_type", { length: 240 }),
  dateFiled: date("date_filed", { mode: "string" }),
  // No numeric(p,s) typmod: reject excess scale, never silently round input.
  assistanceAmount: numeric("assistance_amount"),
  status: livelihoodStatus("status").notNull(),
  version: integer("version").default(1).notNull(),
  createdBy: uuid("created_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  updatedBy: uuid("updated_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  ...timestamps(),
}, table => [
  unique("livelihood_submission_unique").on(table.submissionId),
  check("livelihood_applicant_name_nonempty", sql`btrim(${table.applicantName}) <> ''`),
  check("livelihood_assistance_amount_check", sql`${table.assistanceAmount} >= 0 AND ${table.assistanceAmount} <= 999999999999.99 AND scale(${table.assistanceAmount}) <= 2`),
  check("livelihood_date_filed_check", sql`${table.dateFiled} >= DATE '0001-01-01' AND ${table.dateFiled} <= DATE '9999-12-31'`),
  check("livelihood_version_check", sql`${table.version} > 0`),
  index("livelihood_created_id_idx").on(table.createdAt, table.id),
  index("livelihood_status_created_id_idx").on(table.status, table.createdAt, table.id),
]);
export type LivelihoodApplication = typeof livelihoodApplications.$inferSelect;
