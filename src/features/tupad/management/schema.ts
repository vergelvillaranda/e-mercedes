import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, integer, jsonb, numeric, primaryKey, text, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { appSchema as defaultSchema, timestamps } from "@/db/schema/common";
import { profiles } from "@/db/schema/profiles";
import { userProgramAssignments } from "@/db/schema/user-program-assignments";
import { tupadStatus } from "../persistence/schema";

/** T3 normalized successor candidate. Kept out of the active schema barrel and
 * journal. The previously hash-pinned flat proposal remains untouched. Person
 * UUIDs are explicit identity links, never deduced from name/DOB similarity. */
export function defineManagedTupadSchema(appSchema = defaultSchema) {
const tupadPeople=appSchema.table("tupad_people",{
  id:uuid("id").defaultRandom().primaryKey(),
  firstName:varchar("first_name",{length:120}),middleName:varchar("middle_name",{length:120}),lastName:varchar("last_name",{length:120}),extensionName:varchar("extension_name",{length:120}),
  sex:varchar("sex",{length:120}),birthdate:date("birthdate",{mode:"string"}),contact:varchar("contact",{length:80}),
  street:varchar("street",{length:240}),barangay:varchar("barangay",{length:120}),municipality:varchar("municipality",{length:120}),province:varchar("province",{length:120}),dependent:varchar("dependent",{length:2048}),
  createdBy:uuid("created_by").notNull().references(()=>profiles.id,{onDelete:"restrict"}),...timestamps(),
},table=>[index("tupad_people_name_idx").on(table.lastName,table.firstName)]);
const tupadBatches=appSchema.table("tupad_batches",{
  id:uuid("id").primaryKey(),year:integer("year").notNull(),label:varchar("label",{length:120}).notNull(),
  officialBatchNumber:varchar("official_batch_number",{length:120}),sourceFile:varchar("source_file",{length:240}).notNull(),...timestamps(),
},table=>[unique("tupad_batch_year_identity").on(table.id,table.year),check("tupad_batch_year_check",sql`${table.year} BETWEEN 1900 AND 9999`)]);
const tupadCreatorAuthorizations=appSchema.table("tupad_creator_authorizations",{
  userId:uuid("user_id").notNull().references(()=>profiles.id,{onDelete:"cascade"}),programKey:text("program_key").default("TUPAD").notNull(),
  grantedBy:uuid("granted_by").notNull().references(()=>profiles.id,{onDelete:"restrict"}),...timestamps(),
},table=>[primaryKey({columns:[table.userId]}),check("tupad_creator_program_check",sql`${table.programKey}='TUPAD'`),foreignKey({columns:[table.userId,table.programKey],foreignColumns:[userProgramAssignments.userId,userProgramAssignments.programKey]}).onDelete("cascade")]);
const tupadImportRuns=appSchema.table("tupad_import_runs",{
  id:uuid("id").primaryKey(),manifestDigest:varchar("manifest_digest",{length:64}).notNull().unique(),records:integer("records").notNull(),warnings:integer("warnings").notNull(),
  actorId:uuid("actor_id").notNull().references(()=>profiles.id,{onDelete:"restrict"}),...timestamps(),
});
const tupadRecords=appSchema.table("tupad_records",{
  id:uuid("id").defaultRandom().primaryKey(),personId:uuid("person_id").notNull().references(()=>tupadPeople.id,{onDelete:"restrict"}),
  batchId:uuid("batch_id").notNull(),year:integer("year").notNull(),category:text("category").$type<"Beneficiaries"|"Applicants">().notNull(),
  participationKind:text("participation_kind").$type<"MANUAL_ENTRY"|"PAYROLL_WORKSHEET"|"DIDNT_WORK"|"HISTORICAL_REGISTRY">().notNull(),
  registrationState:text("registration_state"),workflowStatus:tupadStatus("workflow_status"),paymentStatus:text("payment_status"),
  applicationDecision:text("application_decision").$type<"Pending Review"|"Approved"|"Not Approved">(),
  tupadId:varchar("tupad_id",{length:120}),daysWorked:integer("days_worked"),dailyWage:numeric("daily_wage"),totalAmount:numeric("total_amount"),
  submissionId:uuid("submission_id").unique(),sourceFile:varchar("source_file",{length:240}),sourceSheet:varchar("source_sheet",{length:240}),sourceRow:integer("source_row"),sourceArtifactSha256:varchar("source_artifact_sha256",{length:64}),
  importRunId:uuid("import_run_id").references(()=>tupadImportRuns.id,{onDelete:"restrict"}),
  validationDisposition:text("validation_disposition").$type<"valid"|"warning">().notNull(),validationIssues:jsonb("validation_issues").$type<string[]>().default([]).notNull(),
  version:integer("version").default(1).notNull(),createdBy:uuid("created_by").notNull().references(()=>profiles.id,{onDelete:"restrict"}),updatedBy:uuid("updated_by").notNull().references(()=>profiles.id,{onDelete:"restrict"}),...timestamps(),
},table=>[
  foreignKey({columns:[table.batchId,table.year],foreignColumns:[tupadBatches.id,tupadBatches.year]}),
  unique("tupad_managed_source_row_unique").on(table.sourceFile,table.sourceArtifactSha256,table.sourceSheet,table.sourceRow),
  index("tupad_managed_category_batch_idx").on(table.category,table.year,table.batchId,table.createdAt,table.id),
  index("tupad_managed_person_idx").on(table.personId),index("tupad_managed_identifier_idx").on(table.tupadId),
  index("tupad_application_directory_idx").on(table.applicationDecision,table.year,table.batchId,table.id),
  check("tupad_application_decision_check",sql`${table.applicationDecision} IS NULL OR (${table.participationKind}='MANUAL_ENTRY' AND ${table.category}='Applicants' AND ${table.applicationDecision} IN ('Pending Review','Approved','Not Approved'))`),
  check("tupad_managed_category_check",sql`${table.category} IN ('Beneficiaries','Applicants')`),
  check("tupad_managed_kind_check",sql`${table.participationKind} IN ('MANUAL_ENTRY','PAYROLL_WORKSHEET','DIDNT_WORK','HISTORICAL_REGISTRY')`),
  check("tupad_managed_validation_check",sql`${table.validationDisposition} IN ('valid','warning') AND jsonb_typeof(${table.validationIssues})='array'`),
  check("tupad_managed_payment_check",sql`${table.paymentStatus} IS NULL AND ${table.registrationState} IS NULL`), // policies not yet approved
  check("tupad_managed_days_check",sql`${table.daysWorked} BETWEEN 0 AND 999999`),
  check("tupad_managed_wage_check",sql`${table.dailyWage}>=0 AND ${table.dailyWage}<=999999999999.99 AND scale(${table.dailyWage})<=2`),
  check("tupad_managed_total_check",sql`${table.totalAmount}>=0 AND ${table.totalAmount}<=999999999999.99 AND scale(${table.totalAmount})<=2`),
]);

/** Additive local candidate only; capability rows are never runtime-writable. */
const tupadReviewerAuthorizations=appSchema.table("tupad_reviewer_authorizations",{
  userId:uuid("user_id").notNull().references(()=>profiles.id,{onDelete:"cascade"}),programKey:text("program_key").default("TUPAD").notNull(),
  capability:text("capability").$type<"decide"|"reopen">().notNull(),grantedBy:uuid("granted_by").notNull().references(()=>profiles.id,{onDelete:"restrict"}),...timestamps(),
},table=>[primaryKey({columns:[table.userId,table.capability]}),check("tupad_reviewer_capability_check",sql`${table.programKey}='TUPAD' AND ${table.capability} IN ('decide','reopen')`),foreignKey({columns:[table.userId,table.programKey],foreignColumns:[userProgramAssignments.userId,userProgramAssignments.programKey]}).onDelete("cascade")]);
const tupadApplicationDecisions=appSchema.table("tupad_application_decisions",{
  requestId:uuid("request_id").primaryKey(),recordId:uuid("record_id").notNull().references(()=>tupadRecords.id,{onDelete:"restrict"}),
  fromDecision:text("from_decision").$type<"Pending Review"|"Approved"|"Not Approved">().notNull(),toDecision:text("to_decision").$type<"Pending Review"|"Approved"|"Not Approved">().notNull(),reason:varchar("reason",{length:1000}).notNull(),
  actorId:uuid("actor_id").notNull().references(()=>profiles.id,{onDelete:"restrict"}),recordVersion:integer("record_version").notNull(),
  decidedAt:timestamps().createdAt,
},table=>[unique("tupad_decision_record_version").on(table.recordId,table.recordVersion),index("tupad_decision_history_idx").on(table.recordId,table.decidedAt),
  check("tupad_decision_version_check",sql`${table.recordVersion}>1`),
  check("tupad_decision_transition_check",sql`(${table.fromDecision}='Pending Review' AND ${table.toDecision} IN ('Approved','Not Approved')) OR (${table.fromDecision} IN ('Approved','Not Approved') AND ${table.toDecision}='Pending Review')`),
  check("tupad_decision_reason_check",sql`${table.toDecision}='Approved' OR length(btrim(${table.reason}))>=3`),
]);
return {tupadPeople,tupadBatches,tupadCreatorAuthorizations,tupadImportRuns,tupadRecords,tupadReviewerAuthorizations,tupadApplicationDecisions};
}
export const {tupadPeople,tupadBatches,tupadCreatorAuthorizations,tupadImportRuns,tupadRecords,tupadReviewerAuthorizations,tupadApplicationDecisions}=defineManagedTupadSchema();
