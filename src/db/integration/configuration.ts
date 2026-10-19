import "server-only";
import { readDatabaseEnvironment } from "../environment";
import { readSupabaseEnvironment } from "@/lib/supabase/environment";

export class IntegrationReadinessError extends Error {
  constructor(public readonly category:"configuration"|"target"|"privileges"|"unavailable") {super("INTEGRATION_RUNTIME_NOT_READY");}
}
export type ApprovedRuntimeTarget = Readonly<{host:string;port:number;database:string;username:string;schema:"app"}>;
/** Proposed runtime process contract, not an environment activation switch.
 * Caller must supply an independently approved target, never derive approval
 * from the same URI. Existing process/configuration is deliberately unchanged. */
export function restrictedRuntimeConfiguration(environment:Record<string,string|undefined>,target:ApprovedRuntimeTarget) {
  try {
    if(target.schema!=="app"||!target.host||!target.database||!target.username||!Number.isInteger(target.port)||target.port<1||target.port>65535)throw new Error();
    // Do not merely avoid selecting these: ordinary runtime must not possess them.
    if(["DATABASE_MIGRATION_URL","SUPABASE_SECRET_KEY","SUPABASE_SERVICE_ROLE_KEY","SUPABASE_SERVICE_KEY"].some(key=>Boolean(environment[key]))||Object.values(environment).some(value=>value?.startsWith("sb_secret_")))throw new Error();
    const configuration=readDatabaseEnvironment(environment,"runtime"),actual=configuration.credentials;
    if(configuration.ssl===false||configuration.ssl.rejectUnauthorized!==true||!actual.password)throw new Error();
    if(actual.host!==target.host||actual.port!==target.port||actual.database!==target.database||actual.user!==target.username)throw new IntegrationReadinessError("target");
    return configuration;
  }catch(error){throw new IntegrationReadinessError(error instanceof IntegrationReadinessError?error.category:"configuration");}
}
export const RUNTIME_ENVIRONMENT_KEYS=Object.freeze(["DATABASE_URL","DATABASE_SSL_CA","NEXT_PUBLIC_SUPABASE_URL","NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY","NODE_ENV"] as const);
/** Offline validation only: no network probe or process.env mutation. Public
 * Auth URL and SQL endpoint each match independent owner-approved identities;
 * a shared pooler hostname by itself is NOT evidence of project isolation. */
export function preparedProviderConfiguration(environment:Record<string,string|undefined>,target:ApprovedRuntimeTarget,approvedAuthOrigin:string) {
  try {
    const database=restrictedRuntimeConfiguration(environment,target),supabase=readSupabaseEnvironment(environment);
    if(supabase.url!==approvedAuthOrigin)throw new IntegrationReadinessError("target");
    return {database,supabase};
  }catch(error){throw new IntegrationReadinessError(error instanceof IntegrationReadinessError?error.category:"configuration");}
}
