import "server-only";
import { spesLifecycleEnabled } from "./active-record.server";
import { cache } from "react";
import type { Database } from "@/db/connection";
import { SpesPersistenceError } from "./errors";
import { isSpesStagingEnabled } from "@/config/release";
import { getTupadRuntimeDatabase } from "@/features/tupad/management/runtime.server";
import { sql } from "drizzle-orm";
import { applicationTable } from "@/db/namespace-sql";
import {spesReadProjection} from "./repository";
import {spesApplications} from "./schema";
import {applicationNamespace} from "@/db/namespace";

/** Explicitly enabled, schema-checked restricted connection; never an owner fallback. */
export const getSpesActionDatabase = cache(async (): Promise<Database> => {
  if (!isSpesStagingEnabled()) throw new SpesPersistenceError("unavailable");
  const db = await getTupadRuntimeDatabase();
  await db.execute(sql`SELECT ${sql.join([...Object.values(spesReadProjection),spesApplications.isTest],sql`, `)} FROM ${applicationTable("spes_applications")} LIMIT 0`);
  const [state]=await db.execute<{guards:number;sourceUnique:boolean;statusNullable:boolean;directDelete:boolean;writer:boolean}>(sql`SELECT
    (SELECT count(*)::int FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=${applicationNamespace} AND t.tgenabled<>'D' AND t.tgname IN('spes_guard_update','spes_activity_no_changes','spes_activity_no_truncate','spes_record_activity')) AS guards,
    EXISTS(SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=${applicationNamespace} AND c.relname='spes_source_row_unique' AND i.indisunique AND i.indisvalid) AS "sourceUnique",
    EXISTS(SELECT 1 FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=${applicationNamespace} AND c.relname='spes_applications' AND a.attname='application_status' AND NOT a.attnotnull) AS "statusNullable",
    has_table_privilege(current_user,${applicationNamespace+'.spes_applications'},'DELETE,TRUNCATE') AS "directDelete",
    has_column_privilege(current_user,${applicationNamespace+'.spes_applications'},'student_name','INSERT') AND has_column_privilege(current_user,${applicationNamespace+'.spes_applications'},'application_status','UPDATE') AS writer`);
  if(state.guards!==4||!state.sourceUnique||!state.statusNullable||state.directDelete||!state.writer)throw new SpesPersistenceError("unavailable");
  if(spesLifecycleEnabled()){
    const [lifecycle]=await db.execute<{ready:boolean;guards:number}>(sql`SELECT to_regclass(${applicationNamespace+'.spes_applicant_trash'}) IS NOT NULL AND to_regclass(${applicationNamespace+'.spes_lifecycle_events'}) IS NOT NULL AND to_regclass(${applicationNamespace+'.spes_lifecycle_reads'}) IS NOT NULL AND coalesce(has_function_privilege(current_user,to_regprocedure(${applicationNamespace+'.spes_move_applicant(uuid,uuid,integer,boolean)'}),'EXECUTE'),false) AS ready,
      (SELECT count(*)::int FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=${applicationNamespace} AND t.tgenabled<>'D' AND t.tgname IN('spes_trash_record_guard','spes_lifecycle_no_changes','spes_lifecycle_no_truncate')) AS guards`);
    if(!lifecycle.ready||lifecycle.guards!==3)throw new SpesPersistenceError("unavailable");
    const [privileges]=await db.execute<{unsafe:boolean}>(sql`SELECT
      has_any_column_privilege(current_user,${applicationNamespace+'.spes_applicant_trash'},'INSERT,UPDATE') OR has_table_privilege(current_user,${applicationNamespace+'.spes_applicant_trash'},'DELETE,TRUNCATE') OR
      has_any_column_privilege(current_user,${applicationNamespace+'.spes_lifecycle_events'},'INSERT,UPDATE') OR has_table_privilege(current_user,${applicationNamespace+'.spes_lifecycle_events'},'DELETE,TRUNCATE') AS unsafe`);
    if(privileges.unsafe)throw new SpesPersistenceError("unavailable");
  }
  return db;
});
