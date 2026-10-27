import "server-only";
import type postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { z } from "zod";
import * as foundation from "@/db/schema";
import { preparedProviderConfiguration, type ApprovedRuntimeTarget } from "@/db/integration/configuration";
import type { AuthenticatedUser } from "@/lib/auth/types";
import type { TupadTransaction } from "../persistence/repository";
import { sanitizeTupadFailure, TupadPersistenceError, type PersistenceResult } from "../persistence/errors";
import { managedContext } from "./service";
import { tupadActivationPlan } from "./activation-plan";
import { assertDisposableTupadClient, verifyTupadRestrictedCatalog, verifyTupadInstalledGuards, type DisposableTupadTarget, type TupadColumnRights } from "./restricted-catalog";
import { TUPAD_RUNTIME_RIGHTS, TUPAD_READONLY_RIGHTS } from "./runtime-privileges";
import { tupadListQuery, tupadDetailQuery } from "./read-model";
import { createTupadReadRepository } from "./read-repository";
import { assertIsolatedBoundedClient, validateBoundedRuntimeApproval, verifyIsolatedBoundedCatalog, type BoundedRuntimeApproval } from "./bounded-runtime-gate";

/** Offline hosted preparation ONLY. No connection or activation/env fallback. */
export function prepareTupadReadConfiguration(environment:Record<string,string|undefined>,target:ApprovedRuntimeTarget,approvedAuthOrigin:string){
  try{
    const configuration=preparedProviderConfiguration(environment,target,approvedAuthOrigin);
    if(configuration.database.ssl===false||!configuration.database.ssl.ca||!configuration.database.ssl.rejectUnauthorized)throw new Error();
    return configuration;
  }catch{throw new TupadPersistenceError("unavailable");}
}
/** Prepared DB-backed adapter, not wired into the synthetic pages. All calls
 * attest the supplied disposable client and reload real SQL authorization in a
 * read-only snapshot. No arbitrary URL, user-supplied claims or cached grants. */
type ReaderArguments={client:postgres.Sql;target:DisposableTupadTarget;root:string;getVerifiedUser:()=>Promise<AuthenticatedUser>};
function isolatedReader({client,target,root,getVerifiedUser}:ReaderArguments,rights:Readonly<Record<string,TupadColumnRights>>,contract?:{approval:BoundedRuntimeApproval}){
  async function read<T,R>(input:unknown,schema:z.ZodType<T>,operation:(tx:TupadTransaction,value:T)=>Promise<R>):Promise<PersistenceResult<R>>{
    try{
      const user=await getVerifiedUser();
      if(!z.uuid().safeParse(user?.id).success)throw new TupadPersistenceError("denied");
      const value=schema.safeParse(input);if(!value.success)throw new TupadPersistenceError("validation");
      if(contract){validateBoundedRuntimeApproval(contract.approval);assertIsolatedBoundedClient(client,target,"read");}
      else assertDisposableTupadClient(client,target);
      tupadActivationPlan(root);
      return {ok:true as const,data:await drizzle(client,{schema:foundation,logger:false}).transaction(async tx=>{
        if(contract)await verifyIsolatedBoundedCatalog(tx,target,contract.approval,"read");
        else await verifyTupadRestrictedCatalog(tx,target,rights);
        await verifyTupadInstalledGuards(tx,target);
        await managedContext(tx,user.id,{lockProfile:false});
        return operation(tx,value.data);
      },{accessMode:"read only",isolationLevel:"repeatable read"})};
    }catch(error){return {ok:false as const,error:sanitizeTupadFailure(error)};}
  }
  return {
    list:(input:unknown)=>read(input,tupadListQuery,(tx,value)=>createTupadReadRepository(tx).list(value)),
    get:(input:unknown)=>read(input,tupadDetailQuery,async(tx,value)=>{
      const record=await createTupadReadRepository(tx).get(value.id,value.directory);if(!record)throw new TupadPersistenceError("not_found");return record;
    }),
  };
}

// Keep the previously tested read/write-runtime reader unchanged. The new
// read-only identity must pass an EXACT SELECT-only catalog, not its superset.
export function createIsolatedTupadReader(args:ReaderArguments){return isolatedReader(args,TUPAD_RUNTIME_RIGHTS);}
export function createIsolatedTupadReadonlyReader(args:ReaderArguments){return isolatedReader(args,TUPAD_READONLY_RIGHTS);}
/** Separate local opt-in; existing readers/strict importer gates are unchanged.
 * No actual hosted exception manifest is bundled, inferred or auto-approved. */
export function createIsolatedContractTupadReader(args:ReaderArguments&{approval:BoundedRuntimeApproval}){
  return isolatedReader(args,TUPAD_READONLY_RIGHTS,{approval:args.approval});
}

