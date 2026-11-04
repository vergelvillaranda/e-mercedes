import { loadEnvConfig } from "@next/env";
import postgres from "postgres";
import { getTableConfig } from "drizzle-orm/pg-core";
loadEnvConfig(process.cwd(),process.env.NODE_ENV!=="production",{info(){},error(){}});
async function main(){
  // Environment must load before schema modules bind their namespace.
  const { applicationNamespace, tupadRuntimeRole }=await import("../src/db/namespace");
  const { tupadPeople,tupadRecords,tupadBatches,tupadApplicationDecisions,tupadCreatorAuthorizations,tupadReviewerAuthorizations }=await import("../src/features/tupad/management/schema");
  const { readDatabaseEnvironment }=await import("../src/db/environment");
  const { readTupadRuntimeConfiguration }=await import("../src/features/tupad/management/runtime-configuration");
  const { verifyTupadRuntimeRole }=await import("../src/features/tupad/management/runtime-policy.server");
  const writer=Boolean(process.env.TUPAD_DATABASE_URL);
  console.info(JSON.stringify({writerConfigured:writer,readerConfigured:Boolean(process.env.TUPAD_READ_DATABASE_URL),authConfigured:Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)}));
  const config=writer?readTupadRuntimeConfiguration(process.env):readDatabaseEnvironment({DATABASE_URL:process.env.TUPAD_READ_DATABASE_URL,DATABASE_SSL_CA:process.env.DATABASE_SSL_CA,NODE_ENV:process.env.NODE_ENV});
  const client=postgres(config.connectionUrl,{ssl:config.ssl,prepare:false,max:1,connect_timeout:10,idle_timeout:2,onnotice(){}});
  try{
    if(writer)await verifyTupadRuntimeRole(client);
    const result=await client.begin('read only',async tx=>{
      const tables=await tx`SELECT count(*)::int AS present, (SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=${tupadRuntimeRole})) AS writer_role_exists FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname=${applicationNamespace} AND c.relkind='r' AND c.relname IN ('tupad_people','tupad_records','tupad_batches','tupad_application_decisions','tupad_creator_authorizations','tupad_reviewer_authorizations')`;
      const columns=await tx`SELECT c.relname AS table_name,a.attname AS column_name FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname=${applicationNamespace} AND a.attnum>0 AND NOT a.attisdropped AND c.relname IN ('tupad_people','tupad_records','tupad_batches','tupad_application_decisions','tupad_creator_authorizations','tupad_reviewer_authorizations')`;
      const present=new Set(columns.map(column=>`${column.table_name}.${column.column_name}`));
      const expectedColumnsPresent=[tupadPeople,tupadRecords,tupadBatches,tupadApplicationDecisions,tupadCreatorAuthorizations,tupadReviewerAuthorizations].every(table=>{
        const config=getTableConfig(table);return config.columns.every(column=>present.has(`${config.name}.${column.name}`));
      });
      const [guards]=await tx`SELECT count(*)::int AS installed FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname=${applicationNamespace} AND NOT t.tgisinternal AND t.tgenabled<>'D' AND ((c.relname='tupad_records' AND t.tgname='tupad_managed_version') OR (c.relname='tupad_application_decisions' AND t.tgname IN ('tupad_decisions_no_changes','tupad_decisions_no_truncate')))`;
      const counts=await tx.unsafe(`SELECT category,participation_kind,count(*)::int AS records FROM "${applicationNamespace}".tupad_records GROUP BY category,participation_kind ORDER BY category,participation_kind`);
      return {tupadTables:tables[0].present,writerRoleExists:tables[0].writer_role_exists,expectedColumnsPresent,recordAndHistoryGuardsInstalled:guards.installed===3,counts};
    });
    console.info(JSON.stringify({readOnly:true,schema:applicationNamespace,...result,writerVerified:writer,foundationUsesSameRestrictedConnection:writer&&process.env.DATABASE_URL===process.env.TUPAD_DATABASE_URL}));
    if(!result.expectedColumnsPresent||!result.recordAndHistoryGuardsInstalled||!writer||process.env.DATABASE_URL!==process.env.TUPAD_DATABASE_URL)process.exitCode=1; // Read-only access is useful but does not certify deployment readiness.
  }finally{await client.end({timeout:2});}
}
main().catch(error=>{
  const code=(error as {code?:unknown})?.code;
  console.error(JSON.stringify({ready:false,error:typeof code==='string'&&/^[A-Z0-9_]{1,30}$/.test(code)?code:'CONFIGURATION_CONNECTION_OR_PRIVILEGE_CHECK_FAILED'}));
  process.exitCode=1;
});
