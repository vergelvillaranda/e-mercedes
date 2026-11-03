import "server-only";
import type postgres from "postgres";
import { TupadPersistenceError } from "../persistence/errors";

/** Read-only readiness check. No role creation, grants, ownership or fallback. */
export async function verifyTupadRuntimeRole(client:ReturnType<typeof postgres>) {
  const [role]=await client`SELECT current_user AS name, NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolinherit) AS restricted,
    has_schema_privilege(current_user,'app','CREATE') OR has_database_privilege(current_user,current_database(),'CREATE') AS ddl,
    EXISTS(SELECT 1 FROM pg_auth_members WHERE member=r.oid) AS memberships,
    EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='app' AND c.relowner=r.oid) AS owns_tables,
    has_column_privilege(current_user,'app.tupad_people','created_by','INSERT')
      AND has_column_privilege(current_user,'app.tupad_people','contact','UPDATE')
      AND has_column_privilege(current_user,'app.tupad_records','person_id','INSERT')
      AND has_column_privilege(current_user,'app.tupad_records','tupad_id','UPDATE')
      AND has_column_privilege(current_user,'app.tupad_records','application_decision','UPDATE')
      AND has_column_privilege(current_user,'app.tupad_application_decisions','request_id','INSERT')
      AND has_column_privilege(current_user,'app.audit_logs','action','INSERT') AS writes_ready
    FROM pg_roles r WHERE r.rolname=current_user`;
  if(role?.name!=="epeso_tupad_runtime"||!role.restricted||role.ddl||role.owns_tables||role.memberships||!role.writes_ready)throw new TupadPersistenceError("unavailable");
}
