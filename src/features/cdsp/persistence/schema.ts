import { sql } from "drizzle-orm";
import { check, date, index, integer, numeric, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { appSchema, timestamps } from "@/db/schema/common";
import { profiles } from "@/db/schema/profiles";
import { CDSP_STATUSES } from "../demo-records";

// CANDIDATE ONLY: not exported by the active DB schema or migration journal.
// Beneficiary/Group/status requiredness and limits remain provisional engineering rules.
export const cdspStatus = appSchema.enum("cdsp_status", CDSP_STATUSES);
export const cdspActivities = appSchema.table("cdsp_activities", {
  id: uuid("id").defaultRandom().primaryKey(),
  submissionId: uuid("submission_id").notNull(),
  beneficiaryGroup: varchar("beneficiary_group", { length: 240 }).notNull(),
  activity: varchar("activity", { length: 240 }),
  activityDate: date("activity_date", { mode: "string" }),
  // No numeric(p,s) typmod: reject excess scale, never silently round input.
  budget: numeric("budget"),
  status: cdspStatus("status").notNull(),
  version: integer("version").default(1).notNull(),
  createdBy: uuid("created_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  updatedBy: uuid("updated_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  ...timestamps(),
}, table => [
  unique("cdsp_submission_unique").on(table.submissionId),
  check("cdsp_beneficiary_group_nonempty", sql`btrim(${table.beneficiaryGroup}) <> ''`),
  check("cdsp_budget_check", sql`${table.budget} >= 0 AND ${table.budget} <= 999999999999.99 AND scale(${table.budget}) <= 2`),
  check("cdsp_activity_date_check", sql`${table.activityDate} >= DATE '0001-01-01' AND ${table.activityDate} <= DATE '9999-12-31'`),
  check("cdsp_version_check", sql`${table.version} > 0`),
  index("cdsp_created_id_idx").on(table.createdAt, table.id),
  index("cdsp_status_created_id_idx").on(table.status, table.createdAt, table.id),
]);
export type CdspApplication = typeof cdspActivities.$inferSelect;
