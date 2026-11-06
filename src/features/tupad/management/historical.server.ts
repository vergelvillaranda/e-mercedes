import "server-only";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { and,eq,ne,sql } from "drizzle-orm";
import { pgSchema } from "drizzle-orm/pg-core";
import { readDatabaseEnvironment } from "@/db/environment";
import { requireActiveProfile } from "@/lib/auth/server";
import { assertProgramAccess,resolveContext } from "@/lib/auth/policy";
import { isTupadHistoricalViewEnabled } from "@/config/release";
import { defineManagedTupadSchema } from "./schema";
import { createTupadReadRepository } from "./read-repository";
import { managedRecordFromHostedRow } from "./hosted-model";
import { tupadListQuery,tupadDetailQuery } from "./read-model";
import { TupadPersistenceError } from "../persistence/errors";
import type { TupadTransaction } from "../persistence/repository";
import type { TupadDirectoryPage } from "./live-records.server";
import type { Profile,Role } from "@/db/types";
import * as foundation from "@/db/schema";

const tables=defineManagedTupadSchema(pgSchema("app"));
let connection:ReturnType<typeof postgres>|undefined;

export async function withHistoricalTupadRead<T>(run:(tx:TupadTransaction)=>Promise<T>):Promise<T> {
  if(!isTupadHistoricalViewEnabled())throw new TupadPersistenceError("unavailable");
  const local=await requireActiveProfile();
  assertProgramAccess(local,"TUPAD","tupad.view");
  if(!connection){
    const cfg=readDatabaseEnvironment({DATABASE_URL:process.env.TUPAD_HISTORICAL_READ_DATABASE_URL,DATABASE_SSL_CA:process.env.DATABASE_SSL_CA,NODE_ENV:process.env.NODE_ENV});
    const project=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0];
    if(cfg.credentials.user!==`epeso_tupad_reader.${project}`)throw new TupadPersistenceError("unavailable");
    connection=postgres(cfg.connectionUrl,{ssl:cfg.ssl,prepare:false,fetch_types:false,max:1,connect_timeout:10,idle_timeout:20,onnotice(){}});
  }
  return drizzle(connection,{schema:foundation}).transaction(async tx=>{
    const [guard]=await tx.execute<{safe:boolean}>(sql`SELECT NOT(r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication)
      AND NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=r.oid)
      AND NOT has_schema_privilege(current_user,'app','CREATE')
      AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='app' AND c.relkind='r' AND
        (has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE'))) AS safe
      FROM pg_roles r WHERE r.rolname=current_user AND current_user='epeso_tupad_reader'`);
    if(!guard?.safe)throw new TupadPersistenceError("unavailable");
    const [profile]=await tx.execute<Pick<Profile,"id"|"fullName"|"username"|"roleId"|"accountStatus">>(sql`SELECT id,full_name AS "fullName",username,role_id AS "roleId",account_status AS "accountStatus" FROM app.profiles WHERE id=${local.user.id}::uuid`);
    const [role]=profile?await tx.execute<Pick<Role,"id"|"key"|"name"|"isSystem">>(sql`SELECT id,key,name,is_system AS "isSystem" FROM app.roles WHERE id=${profile.roleId}::uuid`):[];
    const grants=role?await tx.execute<{key:string}>(sql`SELECT p.key FROM app.role_permissions rp JOIN app.permissions p ON p.id=rp.permission_id WHERE rp.role_id=${role.id}::uuid`):[];
    const programs=await tx.execute<{key:string}>(sql`SELECT program_key AS key FROM app.user_program_assignments WHERE user_id=${local.user.id}::uuid`);
    // A staging profile alone never grants access to Production records.
    const context=resolveContext(local.user.id,profile??null,role??null,grants.map(g=>g.key),programs.map(p=>p.key));
    assertProgramAccess(context,"TUPAD","tupad.view");
    return run(tx);
  },{accessMode:"read only",isolationLevel:"repeatable read"});
}

export async function loadHistoricalTupadDirectory(input:unknown):Promise<TupadDirectoryPage> {
  const query=tupadListQuery.parse(input);
  return withHistoricalTupadRead(async tx=>{
    const repository=createTupadReadRepository(tx,{tables,historicalOnly:true});
    const page=await repository.list(query);
    const batches=await tx.select({id:tables.tupadBatches.id,year:tables.tupadBatches.year,label:tables.tupadBatches.label}).from(tables.tupadBatches).orderBy(tables.tupadBatches.year);
    const r=tables.tupadRecords;
    const [summary]=await tx.select({records:sql<number>`count(*)::int`,batches:sql<number>`count(DISTINCT ${r.batchId})::int`,years:sql<number>`count(DISTINCT ${r.year})::int`,review:sql<number>`count(*) FILTER(WHERE ${r.validationDisposition}='warning')::int`}).from(r)
      .where(and(ne(r.participationKind,"MANUAL_ENTRY"),eq(r.category,query.directory)));
    return {records:page.rows.map(managedRecordFromHostedRow),total:page.total,query,batches,summary};
  });
}

export async function loadHistoricalTupadDetail(input:unknown) {
  const query=tupadDetailQuery.parse(input);
  return withHistoricalTupadRead(async tx=>{
    const record=await createTupadReadRepository(tx,{tables,historicalOnly:true}).get(query.id,query.directory,false);
    if(!record)throw new TupadPersistenceError("not_found");
    return managedRecordFromHostedRow(record);
  });
}
