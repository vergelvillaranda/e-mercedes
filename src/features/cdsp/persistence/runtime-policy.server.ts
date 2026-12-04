import "server-only";
import type postgres from "postgres";
import { applicationNamespace, cdspRuntimeRole } from "@/db/namespace";
import { assertRuntimeCatalog, type RuntimeCatalogSnapshot } from "@/db/integration/runtime-gate";
import { IntegrationReadinessError } from "@/db/integration/configuration";
import { CdspPersistenceError } from "./errors";

/** Read-only check for the dedicated CDSP role and its exact column grants. */
export async function verifyCdspRuntimeRole(client: ReturnType<typeof postgres>) {
  if (applicationNamespace !== "app") throw new CdspPersistenceError("unavailable");
  try {
    await client.begin("READ ONLY", async tx => {
      const [identity] = await tx`
        SELECT current_database() AS database, current_user AS role, session_user AS login,
          NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls OR r.rolinherit) AS safe
        FROM pg_roles r WHERE r.rolname = current_user`;
      if (!identity || identity.role !== cdspRuntimeRole ||
        !(identity.login === cdspRuntimeRole || identity.login.startsWith(`${cdspRuntimeRole}.`)) || !identity.safe) {
        throw new IntegrationReadinessError("privileges");
      }
      const [flags] = await tx<Omit<RuntimeCatalogSnapshot, "columns" | "tableWide">[]>`
        SELECT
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
      const columns = await tx<RuntimeCatalogSnapshot["columns"]>`
        SELECT n.nspname AS schema,c.relname AS "table",a.attname AS column,p.name AS privilege,
          has_column_privilege(c.oid,a.attnum,p.name) AS allowed,
          has_column_privilege(c.oid,a.attnum,p.name||' WITH GRANT OPTION') AS grantable
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        JOIN pg_attribute a ON a.attrelid=c.oid
        CROSS JOIN (VALUES ('SELECT'),('INSERT'),('UPDATE'),('REFERENCES')) p(name)
        WHERE c.relkind IN ('r','p','v','m','f') AND a.attnum>0 AND NOT a.attisdropped
          AND n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND has_schema_privilege(n.oid,'USAGE')`;
      const tableWide = await tx<RuntimeCatalogSnapshot["tableWide"]>`
        SELECT n.nspname AS schema,c.relname AS "table",
          has_table_privilege(c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') AS allowed
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE c.relkind IN ('r','p','v','m','f') AND n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND has_schema_privilege(n.oid,'USAGE')`;
      assertRuntimeCatalog({ ...flags, safeRole: identity.safe, columns, tableWide }, ["cdsp"]);
    });
  } catch {
    throw new CdspPersistenceError("unavailable");
  }
}
