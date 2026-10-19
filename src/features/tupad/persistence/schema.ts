import { sql } from "drizzle-orm";
import { check, date, index, integer, numeric, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { appSchema, timestamps } from "@/db/schema/common";
import { profiles } from "@/db/schema/profiles";
import { TUPAD_STATUSES } from "../demo-records";

// CANDIDATE ONLY: deliberately NOT exported by src/db/schema/index.ts or
// included in the active Drizzle journal. No application route uses this model.
export const tupadStatus = appSchema.enum("tupad_status", TUPAD_STATUSES);
export const tupadParticipations = appSchema.table("tupad_participations", {
  id: uuid("id").defaultRandom().primaryKey(),
  origin: varchar("origin", { length: 32 }).$type<"MANUAL" | "HISTORICAL_REGISTRY" | "HISTORICAL_PAYROLL">().notNull(),
  submissionId: uuid("submission_id"), // technical idempotency, not a beneficiary identifier
  tupadId: varchar("tupad_id", { length: 120 }), fullName: varchar("full_name", { length: 500 }),
  firstName: varchar("first_name", { length: 120 }), middleName: varchar("middle_name", { length: 120 }),
  lastName: varchar("last_name", { length: 120 }), extensionName: varchar("extension_name", { length: 120 }),
  sex: varchar("sex", { length: 120 }), birthdate: date("birthdate", { mode: "string" }), contact: varchar("contact", { length: 80 }),
  street: varchar("street", { length: 240 }), barangay: varchar("barangay", { length: 120 }),
  municipality: varchar("municipality", { length: 120 }), province: varchar("province", { length: 120 }),
  batchPeriod: varchar("batch_period", { length: 120 }), status: tupadStatus("status").notNull(),
  daysWorked: integer("days_worked"),
  // Unconstrained numeric + checks rejects excess scale rather than silently
  // rounding on assignment to numeric(14,2). Driver values remain strings.
  dailyWage: numeric("daily_wage"), totalAmount: numeric("total_amount"),
  sourceFile: varchar("source_file", { length: 240 }), sourceSheet: varchar("source_sheet", { length: 240 }),
  sourceRow: integer("source_row"), sourceArtifactSha256: varchar("source_artifact_sha256", { length: 64 }), importRunId: uuid("import_run_id"),
  version: integer("version").default(1).notNull(),
  createdBy: uuid("created_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  updatedBy: uuid("updated_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  ...timestamps(),
}, table => [
  unique("tupad_submission_unique").on(table.submissionId),
  unique("tupad_source_row_unique").on(table.sourceArtifactSha256, table.sourceSheet, table.sourceRow),
  check("tupad_origin_check", sql`${table.origin} IN ('MANUAL', 'HISTORICAL_REGISTRY', 'HISTORICAL_PAYROLL')`),
  check("tupad_provenance_check", sql`(${table.origin} = 'MANUAL' AND ${table.submissionId} IS NOT NULL AND num_nonnulls(${table.sourceFile}, ${table.sourceSheet}, ${table.sourceRow}, ${table.sourceArtifactSha256}, ${table.importRunId}) = 0) OR (${table.origin} <> 'MANUAL' AND ${table.submissionId} IS NULL AND ${table.sourceFile} IS NOT NULL AND btrim(${table.sourceFile}) <> '' AND ${table.sourceSheet} IS NOT NULL AND btrim(${table.sourceSheet}) <> '' AND ${table.sourceRow} > 0 AND ${table.sourceArtifactSha256} ~ '^[a-f0-9]{64}$' AND ${table.importRunId} IS NOT NULL AND ${table.sourceRow} IS NOT NULL AND ${table.sourceArtifactSha256} IS NOT NULL)`),
  check("tupad_days_check", sql`${table.daysWorked} BETWEEN 0 AND 999999`),
  check("tupad_daily_wage_check", sql`${table.dailyWage} >= 0 AND ${table.dailyWage} <= 999999999999.99 AND scale(${table.dailyWage}) <= 2`),
  check("tupad_total_amount_check", sql`${table.totalAmount} >= 0 AND ${table.totalAmount} <= 999999999999.99 AND scale(${table.totalAmount}) <= 2`),
  check("tupad_version_check", sql`${table.version} > 0`),
  check("tupad_registry_no_payroll", sql`${table.origin} <> 'HISTORICAL_REGISTRY' OR (${table.daysWorked} IS NULL AND ${table.dailyWage} IS NULL AND ${table.totalAmount} IS NULL)`),
  check("tupad_historical_status", sql`${table.origin} = 'MANUAL' OR ((${table.totalAmount} IS NULL AND ${table.status} = 'Pending') OR (${table.totalAmount} IS NOT NULL AND ${table.totalAmount} > 0 AND ${table.status} = 'Released'))`),
  index("tupad_created_id_idx").on(table.createdAt, table.id),
  index("tupad_status_created_id_idx").on(table.status, table.createdAt, table.id),
  index("tupad_id_batch_idx").on(table.tupadId, table.batchPeriod), // deliberately NON-unique
]);
export type TupadParticipation = typeof tupadParticipations.$inferSelect;
