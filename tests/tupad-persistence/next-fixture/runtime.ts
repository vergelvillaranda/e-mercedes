import "server-only";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "@/db/schema";

let client:ReturnType<typeof postgres>|undefined;
export async function getTupadActionDatabase() {
  const database=process.env.TUPAD_FIXTURE_DATABASE,username=process.env.TUPAD_FIXTURE_RUNTIME,password=process.env.TUPAD_FIXTURE_PASSWORD;
  if(process.env.TUPAD_ACTION_FIXTURE!=="isolated-only"||!/^tp_fixture_[a-f0-9]{10}$/.test(database??"")||
    username!==database?.replace("tp_fixture_","tp_runtime_")||!/^[a-f0-9]{64}$/.test(password??""))throw new Error("ISOLATED_DB_CONFIGURATION_REFUSED");
  const options:postgres.Options<Record<string,postgres.PostgresType>>&{max_pipeline:number}={host:"/tmp/e-peso-lp-socket.H50yECIx/s",database,username,password,ssl:false,prepare:false,max:1,max_pipeline:1,
    connect_timeout:3,idle_timeout:2,onnotice(){},debug:false,connection:{application_name:"e-peso-tupad-next",TimeZone:"UTC"}};
  client??=postgres(options);
  const [guard]=await client`SELECT current_setting('cluster_name') AS marker,current_database() AS db,current_user AS who,
    inet_server_addr() IS NULL AS local,current_setting('listen_addresses') AS listen,
    (SELECT NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls OR rolreplication) FROM pg_roles WHERE rolname=current_user) AS restricted`;
  if(guard.marker!=="e_peso_lp_9ktimlx0"||guard.db!==database||guard.who!==username||!guard.local||guard.listen!==""||!guard.restricted)
    throw new Error("ISOLATED_DB_TARGET_REFUSED");
  return drizzle(client,{schema,logger:false});
}
