import "server-only";
import { applicationNamespace, tupadRuntimeRole } from "@/db/namespace";
import type postgres from "postgres";
import { TupadPersistenceError } from "../persistence/errors";

/** Read-only readiness check. No role creation, grants, ownership or fallback. */
export async function verifyTupadRuntimeRole(client:ReturnType<typeof postgres>) {
  const [role]=await client`SELECT current_user AS name, NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolinherit) AS restricted,
    has_schema_privilege(current_user,${applicationNamespace},'CREATE') OR has_database_privilege(current_user,current_database(),'CREATE') AS ddl,
    EXISTS(SELECT 1 FROM pg_auth_members WHERE member=r.oid) AS memberships,
    EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=${applicationNamespace} AND c.relowner=r.oid) AS owns_tables,
    has_column_privilege(current_user,${`${applicationNamespace}.tupad_people`},'created_by','INSERT')
      AND has_column_privilege(current_user,${`${applicationNamespace}.tupad_people`},'contact','UPDATE')
      AND has_column_privilege(current_user,${`${applicationNamespace}.tupad_records`},'person_id','INSERT')
      AND has_column_privilege(current_user,${`${applicationNamespace}.tupad_records`},'tupad_id','UPDATE')
      AND has_column_privilege(current_user,${`${applicationNamespace}.tupad_records`},'application_decision','UPDATE')
      AND has_column_privilege(current_user,${`${applicationNamespace}.tupad_application_decisions`},'request_id','INSERT')
      AND has_column_privilege(current_user,${`${applicationNamespace}.audit_logs`},'action','INSERT') AS writes_ready
    FROM pg_roles r WHERE r.rolname=current_user`;
  if(applicationNamespace === "app_staging") {
    const [access]=await client`SELECT has_schema_privilege(current_user,'app','USAGE') AS production_access,
      has_table_privilege(current_user,(SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='app' AND c.relname='tupad_records'),'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS production_records,
      has_table_privilege(current_user,'app_staging.tupad_records','DELETE,TRUNCATE') AS direct_delete`;
    if(access.production_access||access.production_records||access.direct_delete)throw new TupadPersistenceError("unavailable");
  }
  if(role?.name!==tupadRuntimeRole||!role.restricted||role.ddl||role.owns_tables||role.memberships||!role.writes_ready)throw new TupadPersistenceError("unavailable");
}
