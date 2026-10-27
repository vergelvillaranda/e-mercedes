import "server-only";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import type postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import type { TupadTransaction } from "../persistence/repository";
import { getTableConfig } from "drizzle-orm/pg-core";
import * as foundation from "@/db/schema";
import { restrictedRuntimeConfiguration, type ApprovedRuntimeTarget } from "@/db/integration/configuration";
import { tupadPeople, tupadRecords, tupadBatches, tupadImportRuns } from "./schema";
import { PrivateImportError } from "./private-import-review";
import { assertDisposableTupadClient, verifyTupadRestrictedCatalog, verifyTupadInstalledGuards } from "./restricted-catalog";

export const PRIVATE_IMPORT_MIGRATIONS=Object.freeze([
  {file:"drizzle/0000_database_foundation.sql",hash:"7fc4152ddc3dfd84bf50d83f9184d3acdf0ed07a1491cbfc0c23d3bd98b49ef5"},
  {file:"drizzle/0001_foundation_guards.sql",hash:"8406eb32e461423116a4a5886cc73f4177e417ca36c05cbd2e6d7142ed21a04a"},
  {file:"src/features/tupad/persistence/migrations/0000_tupad_proposal.sql",hash:"6190f1a2bb3c0034c265d2bf65f8df9470e07b611b1ffd700aa67851e2d0e799"},
  {file:"src/features/tupad/management/migrations/0001_tupad_management_candidate.sql",hash:"afcbf842e316c4af15410f0ea625cb419b9ab9ee267d40ab265a9af1f3288134"},
  {file:"src/features/tupad/management/migrations/0002_tupad_application_decisions_candidate.sql",hash:"739846aa4a946d6f244b62b80f42cbcac93c5b6664c7d2959dfa158ec923763e"},
  {file:"src/features/tupad/management/migrations/0003_tupad_private_import_candidate.sql",hash:"92edb4c91bcd85a4a2a7422a6aefa5ac8688958d85fae8bc164e937dccf67f88"},
].map(item=>Object.freeze(item)));
export function privateImportMigrationArtifacts(root:string) {
  try{return PRIVATE_IMPORT_MIGRATIONS.map(item=>{
    const file=path.join(realpathSync(root),item.file);
    if(realpathSync(file)!==file)throw new Error();
    const text=readFileSync(file,"utf8");
    if(createHash("sha256").update(text).digest("hex")!==item.hash)throw new Error();
    return {...item,sql:text};
  });}catch{throw new PrivateImportError("migrations");}
}
/** Configuration preparation only; deliberately creates no connection. A real
 * hosted execution entry point is NOT included or enabled by this phase. */
export function validatePrivateImportTls(environment:Record<string,string|undefined>,target:ApprovedRuntimeTarget) {
  try {
    const configuration=restrictedRuntimeConfiguration(environment,target);
    if(configuration.ssl===false||configuration.ssl.rejectUnauthorized!==true||!configuration.ssl.ca)throw new Error();
    return configuration;
  }catch{throw new PrivateImportError("target");}
}
const cols=(table:Parameters<typeof getTableConfig>[0])=>getTableConfig(table).columns.map(column=>column.name);
type Rights={select?:readonly string[];insert?:readonly string[];update?:readonly string[]};
// Private importer privileges, NOT ordinary application-runtime privileges.
// No table-wide grants, grant options, DELETE, TRUNCATE, DDL or ownership.
export const PRIVATE_IMPORT_RIGHTS:Readonly<Record<string,Rights>>={
  "app.profiles":{select:cols(foundation.profiles),update:["last_login_at"]},
  "app.roles":{select:cols(foundation.roles)},"app.permissions":{select:["id","key"]},
  "app.role_permissions":{select:["role_id","permission_id"]},"app.user_program_assignments":{select:["user_id","program_key"]},
  "app.audit_logs":{insert:cols(foundation.auditLogs)},
  "app.tupad_people":{select:cols(tupadPeople),insert:cols(tupadPeople)},
  "app.tupad_records":{select:cols(tupadRecords),insert:cols(tupadRecords)},
  "app.tupad_batches":{select:cols(tupadBatches)},"app.tupad_import_runs":{select:cols(tupadImportRuns),insert:cols(tupadImportRuns)},
  "drizzle.__drizzle_migrations":{select:["hash","created_at"]},
  "app.tupad_private_migration_ledger":{select:["ordinal","file","sha256"]},
  "app.tupad_import_review_events":{select:["request_id","manifest_digest","source_file","source_artifact_sha256","source_sheet","source_row","issue_digest","revision","disposition","reviewer_id","reason","reviewed_at"],insert:["request_id","manifest_digest","source_file","source_artifact_sha256","source_sheet","source_row","issue_digest","revision","disposition","reviewer_id","reason"]},
  "app.tupad_private_import_executions":{select:["manifest_digest","run_id","request_id","selection_digest","source_records","imported","deferred","actor_id","created_at"],insert:["manifest_digest","run_id","request_id","selection_digest","source_records","imported","deferred","actor_id"]},
  "app.tupad_private_import_rows":{select:["manifest_digest","source_file","source_artifact_sha256","source_sheet","source_row","disposition","review_request_id","record_id"],insert:["manifest_digest","source_file","source_artifact_sha256","source_sheet","source_row","disposition","review_request_id","record_id"]},
};
export type DisposableImportTarget=Readonly<{kind:"disposable";database:string;role:string;socket:string}>;
export async function verifyPrivateImportTarget(client:postgres.Sql,target:DisposableImportTarget,root:string) {
  // These checks precede ALL database traffic, including transactions. There is
  // no arbitrary URI, hosted opt-in, process.env lookup or elevated fallback.
  assertDisposableTupadClient(client,target);
  privateImportMigrationArtifacts(root);
  await drizzle(client,{schema:foundation,logger:false}).transaction(async tx=>{await verifyPrivateImportCatalog(tx,target);},{accessMode:"read only"});
}
/** Rechecked on the actual write transaction's pinned connection. */
export async function verifyPrivateImportCatalog(tx:TupadTransaction,target:DisposableImportTarget) {
  await verifyTupadRestrictedCatalog(tx,target,PRIVATE_IMPORT_RIGHTS);
  const foundationRows=await tx.execute(sql`SELECT hash,created_at::text AS stamp FROM drizzle.__drizzle_migrations ORDER BY created_at`);
  if(foundationRows.length!==2||foundationRows.some((row,index)=>row.hash!==PRIVATE_IMPORT_MIGRATIONS[index].hash||row.stamp!==String([1791209486735,1791209617746][index])))throw new PrivateImportError("migrations");
  const ledger=await tx.execute(sql`SELECT ordinal,file,sha256 FROM app.tupad_private_migration_ledger ORDER BY ordinal`);
  if(ledger.length!==4||ledger.some((row,index)=>row.ordinal!==index+1||row.file!==PRIVATE_IMPORT_MIGRATIONS[index+2].file||row.sha256!==PRIVATE_IMPORT_MIGRATIONS[index+2].hash))throw new PrivateImportError("migrations");
  await verifyTupadInstalledGuards(tx,target);
}
