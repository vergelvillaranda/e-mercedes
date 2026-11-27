import "server-only";
import { z } from "zod";
import { sql } from "drizzle-orm";
import type { Database } from "@/db/connection";
import { readAuthorizationSnapshot } from "@/lib/auth/repository";
import { applicationTable } from "@/db/namespace-sql";
import { canManageSpesTrash, type SpesTrashRow } from "./lifecycle";
import { spesLifecycleEnabled } from "./active-record.server";
import { SpesPersistenceError, sanitizeSpesFailure } from "./errors";

const inputSchema=z.strictObject({id:z.uuid(),expectedVersion:z.number().int().positive()});
export async function moveSpesApplicant(db:Database,user:{id:string},action:"archive"|"restore",input:unknown){
 try{
  if(!spesLifecycleEnabled())throw new SpesPersistenceError("unavailable");
  const parsed=inputSchema.safeParse(input);if(!parsed.success)throw new SpesPersistenceError("validation");
  const data=await db.transaction(async tx=>{
   const context=await readAuthorizationSnapshot(tx,user.id,true);
   if(!canManageSpesTrash(context,action))throw new SpesPersistenceError("denied");
   const [row]=await tx.execute<{id:string;version:number}>(sql`SELECT * FROM ${applicationTable("spes_move_applicant")}(${user.id}::uuid,${parsed.data.id}::uuid,${parsed.data.expectedVersion},${action==='restore'})`);
   if(!row)throw new SpesPersistenceError("conflict");return {id:row.id,version:row.version};
  },{isolationLevel:"repeatable read"});
  return {ok:true as const,data};
 }catch(error){return {ok:false as const,error:sanitizeSpesFailure(error)};}
}
export async function readSpesTrash(db:Pick<Database,"execute">,includeApproved:boolean):Promise<SpesTrashRow[]>{
 const rows=await db.execute<SpesTrashRow>(sql`SELECT r.id,r.student_name AS name,r.version,actor.full_name AS "deletedBy",t.deleted_at::text AS "deletedAt",t.expires_at::text AS "expiresAt" FROM ${applicationTable("spes_applicant_trash")} t JOIN ${applicationTable("spes_applications")} r ON r.id=t.record_id JOIN ${applicationTable("profiles")} actor ON actor.id=t.deleted_by WHERE t.restored_at IS NULL AND (${includeApproved} OR r.directory='Applicants') ORDER BY t.deleted_at DESC,r.id LIMIT 50`);
 return Array.from(rows).map(r=>({...r,deletedAt:new Date(r.deletedAt).toISOString(),expiresAt:new Date(r.expiresAt).toISOString()}));
}
