import { sql } from "drizzle-orm";
import { boolean,check,index,integer,jsonb,numeric,text,unique,uuid,varchar } from "drizzle-orm/pg-core";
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
  applicationStatus: spesStatus("application_status"),
  directory:text("directory").$type<"Applicants"|"Beneficiaries">().notNull().default("Applicants"),
  programYear:integer("program_year"),
  course:text("course"),yearLevel:text("year_level"),contact:text("contact"),gender:text("gender"),age:text("age"),address:text("address"),barangay:text("barangay"),
  parentsOccupation:text("parents_occupation"),parentsIncome:text("parents_income"),familyAbroad:text("family_abroad"),
  sourceFile:text("source_file"),sourceSha256:varchar("source_sha256",{length:64}),sourceSheet:text("source_sheet"),sourceRow:integer("source_row"),sourceNumber:text("source_number"),sourceData:jsonb("source_data"),
  needsReview:boolean("needs_review").notNull().default(false),isTest:boolean("is_test").notNull().default(false),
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
