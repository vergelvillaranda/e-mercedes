import "server-only";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "@/db/schema";
let client:ReturnType<typeof postgres>|undefined;
export async function getTupadActionDatabase(){
  const database=process.env.TUPAD_T3_DB,username=process.env.TUPAD_T3_USER,password=process.env.TUPAD_T3_PASSWORD,socket=process.env.TUPAD_T3_SOCKET;
  if(process.env.TUPAD_ACTION_FIXTURE!=="isolated-only"||!/^t3_fixture_[a-f0-9]{10}$/.test(database??"")||username!==database?.replace("t3_fixture_","t3_runtime_")||!/^[a-f0-9]{64}$/.test(password??"")||!/^\/tmp\/e-peso-t3\.[A-Za-z0-9]+\/socket$/.test(socket??""))throw new Error("T3_TEST_RUNTIME_REFUSED");
  client??=postgres({host:socket,database,username,password,ssl:false,prepare:false,max:1,connect_timeout:3,idle_timeout:2,debug:false,onnotice(){}});
  const [identity]=await client`SELECT current_database() AS db,current_user AS who,current_setting('cluster_name') AS marker,inet_server_addr() IS NULL AS local,current_setting('listen_addresses') AS listen,
   (SELECT NOT(rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls OR rolreplication OR rolinherit) FROM pg_roles WHERE rolname=current_user) AS restricted,
   has_database_privilege(current_user,current_database(),'TEMP') AS temp,has_database_privilege(current_user,current_database(),'CREATE') AS ddl,
   has_schema_privilege(current_user,'app','CREATE') AS schema_create,
   EXISTS(SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=current_user)) AS membership`;
  if(identity.db!==database||identity.who!==username||identity.marker!=="epeso_t3_disposable"||!identity.local||identity.listen!==""||!identity.restricted||identity.temp||identity.ddl||identity.schema_create||identity.membership)throw new Error("T3_TEST_CATALOG_REFUSED");
  return drizzle(client,{schema,logger:false});
}

// The normalized production actions use their dedicated runtime boundary.
export async function getTupadRuntimeDatabase(){return getTupadActionDatabase();}
