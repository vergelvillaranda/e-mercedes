import "server-only";
import { applicationTable } from "@/db/namespace-sql";
import { sql } from "drizzle-orm";
import type { TupadTransaction } from "../persistence/repository";
import type { tupadPeople, tupadRecords } from "./schema";

/** Explicit INSERT columns: unlike a default-filled ORM INSERT, this permits
 * withholding provenance, ID, timestamp and import-run INSERT privileges from
 * the manual runtime. Identifiers below are fixed source constants only. */
export const TUPAD_MANAGED_RUNTIME_COLUMNS={
  peopleInsert:["first_name","middle_name","last_name","extension_name","sex","birthdate","contact","street","barangay","municipality","province","created_by"],
  peopleSelect:["id","first_name","middle_name","last_name","extension_name"],
  recordInsert:["person_id","batch_id","year","category","participation_kind","workflow_status","tupad_id","days_worked","daily_wage","total_amount","submission_id","validation_disposition","validation_issues","created_by","updated_by","application_decision"],
  recordSelect:["id","version","person_id","tupad_id","participation_kind","submission_id","category","application_decision"],
  recordUpdate:["workflow_status","updated_by","application_decision"],
} as const;
const columns=(names:readonly string[])=>sql.join(names.map(name=>sql.identifier(name)),sql`, `);
const parameters=(values:unknown[])=>sql.join(values.map(value=>sql`${value}`),sql`, `);
export async function insertManagedPerson(tx:TupadTransaction,p:typeof tupadPeople.$inferInsert){
  const result=await tx.execute(sql`INSERT INTO ${applicationTable("tupad_people")} (${columns(TUPAD_MANAGED_RUNTIME_COLUMNS.peopleInsert)}) VALUES (${parameters([p.firstName,p.middleName,p.lastName,p.extensionName,p.sex,p.birthdate,p.contact,p.street,p.barangay,p.municipality,p.province,p.createdBy])}) RETURNING id`);
  return result[0] as {id:string};
}
export async function insertManagedRecord(tx:TupadTransaction,r:typeof tupadRecords.$inferInsert){
  const result=await tx.execute(sql`INSERT INTO ${applicationTable("tupad_records")} (${columns(TUPAD_MANAGED_RUNTIME_COLUMNS.recordInsert)}) VALUES (${parameters([r.personId,r.batchId,r.year,r.category,r.participationKind,r.workflowStatus,r.tupadId,r.daysWorked,r.dailyWage,r.totalAmount,r.submissionId,r.validationDisposition,JSON.stringify(r.validationIssues??[]),r.createdBy,r.updatedBy,r.applicationDecision])}) RETURNING id,version`);
  return result[0] as {id:string;version:number};
}
