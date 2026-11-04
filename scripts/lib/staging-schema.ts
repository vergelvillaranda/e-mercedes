import { readFileSync } from "node:fs";

/** Builds a fresh staging namespace from reviewed structure, never a data dump. */
export function stagingSchemaSetupSql() {
  const staging = (text: string) => text.replace(/\bapp\b/g, "app_staging").replace(/\bepeso_tupad_runtime\b/g, "epeso_tupad_staging_runtime");
  const files = [
    "drizzle/0000_database_foundation.sql", "drizzle/0001_foundation_guards.sql",
    "src/features/tupad/management/migrations/0001_tupad_management_candidate.sql",
    "src/features/tupad/management/migrations/0002_tupad_application_decisions_candidate.sql",
    "scripts/tupad-runtime-grants.sql",
    "src/features/tupad/management/migrations/0004_tupad_applicant_lifecycle.sql",
  ];
  const bodies=files.map(file=>{
    let text=readFileSync(file,"utf8");
    if(file.endsWith("0001_foundation_guards.sql"))text=text.replaceAll(', "drizzle"','').replaceAll(', drizzle','');
    if(file==="scripts/tupad-runtime-grants.sql")text=text.replace(/^BEGIN;\s*$/gm,"").replace(/^COMMIT;\s*$/gm,"");
    return `-- Source: ${file}\n${staging(text)}`;
  });
  bodies.splice(2,0,"CREATE TYPE app_staging.tupad_status AS ENUM ('Pending','Approved','Released','Completed');");
  const body=bodies.join("\n");
  if(/\bapp\s*\.|"app"|\bSCHEMA\s+app\b|\bdrizzle\b/.test(body.replace(/--[^\n]*/g,"")))throw new Error("STAGING_NAMESPACE_BOUNDARY_FAILED");
  const privacy=`
DO $privacy$ DECLARE role_name text; BEGIN
 FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','authenticator') LOOP
  EXECUTE format('REVOKE ALL ON SCHEMA app_staging FROM %I',role_name);
  EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA app_staging FROM %I',role_name);
  EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app_staging FROM %I',role_name);
 END LOOP;
END; $privacy$;
`;
  return body+privacy+`\nREVOKE ALL ON SCHEMA app_staging FROM PUBLIC;\nREVOKE EXECUTE ON FUNCTION app_staging.tupad_process_expired_applicants(integer) FROM epeso_tupad_staging_runtime;\n`;
}
