import 'server-only';
import {cache} from 'react';
import {sql,type SQL} from 'drizzle-orm';
import {getTupadRuntimeDatabase} from '@/features/tupad/management/runtime.server';
import {applicationTable} from '@/db/namespace-sql';
import {readAuthorizationSnapshot} from '@/lib/auth/repository';
import {AccessError} from '@/lib/auth/policy';
import type {AuthorizationContext} from '@/lib/auth/types';
import {childLaborAccountEligible} from './access';
import {childLaborQuery,childLaborWrite,childLaborPayload,type ChildLaborPage,type ChildLaborQuery,type ChildLaborRecord,type ChildLaborDetail,type ChildLaborHistory} from './model';
const projection=sql`r.id,CASE WHEN m.corrected THEN m.correction->>'fullName' ELSE r.full_name END AS "fullName",CASE WHEN m.corrected THEN (m.correction->>'age')::integer ELSE r.age END AS age,CASE WHEN m.corrected THEN m.correction->>'gender' ELSE r.gender END AS gender,CASE WHEN m.corrected THEN m.correction->>'barangay' ELSE r.barangay END AS barangay,CASE WHEN m.corrected THEN m.correction->>'natureOfWork' ELSE r.nature_of_work END AS "natureOfWork",r.origin,r.created_by::text AS "createdBy",r.created_at::text AS "createdAt",m.version,m.corrected,m.deleted_at::text AS "deletedAt",m.restore_until::text AS "restoreUntil",m.deleted_by::text AS "deletedBy",m.delete_reason AS "deleteReason"`;
const effective=()=>sql`(SELECT ${projection} FROM ${applicationTable('child_labor_records')} r JOIN ${applicationTable('child_labor_management')} m ON m.record_id=r.id) AS records`;
type Tx=Parameters<Parameters<Awaited<ReturnType<typeof getTupadRuntimeDatabase>>['transaction']>[0]>[0];
async function authorized<T>(context:AuthorizationContext,readOnly:boolean,run:(tx:Tx,fresh:AuthorizationContext,scope:string)=>Promise<T>):Promise<T>{
 if(!childLaborAccountEligible(context))throw new AccessError('forbidden');
 const db=await getTupadRuntimeDatabase();return db.transaction(async tx=>{
  const fresh=await readAuthorizationSnapshot(tx,context.user.id,!readOnly);
  if(!childLaborAccountEligible(fresh))throw new AccessError('forbidden');
  await tx.execute(sql`SELECT set_config('app.child_labor_actor',${fresh.user.id},true)`);
  const [grant]=await tx.execute<{scope:string|null}>(sql`SELECT ${applicationTable('child_labor_access_scope')}() AS scope`);
  if(!grant?.scope)throw new AccessError('forbidden');
  return run(tx,fresh,grant.scope);
 },{accessMode:readOnly?'read only':'read write',isolationLevel:'repeatable read'});
}
/** Request scoped, no protected records in a cross-user cache. Grant revision participates in private router scope. */
export const childLaborAccessScope=cache(async(context:AuthorizationContext)=>{
 if(!childLaborAccountEligible(context))return null;
 try{return await authorized(context,true,async(_tx,_fresh,scope)=>scope);}catch{return null;}
});
export async function assertChildLaborAccess(context:AuthorizationContext){if(!await childLaborAccessScope(context))throw new AccessError('forbidden');return context;}
function filters(q:ChildLaborQuery){const conditions:SQL[]=[q.view==='archived'?sql`"deletedAt" IS NOT NULL`:sql`"deletedAt" IS NULL`];
 if(q.search){const pattern='%'+q.search.replace(/[\\%_]/g,'\\$&')+'%';conditions.push(sql`("fullName" ILIKE ${pattern} OR id::text ILIKE ${pattern})`);}
 if(q.gender)conditions.push(sql`gender=${q.gender}`);if(q.barangay)conditions.push(sql`barangay=${q.barangay}`);if(q.natureOfWork)conditions.push(sql`"natureOfWork"=${q.natureOfWork}`);if(q.minAge!==undefined)conditions.push(sql`age>=${q.minAge}`);if(q.maxAge!==undefined)conditions.push(sql`age<=${q.maxAge}`);return sql.join(conditions,sql` AND `);
}
function order(q:ChildLaborQuery){const column={name:sql`"fullName"`,age:sql`age`,barangay:sql`barangay`,work:sql`"natureOfWork"`,created:sql`"createdAt"`}[q.sort];return sql`${column} ${q.direction==='asc'?sql`ASC`:sql`DESC`} NULLS LAST,id`;}
export async function readChildLaborPage(context:AuthorizationContext,input:unknown):Promise<ChildLaborPage>{const query=childLaborQuery.parse(input);return authorized(context,true,async tx=>{
 const [total]=await tx.execute<{n:number}>(sql`SELECT count(*)::int AS n FROM ${effective()} WHERE ${filters(query)}`);
 const rows=Array.from(await tx.execute<ChildLaborRecord>(sql`SELECT * FROM ${effective()} WHERE ${filters(query)} ORDER BY ${order(query)} LIMIT ${query.pageSize} OFFSET ${(query.page-1)*query.pageSize}`));
 const [counts]=await tx.execute<{total:number;active:number;archived:number}>(sql`SELECT count(*)::int AS total,count(*) FILTER(WHERE "deletedAt" IS NULL)::int AS active,count(*) FILTER(WHERE "deletedAt" IS NOT NULL)::int AS archived FROM ${effective()}`);
 const metadata=Array.from(await tx.execute<{gender:string|null;barangay:string|null;natureOfWork:string|null}>(sql`SELECT DISTINCT gender,barangay,"natureOfWork" FROM ${effective()} WHERE "deletedAt" IS NULL`));
 const unique=(key:'gender'|'barangay'|'natureOfWork')=>[...new Set(metadata.map(r=>r[key]).filter((v):v is string=>!!v))].sort();
 return {rows,total:total.n,query,counts,options:{genders:unique('gender'),barangays:unique('barangay'),work:unique('natureOfWork')},reference:new Date().toISOString()};
});}
export async function readChildLaborDetail(context:AuthorizationContext,id:string){return authorized(context,true,async tx=>{const [r]=await tx.execute<ChildLaborDetail>(sql`SELECT ${projection},r.original_values AS "originalValues",r.source_file AS "sourceFile",r.source_sha256 AS "sourceSha256",r.source_sheet AS "sourceSheet",r.source_row AS "sourceRow",r.source_number AS "sourceNumber" FROM ${applicationTable('child_labor_records')} r JOIN ${applicationTable('child_labor_management')} m ON m.record_id=r.id WHERE r.id=${id}::uuid`);if(!r)throw new AccessError('forbidden');return r;});}
export async function readChildLaborHistory(context:AuthorizationContext,id:string,page:number){return authorized(context,true,async tx=>{const [total]=await tx.execute<{n:number}>(sql`SELECT count(*)::int AS n FROM ${applicationTable('child_labor_history')} WHERE record_id=${id}::uuid`);const rows=Array.from(await tx.execute<ChildLaborHistory>(sql`SELECT request_id::text AS "requestId",operation AS action,actor_id::text AS "actorId",created_at::text AS "createdAt",reason,version,before_state AS "beforeState",after_state AS "afterState" FROM ${applicationTable('child_labor_history')} WHERE record_id=${id}::uuid ORDER BY version DESC LIMIT 50 OFFSET ${(page-1)*50}`));return {rows,total:total.n,page};});}
export async function writeChildLabor(context:AuthorizationContext,input:unknown){const q=childLaborWrite.parse(input);return authorized(context,false,async tx=>{
 const body=q.action==='create'?{values:childLaborPayload(q.values)}:q.action==='edit'?{values:childLaborPayload(q.values),reason:q.reason}:q.action==='archive'?{reason:q.reason,confirmed:q.confirmed}:{};
 const [row]=await tx.execute<{id:string;version:number}>(sql`SELECT * FROM ${applicationTable('child_labor_write')}(${q.action},${q.id}::uuid,${q.expectedVersion},${q.requestId}::uuid,${JSON.stringify(body)}::jsonb)`);if(!row)throw Error('NOT_CONFIRMED');return row;
});}
/** Complete filtered export in bounded pages within one authorization/snapshot transaction. */
export async function exportChildLabor(context:AuthorizationContext,input:unknown){const q=childLaborQuery.parse(input);return authorized(context,true,async tx=>{const result:ChildLaborRecord[]=[];for(let offset=0;;offset+=250){const rows=Array.from(await tx.execute<ChildLaborRecord>(sql`SELECT * FROM ${effective()} WHERE ${filters(q)} ORDER BY ${order(q)} LIMIT 250 OFFSET ${offset}`));result.push(...rows);if(rows.length<250)break;}return result;});}
