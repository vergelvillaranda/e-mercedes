import "server-only";
import type postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { z } from "zod";
import * as schema from "@/db/schema";
import type { AuthenticatedUser } from "@/lib/auth/types";
import { createSpesPersistenceService } from "@/features/spes/persistence/service";
import { sanitizeSpesFailure, type SpesPersistenceResult } from "@/features/spes/persistence/errors";
import { verifyIsolatedRuntime, type IsolatedRuntimeApproval } from "./runtime-gate";

/** Prepared representative binding for isolated tests, never selected by an
 * environment flag or an app route. No connection factory, maintenance fallback
 * or identity-admin SDK. Services still recheck ACTIVE/grants/assignments in SQL.
 * Every operation re-attests: a previous check is not a perpetual capability. */
export function isolatedSpesBinding(client:postgres.Sql,approval:IsolatedRuntimeApproval,getVerifiedUser:()=>Promise<AuthenticatedUser>) {
  type Service=ReturnType<typeof createSpesPersistenceService>;
  async function execute<T>(run:(service:Service)=>Promise<SpesPersistenceResult<T>>):Promise<SpesPersistenceResult<T>> {
    try {
      const user=await getVerifiedUser();
      if(!z.uuid().safeParse(user?.id).success)return {ok:false,error:"denied"};
      await verifyIsolatedRuntime(client,approval,["spes"]);
      return await run(createSpesPersistenceService({db:drizzle(client,{schema,logger:false}),getVerifiedUser:async()=>user}));
    }catch(error){return {ok:false,error:sanitizeSpesFailure(error)};}
  }
  return {createApplication:(input:unknown)=>execute(service=>service.createApplication(input)),
    updateApplication:(input:unknown)=>execute(service=>service.updateApplication(input)),
    get:(input:unknown)=>execute(service=>service.get(input)),list:(input:unknown)=>execute(service=>service.list(input))};
}
