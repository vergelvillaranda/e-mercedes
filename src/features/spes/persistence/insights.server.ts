import "server-only";
import { cache } from "react";
import {and,eq,ilike,sql} from "drizzle-orm";
import {requireActiveProfile} from "@/lib/auth/server";
import {assertProgramAccess,canPerformProgramOperation} from "@/lib/auth/policy";
import type {AuthorizationContext} from "@/lib/auth/types";
import {getSpesActionDatabase} from "./action-runtime";
import {spesApplications as records} from "./schema";
import type {SpesTransaction} from "./repository";
import type {SearchProvider} from "@/features/search/providers.server";
import {SEARCH_MODULES} from "@/features/search/model";
import {canManageSpesTrash} from "./lifecycle";
import {activeSpesRecord,spesLifecycleEnabled} from "./active-record.server";
import {applicationTable} from "@/db/namespace-sql";
import {LIVE_NOTIFICATION_PAYLOAD} from "@/features/notifications/model";

async function getSpesReadDatabase() {
 const context=await requireActiveProfile();assertProgramAccess(context,"SPES","spes.view");
 return getSpesActionDatabase();
}
export async function withSpesRead<T>(run:(tx:SpesTransaction)=>Promise<T>) {
 return (await getSpesReadDatabase()).transaction(run,{accessMode:"read only",isolationLevel:"repeatable read"});
}
export const loadSpesCounts = cache(async () => withSpesRead(tx=>tx.select({directory:records.directory,status:records.applicationStatus,year:records.programYear,count:sql<number>`count(*)::int`}).from(records).where(and(eq(records.isTest,false),activeSpesRecord(records.id))).groupBy(records.directory,records.applicationStatus,records.programYear)));
export const spesSearchProvider:SearchProvider={module:SEARCH_MODULES.find(m=>m.program==="SPES")!,async search(context,query,{offset,limit}){
 assertProgramAccess(context,"SPES","spes.view");
 const pattern=`%${query.replace(/[\\%_]/g,"\\$&")}%`;
 return withSpesRead(async tx=>{
  const columns=[records.studentName,records.school,records.assignedEmployer,records.allowance,records.applicationStatus,records.directory,records.programYear,records.course,records.yearLevel,records.contact,records.gender,records.age,records.address,records.barangay,records.parentsOccupation,records.parentsIncome,records.familyAbroad,records.sourceFile,records.sourceSheet,records.sourceNumber];
  const where=and(eq(records.isTest,false),activeSpesRecord(records.id),sql`(${sql.join(columns.map(c=>ilike(sql`${c}::text`,pattern)),sql` OR `)})`);
  const [count]=await tx.select({total:sql<number>`count(*)::int`}).from(records).where(where);
  const rows=await tx.select({id:records.id,name:records.studentName,school:records.school,year:records.programYear,status:records.applicationStatus,directory:records.directory}).from(records).where(where).orderBy(records.studentName,records.id).limit(limit).offset(offset);
  return {total:count.total,hits:rows.map(r=>({key:r.id,title:r.name.slice(0,160),summary:[r.school,r.year].filter(v=>v!=null).join(" · ").slice(0,240),status:`${r.directory} · ${r.status??"Not recorded"}`}))};
 });
}};
export const getSpesNotifications=cache(async (context:AuthorizationContext) => {
 if(!canPerformProgramOperation(context,"SPES","spes.view"))return [];
 return withSpesRead(async tx=>{
  const rows=await tx.execute<{id:string;event:string;actor:string;occurredAt:string;unread:boolean}>(sql`SELECT e.id,e.action AS event,p.full_name AS actor,e.created_at::text AS "occurredAt",n.event_id IS NULL AS unread FROM ${applicationTable("spes_activity_events")} e JOIN ${applicationTable("profiles")} p ON p.id=e.actor_id LEFT JOIN ${applicationTable("spes_notification_reads")} n ON n.event_id=e.id AND n.user_id=${context.user.id}::uuid ${spesLifecycleEnabled()?sql`WHERE NOT EXISTS(SELECT 1 FROM ${applicationTable("spes_lifecycle_events")} l WHERE l.record_id=e.record_id AND l.record_version=e.record_version)`:sql``} ORDER BY e.created_at DESC,e.id DESC LIMIT 50`);
  const lifecycle=spesLifecycleEnabled()&&(canManageSpesTrash(context,"archive")||canManageSpesTrash(context,"restore"))?await tx.execute<{id:string;event:string;actor:string;occurredAt:string;unread:boolean}>(sql`SELECT e.id,e.action AS event,p.full_name AS actor,e.created_at::text AS "occurredAt",n.event_id IS NULL AS unread FROM ${applicationTable("spes_lifecycle_events")} e JOIN ${applicationTable("profiles")} p ON p.id=e.actor_id LEFT JOIN ${applicationTable("spes_lifecycle_reads")} n ON n.event_id=e.id AND n.user_id=${context.user.id}::uuid ORDER BY e.created_at DESC,e.id DESC LIMIT 50`):[];
  return [...rows,...lifecycle].sort((a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt)).slice(0,50).map(r=>LIVE_NOTIFICATION_PAYLOAD.parse({...r,module:"SPES",source:"database",occurredAt:new Date(r.occurredAt).toISOString()}));
 });
});

export async function markSpesNotificationReads(tx:SpesTransaction,context:AuthorizationContext,ids:readonly string[]) {
 assertProgramAccess(context,"SPES","spes.view");if(!ids.length)return;
 if(spesLifecycleEnabled()&&(canManageSpesTrash(context,"archive")||canManageSpesTrash(context,"restore")))await tx.execute(sql`INSERT INTO ${applicationTable("spes_lifecycle_reads")}(user_id,event_id) SELECT ${context.user.id}::uuid,id FROM ${applicationTable("spes_lifecycle_events")} WHERE id IN(${sql.join(ids.map(id=>sql`${id}::uuid`),sql`,`)}) ON CONFLICT DO NOTHING`);
 await tx.execute(sql`INSERT INTO ${applicationTable("spes_notification_reads")}(user_id,event_id) SELECT ${context.user.id}::uuid,id FROM ${applicationTable("spes_activity_events")} WHERE id IN(${sql.join(ids.map(id=>sql`${id}::uuid`),sql`,`)}) ON CONFLICT DO NOTHING`);
}
