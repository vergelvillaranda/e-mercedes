import postgres from "postgres";
import { readTupadRuntimeConfiguration } from "../src/features/tupad/management/runtime-configuration";
import { verifyTupadRuntimeRole } from "../src/features/tupad/management/runtime-policy.server";

/** Schedule hourly in the STAGING operator's scheduler. No .env loading,
 * maintenance fallback, imports, runtime grants, or approval creation. */
async function main() {
  const ref=process.env.TUPAD_STAGING_PROJECT_REF;
  if(process.env.VERCEL_ENV==="production"||!ref||!/^[a-z0-9]{20}$/.test(ref)||ref==="dmxsxayvyvivxvvxvodx")throw new Error("STAGING_TARGET_REQUIRED");
  const configuration=readTupadRuntimeConfiguration({TUPAD_DATABASE_URL:process.env.TUPAD_RETENTION_DATABASE_URL,DATABASE_SSL_CA:process.env.DATABASE_SSL_CA,NODE_ENV:"production"});
  const target=new URL(configuration.connectionUrl);
  if(![`${ref}.supabase.co`,`db.${ref}.supabase.co`].includes(target.hostname)&&!(target.hostname.endsWith('.pooler.supabase.com')&&decodeURIComponent(target.username)===`epeso_tupad_runtime.${ref}`))throw new Error("STAGING_TARGET_MISMATCH");
  const client=postgres(configuration.connectionUrl,{ssl:configuration.ssl,prepare:false,max:1,connect_timeout:10,onnotice(){}});
  try {
    await verifyTupadRuntimeRole(client);
    const [result]=await client`SELECT * FROM app.tupad_process_expired_applicants(100)`;
    console.info(JSON.stringify({permanentlyDeleted:result.permanently_deleted,retentionHeld:result.held}));
  }finally{await client.end({timeout:2});}
}
main().catch(()=>{console.error("TUPAD retention processing failed or staging target was not verified. Details withheld.");process.exitCode=1;});
