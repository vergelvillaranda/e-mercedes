import { sql } from "drizzle-orm";
import { check, index, integer, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { appSchema, timestamps } from "@/db/schema/common";
import { profiles } from "@/db/schema/profiles";
import { OFW_STATUSES } from "../demo-records";

// CANDIDATE ONLY: not exported by the active DB schema or migration journal.
// Applicant Name/status requiredness and limits remain provisional engineering rules.
export const ofwStatus = appSchema.enum("ofw_status", OFW_STATUSES);
export const ofwApplications = appSchema.table("ofw_applications", {
  id: uuid("id").defaultRandom().primaryKey(),
  submissionId: uuid("submission_id").notNull(),
  applicantName: varchar("applicant_name", { length: 240 }).notNull(),
  destinationCountry: varchar("destination_country", { length: 240 }),
  recruitmentAgency: varchar("recruitment_agency", { length: 240 }),
  contact: varchar("contact", { length: 80 }),
  status: ofwStatus("status").notNull(),
  version: integer("version").default(1).notNull(),
  createdBy: uuid("created_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  updatedBy: uuid("updated_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  ...timestamps(),
}, table => [
  unique("ofw_submission_unique").on(table.submissionId),
  check("ofw_applicant_name_nonempty", sql`btrim(${table.applicantName}) <> ''`),
  check("ofw_version_check", sql`${table.version} > 0`),
  index("ofw_created_id_idx").on(table.createdAt, table.id),
  index("ofw_status_created_id_idx").on(table.status, table.createdAt, table.id),
]);
export type OfwApplication = typeof ofwApplications.$inferSelect;
