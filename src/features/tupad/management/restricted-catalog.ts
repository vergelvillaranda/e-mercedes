import "server-only";
import { sql } from "drizzle-orm";
import type postgres from "postgres";
import type { TupadTransaction } from "../persistence/repository";
import { PrivateImportError } from "./private-import-review";

export type TupadColumnRights={select?:readonly string[];insert?:readonly string[];update?:readonly string[]};
export type DisposableTupadTarget=Readonly<{kind:"disposable";database:string;role:string;socket:string}>;
export function assertDisposableTupadClient(client:postgres.Sql,target:DisposableTupadTarget){
  if(target.kind!=="disposable"||!/^t3_fixture_[a-f0-9]{10}$/.test(target.database)||target.role!==target.database.replace("t3_fixture_","t3_runtime_")||!/^\/tmp\/e-peso-t3\.[A-Za-z0-9]+\/socket$/.test(target.socket)||client.options.path!==target.socket+"/.s.PGSQL.5432"||client.options.database!==target.database||client.options.user!==target.role||client.options.prepare!==false||client.options.ssl!==false)throw new PrivateImportError("target");
}

/** Same strict effective privilege checks for private importer and runtime. */
export async function verifyTupadRestrictedCatalog(tx:TupadTransaction,target:DisposableTupadTarget,rights:Readonly<Record<string,TupadColumnRights>>) {
  const [identity]=await tx.execute(sql`SELECT current_database() AS db,current_user AS role,session_user AS login,current_setting('cluster_name') AS marker,inet_server_addr() IS NULL AS local,current_setting('listen_addresses') AS listen`);
  if(identity.db!==target.database||identity.role!==target.role||identity.login!==target.role||identity.marker!=="epeso_t3_disposable"||!identity.local||identity.listen!=="")throw new PrivateImportError("target");
  const [safe]=await tx.execute(sql`SELECT
   EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND rolcanlogin AND NOT(rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit)) AS role,
   NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=current_user)) AS membership,
   NOT EXISTS(SELECT 1 FROM pg_shdepend WHERE refclassid='pg_authid'::regclass AND refobjid=(SELECT oid FROM pg_roles WHERE rolname=current_user) AND deptype='o') AS ownership,
   NOT EXISTS(SELECT 1 FROM pg_namespace WHERE has_schema_privilege(oid,'CREATE')) AS schema_ddl,
   NOT EXISTS(SELECT 1 FROM pg_database WHERE datallowconn AND has_database_privilege(oid,'CONNECT') AND has_database_privilege(oid,'CREATE,TEMP')) AS database_ddl,
   NOT has_schema_privilege('auth','USAGE') AS auth,
   NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND has_function_privilege(p.oid,'EXECUTE')) AS functions,
   NOT EXISTS(SELECT 1 FROM pg_class WHERE CASE WHEN relkind='S' THEN has_sequence_privilege(oid,'USAGE,SELECT,UPDATE') ELSE false END) AS sequences,
   NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','authenticator') AND has_schema_privilege(oid,'app','USAGE')) AS api`);
  if(Object.values(safe).some(value=>value!==true))throw new PrivateImportError("privileges");
  const [schemas]=await tx.execute(sql`SELECT has_schema_privilege('app','USAGE') AS app,has_schema_privilege('drizzle','USAGE') AS journal`);
  if(schemas.app!==true||schemas.journal!==Boolean(rights['drizzle.__drizzle_migrations']?.select?.length))throw new PrivateImportError("privileges");
  const columns=await tx.execute<{relation:string;column:string;privilege:string;allowed:boolean;grantable:boolean}>(sql`SELECT n.nspname||'.'||c.relname AS relation,a.attname AS column,p.name AS privilege,
   has_column_privilege(c.oid,a.attnum,p.name) AS allowed,has_column_privilege(c.oid,a.attnum,p.name||' WITH GRANT OPTION') AS grantable
   FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid
   CROSS JOIN (VALUES('SELECT'),('INSERT'),('UPDATE'),('REFERENCES')) p(name)
   WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND c.relkind IN ('r','p','v','m','f') AND a.attnum>0 AND NOT a.attisdropped`);
  const seen=new Set<string>();
  for(const column of columns){
    const expected=rights[column.relation]?.[String(column.privilege).toLowerCase() as keyof TupadColumnRights]?.includes(column.column)??false;
    if(column.allowed!==expected||column.grantable)throw new PrivateImportError("privileges");
    if(expected)seen.add(`${column.relation}:${column.privilege}:${column.column}`);
  }
  for(const [table,matrix]of Object.entries(rights))for(const [privilege,names]of Object.entries(matrix))for(const name of names)
    if(!seen.has(`${table}:${privilege.toUpperCase()}:${name}`))throw new PrivateImportError("privileges");
  const [wide]=await tx.execute(sql`SELECT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND c.relkind IN ('r','p','v','m','f') AND has_table_privilege(c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')) AS excess`);
  if(wide.excess)throw new PrivateImportError("privileges");
}

export async function verifyTupadInstalledGuards(tx:TupadTransaction,target:DisposableTupadTarget) {
  const [objects]=await tx.execute(sql`SELECT
    NOT EXISTS(SELECT 1 FROM pg_tables WHERE schemaname='app' AND tableowner<>${target.database.replace('t3_fixture_','t3_owner_')}) AS maintenance_owner,
    (SELECT count(*)::int FROM pg_constraint WHERE conrelid='app.tupad_records'::regclass AND convalidated AND conname IN ('tupad_managed_source_row_unique','tupad_managed_origin_check','tupad_managed_classification_check','tupad_managed_registry_check','tupad_application_decision_check')) AS source_constraints,
    (SELECT count(*)::int FROM pg_constraint WHERE conrelid='app.tupad_private_import_rows'::regclass AND contype='f' AND convalidated) AS ledger_foreign_keys,
    NOT EXISTS(SELECT 1 FROM pg_index WHERE indrelid IN ('app.tupad_records'::regclass,'app.tupad_private_import_rows'::regclass,'app.tupad_import_review_events'::regclass) AND NOT(indisvalid AND indisready)) AS valid_indexes`);
  if(!objects.maintenance_owner||objects.source_constraints!==5||objects.ledger_foreign_keys!==3||!objects.valid_indexes)throw new PrivateImportError("migrations");
  const triggers=await tx.execute(sql`SELECT c.relname,t.tgname,t.tgenabled FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='app' AND NOT t.tgisinternal`);
  const required:Record<string,string[]>={audit_logs:["audit_logs_append_only","audit_logs_no_truncate"],tupad_records:["tupad_managed_version"],...Object.fromEntries(["tupad_private_migration_ledger","tupad_import_review_events","tupad_private_import_executions","tupad_private_import_rows"].map(table=>[table,["tupad_private_no_changes","tupad_private_no_truncate"]]))};
  if(Object.entries(required).some(([table,names])=>names.some(name=>!triggers.some(row=>row.relname===table&&row.tgname===name&&row.tgenabled==='O'))))throw new PrivateImportError("migrations");
}
