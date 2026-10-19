import "server-only";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "@/db/schema";

let client: ReturnType<typeof postgres> | undefined;
export async function getJobReferralActionDatabase() {
  const database = process.env.JOB_REFERRALS_FIXTURE_DATABASE, username = process.env.JOB_REFERRALS_FIXTURE_RUNTIME, password = process.env.JOB_REFERRALS_FIXTURE_PASSWORD;
  if (process.env.JOB_REFERRALS_ACTION_FIXTURE !== "isolated-only" || !Reflect.get(globalThis, Symbol.for("epeso.job_referrals.fixture.egress")) ||
      !/^jr_fixture_[a-f0-9]{10}$/.test(database ?? "") || username !== database?.replace("jr_fixture_", "jr_runtime_") || !/^[a-f0-9]{64}$/.test(password ?? "")) throw new Error("JOB_REFERRALS_ISOLATED_DB_CONFIGURATION_REFUSED");
  const options: postgres.Options<Record<string, postgres.PostgresType>> & { max_pipeline: number } = {
    host: "/tmp/e-peso-lp-socket.H50yECIx/s", database, username, password,
    ssl: false, prepare: false, max: 1, max_pipeline: 1, connect_timeout: 3, idle_timeout: 2, debug: false, onnotice() {},
    connection: { application_name: "e-peso-job-referrals-next", TimeZone: "UTC", statement_timeout: 10000, lock_timeout: 5000 },
  };
  client ??= postgres(options);
  const [guard] = await client`SELECT current_setting('cluster_name') AS marker,current_database() AS db,current_user AS who,
    inet_server_addr() IS NULL AS local,current_setting('listen_addresses') AS listen,
    (SELECT NOT(rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolbypassrls OR rolreplication) FROM pg_roles WHERE rolname=current_user) AS restricted,
    NOT has_database_privilege(current_user,current_database(),'CREATE') AND NOT has_database_privilege(current_user,current_database(),'TEMP') AS ddl_denied,
    NOT has_schema_privilege(current_user,'app','CREATE') AS schema_ddl_denied,
    NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=current_user)) AS no_memberships`;
  if (guard.marker !== "e_peso_lp_9ktimlx0" || guard.db !== database || guard.who !== username || !guard.local || guard.listen !== "" ||
      !guard.restricted || !guard.ddl_denied || !guard.schema_ddl_denied || !guard.no_memberships) throw new Error("JOB_REFERRALS_ISOLATED_DB_TARGET_REFUSED");
  return drizzle(client, { schema, logger: false });
}
