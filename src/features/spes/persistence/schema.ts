import { sql } from "drizzle-orm";
import { check, index, integer, numeric, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { appSchema, timestamps } from "@/db/schema/common";
import { profiles } from "@/db/schema/profiles";
import { SPES_STATUSES } from "../demo-records";

// CANDIDATE ONLY: not exported by the active DB schema or migration journal.
// Student Name/status requiredness and limits remain provisional engineering rules.
export const spesStatus = appSchema.enum("spes_status", SPES_STATUSES);
export const spesApplications = appSchema.table("spes_applications", {
  id: uuid("id").defaultRandom().primaryKey(),
  submissionId: uuid("submission_id").notNull(),
  studentName: varchar("student_name", { length: 240 }).notNull(),
  school: varchar("school", { length: 240 }),
  assignedEmployer: varchar("assigned_employer", { length: 240 }),
  // No numeric(p,s) typmod: reject excess scale, never silently round input.
  allowance: numeric("allowance"),
  applicationStatus: spesStatus("application_status").notNull(),
  version: integer("version").default(1).notNull(),
  createdBy: uuid("created_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  updatedBy: uuid("updated_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  ...timestamps(),
}, table => [
  unique("spes_submission_unique").on(table.submissionId),
  check("spes_student_name_nonempty", sql`btrim(${table.studentName}) <> ''`),
  check("spes_allowance_check", sql`${table.allowance} >= 0 AND ${table.allowance} <= 999999999999.99 AND scale(${table.allowance}) <= 2`),
  check("spes_version_check", sql`${table.version} > 0`),
  index("spes_created_id_idx").on(table.createdAt, table.id),
  index("spes_status_created_id_idx").on(table.applicationStatus, table.createdAt, table.id),
]);
export type SpesApplication = typeof spesApplications.$inferSelect;
