import "server-only";
import { FOUNDATION_RIGHTS } from "@/db/integration/candidates";
import { TUPAD_MANAGED_RUNTIME_COLUMNS } from "./repository";
import type { TupadColumnRights } from "./restricted-catalog";

/** Ordinary normalized TUPAD runtime; never the private importer or owner.
 * This completes read/Create/Edit/decision rights without granting provenance
 * writes, private reviews/imports, Auth administration, journal or audit reads.
 * Column grants only; no future-object grants, sequences, memberships or DDL. */
export const TUPAD_RUNTIME_RIGHTS:Readonly<Record<string,TupadColumnRights>>=Object.freeze({
  ...Object.fromEntries(Object.entries(FOUNDATION_RIGHTS).map(([table,rights])=>[`app.${table}`,rights])),
  "app.tupad_people":{select:[...TUPAD_MANAGED_RUNTIME_COLUMNS.peopleSelect,"sex","birthdate","contact","street","barangay","municipality","province"],insert:TUPAD_MANAGED_RUNTIME_COLUMNS.peopleInsert},
  "app.tupad_records":{
    select:[...TUPAD_MANAGED_RUNTIME_COLUMNS.recordSelect,"year","batch_id","workflow_status","payment_status","registration_state","days_worked","daily_wage","total_amount","source_file","source_sheet","source_row","validation_disposition","created_at"],
    insert:TUPAD_MANAGED_RUNTIME_COLUMNS.recordInsert,update:TUPAD_MANAGED_RUNTIME_COLUMNS.recordUpdate,
  },
  "app.tupad_batches":{select:["id","year","label","official_batch_number"]},
  "app.tupad_creator_authorizations":{select:["user_id"]},
  "app.tupad_reviewer_authorizations":{select:["user_id","capability"]},
  "app.tupad_application_decisions":{select:["request_id","from_decision","to_decision","reason","record_version","created_at","record_id"],insert:["request_id","record_id","from_decision","to_decision","reason","actor_id","record_version"]},
});

/** Minimum rights for the CURRENT list/detail and managedContext queries.
 * No submission IDs, manager designations, audit/profile writes, import review,
 * migration metadata or automatic future-column grants. Profiles/roles retain
 * their existing full projection used by the shared authorization helper. */
export const TUPAD_READONLY_RIGHTS:Readonly<Record<string,TupadColumnRights>>=Object.freeze({
  ...Object.fromEntries(Object.entries(FOUNDATION_RIGHTS).filter(([,rights])=>rights.select?.length)
    .map(([table,rights])=>[`app.${table}`,Object.freeze({select:Object.freeze([...rights.select!])})])),
  "app.tupad_people":{select:["id","first_name","middle_name","last_name","extension_name","sex","birthdate","contact","street","barangay","municipality","province"]},
  "app.tupad_records":{select:["id","version","person_id","tupad_id","participation_kind","category","application_decision","year","batch_id","workflow_status","payment_status","registration_state","days_worked","daily_wage","total_amount","source_file","source_sheet","source_row","validation_disposition","created_at"]},
  "app.tupad_batches":{select:["id","year","label","official_batch_number"]},
  "app.tupad_application_decisions":{select:["request_id","from_decision","to_decision","reason","record_version","created_at","record_id"]},
});

/** SELECT needs no enum USAGE, sequence or function EXECUTE grant. No role
 * provisioning or PUBLIC adjustment happens here; proposal generation only. */
export function tupadReadonlyGrantSql(role:string,database:string){
  if(!/^(?:epeso_tupad_readonly_|t3_runtime_)[a-z0-9_]{1,40}$/.test(role)||!/^[a-z][a-z0-9_]{1,62}$/.test(database))throw new Error("TUPAD_READONLY_ROLE_REVIEW_REQUIRED");
  const quote=(name:string)=>`"${name}"`;
  return [
    `GRANT CONNECT ON DATABASE ${quote(database)} TO ${quote(role)};`,
    `GRANT USAGE ON SCHEMA app TO ${quote(role)};`,
    ...Object.entries(TUPAD_READONLY_RIGHTS).map(([table,rights])=>`GRANT SELECT (${rights.select!.map(quote).join(", ")}) ON ${table.split(".").map(quote).join(".")} TO ${quote(role)};`),
  ].join("\n");
}

/** SQL proposal only; the caller must already have an independently approved,
 * restricted identity. No role creation, password, PUBLIC change or execution. */
export function tupadRuntimeGrantSql(role:string){
  if(!/^(?:epeso_tupad_runtime_|t3_runtime_)[a-z0-9_]{1,40}$/.test(role))throw new Error("TUPAD_RUNTIME_ROLE_REVIEW_REQUIRED");
  const quote=(name:string)=>`"${name}"`;
  return [
    `GRANT USAGE ON SCHEMA app TO ${quote(role)};`,
    `GRANT USAGE ON TYPE app.tupad_status TO ${quote(role)};`,
    ...Object.entries(TUPAD_RUNTIME_RIGHTS).flatMap(([table,matrix])=>Object.entries(matrix).map(([privilege,columns])=>`GRANT ${privilege.toUpperCase()} (${columns.map(quote).join(", ")}) ON ${table.split(".").map(quote).join(".")} TO ${quote(role)};`)),
  ].join("\n");
}
