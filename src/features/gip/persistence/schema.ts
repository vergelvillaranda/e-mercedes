import { sql } from "drizzle-orm";
import { check, date, index, integer, numeric, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { appSchema, timestamps } from "@/db/schema/common";
import { profiles } from "@/db/schema/profiles";
import { GIP_STATUSES } from "../demo-records";

// CANDIDATE ONLY: not exported by the active DB schema or migration journal.
// Intern Name/status requiredness and limits remain provisional engineering rules.
export const gipStatus = appSchema.enum("gip_status", GIP_STATUSES);
export const gipInternships = appSchema.table("gip_internships", {
  id: uuid("id").defaultRandom().primaryKey(),
  submissionId: uuid("submission_id").notNull(),
  internName: varchar("intern_name", { length: 240 }).notNull(),
  assignedOffice: varchar("assigned_office", { length: 240 }),
  startDate: date("start_date", { mode: "string" }),
  // No numeric(p,s) typmod: reject excess scale, never silently round input.
  monthlyAllowance: numeric("monthly_allowance"),
  status: gipStatus("status").notNull(),
  version: integer("version").default(1).notNull(),
  createdBy: uuid("created_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  updatedBy: uuid("updated_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  ...timestamps(),
}, table => [
  unique("gip_submission_unique").on(table.submissionId),
  check("gip_intern_name_nonempty", sql`btrim(${table.internName}) <> ''`),
  check("gip_monthly_allowance_check", sql`${table.monthlyAllowance} >= 0 AND ${table.monthlyAllowance} <= 999999999999.99 AND scale(${table.monthlyAllowance}) <= 2`),
  check("gip_start_date_check", sql`${table.startDate} >= DATE '0001-01-01' AND ${table.startDate} <= DATE '9999-12-31'`),
  check("gip_version_check", sql`${table.version} > 0`),
  index("gip_created_id_idx").on(table.createdAt, table.id),
  index("gip_status_created_id_idx").on(table.status, table.createdAt, table.id),
]);
export type GipApplication = typeof gipInternships.$inferSelect;
