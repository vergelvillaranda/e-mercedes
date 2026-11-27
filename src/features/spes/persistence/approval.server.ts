import "server-only";
import {sql} from "drizzle-orm";
import {z} from "zod";
import type {Database} from "@/db/connection";
import {applicationTable} from "@/db/namespace-sql";
import {readAuthorizationSnapshot} from "@/lib/auth/repository";
import {assertProgramAccess} from "@/lib/auth/policy";
import {spesLifecycleEnabled} from "./active-record.server";
export function spesApprovalEnabled(){return spesLifecycleEnabled()&&process.env.SPES_APPROVAL_ENABLED==='true';}
export async function approveSpesApplicant(db:Database,user:{id:string},input:unknown){
 if(!spesApprovalEnabled())throw Error('APPROVAL_UNAVAILABLE');
 const data=z.strictObject({id:z.uuid(),expectedVersion:z.number().int().positive(),requestId:z.uuid()}).parse(input);
 return db.transaction(async tx=>{
  const context=await readAuthorizationSnapshot(tx,user.id,true);
  assertProgramAccess(context,'SPES','spes.view');assertProgramAccess(context,'SPES','spes.update');
  if(context.role.key!=='SUPER_ADMIN')throw Error('APPROVAL_DENIED');
  const [result]=await tx.execute<{id:string;version:number}>(sql`SELECT * FROM ${applicationTable('spes_approve_applicant')}(${user.id}::uuid,${data.id}::uuid,${data.expectedVersion},${data.requestId}::uuid)`);
  if(!result)throw Error('APPROVAL_CONFLICT');return result;
 },{isolationLevel:'repeatable read'});
}
