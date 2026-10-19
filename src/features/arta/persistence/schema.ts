import { sql } from "drizzle-orm";
import { check, index, integer, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { appSchema, timestamps } from "@/db/schema/common";
import { profiles } from "@/db/schema/profiles";
import { ARTA_STATUSES } from "../demo-records";

// CANDIDATE ONLY: never exported by the active schema or migration journal.
// Requiredness and month representation are provisional, not office policy.
export const artaStatus = appSchema.enum("arta_status", ARTA_STATUSES);
export const artaRecords = appSchema.table("arta_records", {
  id: uuid("id").defaultRandom().primaryKey(),
  submissionId: uuid("submission_id").notNull(),
  serviceTransaction: varchar("service_transaction", { length: 240 }).notNull(),
  targetProcessingDays: integer("target_processing_days"),
  actualDays: integer("actual_days"),
  reportingMonth: varchar("reporting_month", { length: 7 }),
  status: artaStatus("status").notNull(),
  version: integer("version").default(1).notNull(),
  createdBy: uuid("created_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  updatedBy: uuid("updated_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  ...timestamps(),
}, table => [
  unique("arta_submission_unique").on(table.submissionId),
  check("arta_service_transaction_nonempty", sql`btrim(${table.serviceTransaction}) <> ''`),
  check("arta_target_processing_days_check", sql`${table.targetProcessingDays} >= 0`),
  check("arta_actual_days_check", sql`${table.actualDays} >= 0`),
  check("arta_reporting_month_check", sql`${table.reportingMonth} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' AND left(${table.reportingMonth},4) <> '0000'`),
  check("arta_version_check", sql`${table.version} > 0`),
  index("arta_created_id_idx").on(table.createdAt, table.id),
  index("arta_status_created_id_idx").on(table.status, table.createdAt, table.id),
]);
export type ArtaApplication = typeof artaRecords.$inferSelect;
