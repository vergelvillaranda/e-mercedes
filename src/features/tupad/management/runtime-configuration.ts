import { readDatabaseEnvironment } from "@/db/environment";

/** Accept the dedicated role directly or the Supavisor role.project username. */
export function readTupadRuntimeConfiguration(environment: Record<string,string|undefined>) {
  const configuration=readDatabaseEnvironment({DATABASE_URL:environment.TUPAD_DATABASE_URL,DATABASE_SSL_CA:environment.DATABASE_SSL_CA,NODE_ENV:environment.NODE_ENV});
  if(!/^epeso_tupad_runtime(?:\.[a-z0-9_-]+)?$/.test(configuration.credentials.user)||!configuration.credentials.password) {
    throw new Error("TUPAD_DATABASE_URL requires the restricted TUPAD application role and its private password.");
  }
  return configuration;
}
