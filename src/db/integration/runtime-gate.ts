import "server-only";
import type postgres from "postgres";
import { runtimeRights, type CandidateModule } from "./candidates";
import { IntegrationReadinessError } from "./configuration";

/** TEMP is session-local; catalog checks block persistent CREATE privileges. */
export type RuntimeCatalogSnapshot = {
  safeRole:boolean; noMemberships:boolean; noOwnership:boolean; noDatabaseCreate:boolean;
  noOtherDatabaseCreate:boolean; noSchemaCreate:boolean; appUsage:boolean; noPrivateUsage:boolean;
  noAccessibleUserFunctions:boolean; noSequences:boolean; privateApiBoundary:boolean;
  columns:{schema:string;table:string;column:string;privilege:string;allowed:boolean;grantable:boolean}[];
  tableWide:{schema:string;table:string;allowed:boolean}[];
};
export function assertRuntimeCatalog(snapshot:RuntimeCatalogSnapshot,modules:readonly CandidateModule[]) {
  const rights=runtimeRights(modules);
  for(const [key,value] of Object.entries(snapshot))if(!["columns","tableWide"].includes(key)&&value!==true)throw new IntegrationReadinessError("privileges");
  const flags=["safeRole","noMemberships","noOwnership","noDatabaseCreate","noOtherDatabaseCreate","noSchemaCreate","appUsage","noPrivateUsage","noAccessibleUserFunctions","noSequences","privateApiBoundary"] as const;
  if(flags.some(key=>snapshot[key]!==true)||!Array.isArray(snapshot.columns)||!Array.isArray(snapshot.tableWide))throw new IntegrationReadinessError("privileges");
  const seen=new Set<string>();
  for(const column of snapshot.columns){
    const privilege=column.privilege.toLowerCase(),key=`${column.schema}.${column.table}.${column.column}.${privilege}`;
    if(seen.has(key)||!["select","insert","update","references"].includes(privilege)||typeof column.allowed!=="boolean"||column.grantable!==false)throw new IntegrationReadinessError("privileges");
    seen.add(key);
    const expected=column.schema==="app"&&(rights[column.table]?.[privilege as "select"|"insert"|"update"]??[]).includes(column.column);
    if(column.allowed!==expected)throw new IntegrationReadinessError("privileges");
  }
  for(const [table,matrix] of Object.entries(rights))for(const [privilege,columns] of Object.entries(matrix))for(const column of columns)
    if(!seen.has(`app.${table}.${column}.${privilege}`))throw new IntegrationReadinessError("privileges");
  if(snapshot.tableWide.some(row=>row.allowed!==false))throw new IntegrationReadinessError("privileges");
  for(const table of Object.keys(rights))if(!snapshot.tableWide.some(row=>row.schema==="app"&&row.table===table))throw new IntegrationReadinessError("privileges");
}

// FIXTURE ONLY: not a hosted-activation flag. Both independent container
// inspection in the runner AND these SQL/client checks are required. The app's
// ten action-runtime modules remain unbound. Credentials are never returned.
export type IsolatedRuntimeApproval = Readonly<{database:string;role:string}>;
export async function verifyIsolatedRuntime(client:postgres.Sql,approval:IsolatedRuntimeApproval,modules:readonly CandidateModule[]) {
  const socket="/tmp/e-peso-lp-socket.H50yECIx/s";
  if(!/^sp_fixture_[a-f0-9]{10}$/.test(approval.database)||!/^sp_runtime_[a-f0-9]{10}$/.test(approval.role)||
    client.options.path!==socket+"/.s.PGSQL.5432"||client.options.database!==approval.database||client.options.user!==approval.role||client.options.prepare!==false)
    throw new IntegrationReadinessError("target");
  try {
    await client.begin("READ ONLY",async tx=>{
      const [identity]=await tx`SELECT current_database() AS db,current_user AS role,session_user AS login,
        current_setting('cluster_name') AS marker,inet_server_addr() IS NULL AS local,current_setting('listen_addresses') AS listen,current_setting('server_version_num')::int AS version`;
      if(identity.db!==approval.database||identity.role!==approval.role||identity.login!==approval.role||identity.marker!=="e_peso_lp_9ktimlx0"||!identity.local||identity.listen!==""||identity.version<170000||identity.version>=180000)throw new IntegrationReadinessError("target");
      const [flags]=await tx<Omit<RuntimeCatalogSnapshot,"columns"|"tableWide">[]>`SELECT
        EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND rolcanlogin AND NOT(rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit)) AS "safeRole",
        NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=current_user)) AS "noMemberships",
        NOT EXISTS(SELECT 1 FROM pg_shdepend WHERE refclassid='pg_authid'::regclass AND refobjid=(SELECT oid FROM pg_roles WHERE rolname=current_user) AND deptype='o') AS "noOwnership",
        NOT has_database_privilege(current_database(),'CREATE') AS "noDatabaseCreate",
        NOT EXISTS(SELECT 1 FROM pg_database WHERE datallowconn AND datname<>current_database() AND has_database_privilege(oid,'CONNECT') AND has_database_privilege(oid,'CREATE')) AS "noOtherDatabaseCreate",
        NOT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname<>'information_schema' AND has_schema_privilege(oid,'CREATE')) AS "noSchemaCreate",
        has_schema_privilege('app','USAGE') AS "appUsage",
        NOT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname IN ('auth','drizzle') AND has_schema_privilege(oid,'USAGE')) AS "noPrivateUsage",
        NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND has_schema_privilege(n.oid,'USAGE') AND has_function_privilege(p.oid,'EXECUTE')) AS "noAccessibleUserFunctions",
        NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname !~ '^pg_' AND has_schema_privilege(n.oid,'USAGE') AND CASE WHEN c.relkind='S' THEN has_sequence_privilege(c.oid,'USAGE,SELECT,UPDATE') ELSE false END) AS "noSequences",
        NOT EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname IN ('anon','authenticated','service_role','authenticator') AND has_schema_privilege(r.oid,'app','USAGE')) AS "privateApiBoundary"`;
      const columns=await tx<RuntimeCatalogSnapshot["columns"]>`SELECT n.nspname AS schema,c.relname AS "table",a.attname AS "column",p.name AS privilege,
        has_column_privilege(c.oid,a.attnum,p.name) AS allowed,has_column_privilege(c.oid,a.attnum,p.name||' WITH GRANT OPTION') AS grantable
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid
        CROSS JOIN (VALUES ('SELECT'),('INSERT'),('UPDATE'),('REFERENCES')) p(name)
        WHERE c.relkind IN ('r','p','v','m','f') AND a.attnum>0 AND NOT a.attisdropped AND n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND has_schema_privilege(n.oid,'USAGE')`;
      const tableWide=await tx<RuntimeCatalogSnapshot["tableWide"]>`SELECT n.nspname AS schema,c.relname AS "table",has_table_privilege(c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') AS allowed
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p','v','m','f') AND n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND has_schema_privilege(n.oid,'USAGE')`;
      assertRuntimeCatalog({...flags,columns,tableWide},modules);
    });
  }catch(error){throw error instanceof IntegrationReadinessError?error:new IntegrationReadinessError("unavailable");}
}
