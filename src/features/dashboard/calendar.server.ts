import 'server-only';
import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {applicationTable} from '@/db/namespace-sql';
import {getTupadRuntimeDatabase} from '@/features/tupad/management/runtime.server';
import {hasPermission,assertPermission} from '@/lib/auth/policy';
import {readAuthorizationSnapshot} from '@/lib/auth/repository';
import type {AuthorizationContext} from '@/lib/auth/types';
import {ACTIVITY_FORM_SCHEMA,CALENDAR_EXPORT_QUERY,activityPayload,type CalendarState,type OfficeActivity} from './calendar-model';
import {calendarDate,calendarDateKey,isReportingMonth,shiftMonth} from './dates';
export function officeCalendarEnabled(){return process.env.DASHBOARD_CALENDAR_ENABLED==='true';}
function inactive(message='Calendar storage is not connected. Activity saving awaits database and permission approval.'):CalendarState{return {ready:false,manage:false,archive:false,events:[],upcoming:[],deleted:[],message};}
const projection=sql`id,title,event_type AS type,to_char(starts_at AT TIME ZONE 'Asia/Manila','YYYY-MM-DD') AS date,to_char(starts_at AT TIME ZONE 'Asia/Manila','HH24:MI') AS time,coalesce(to_char(ends_at AT TIME ZONE 'Asia/Manila','YYYY-MM-DD'),'') AS "endDate",coalesce(to_char(ends_at AT TIME ZONE 'Asia/Manila','HH24:MI'),'') AS "endTime",coalesce(location,'') AS location,coalesce(organizer,'') AS organizer,coalesce(description,'') AS description,starts_at::text AS "startsAt",ends_at::text AS "endsAt",deleted_at::text AS "deletedAt",restore_until::text AS "restoreUntil",(deleted_at IS NOT NULL AND restore_until>now()) AS restorable,version`;
export async function loadOfficeCalendar(context:AuthorizationContext,month:string):Promise<CalendarState>{
 assertPermission(context,'dashboard.view');if(!isReportingMonth(month)||month==='9999-12')throw Error('INVALID_MONTH');
 if(!officeCalendarEnabled())return inactive();
 if(!hasPermission(context,'calendar.view'))return inactive('Calendar access is restricted for this account.');
 try{const db=await getTupadRuntimeDatabase();return await db.transaction(async tx=>{
  const actor=await readAuthorizationSnapshot(tx,context.user.id);assertPermission(actor,'dashboard.view');assertPermission(actor,'calendar.view');
  await tx.execute(sql`SELECT set_config('app.calendar_actor',${actor.user.id},true)`);
  const manage=['SUPER_ADMIN','ADMIN'].includes(actor.role.key)&&hasPermission(actor,'calendar.manage'),archive=actor.role.key==='SUPER_ADMIN'&&manage;
  const events=Array.from(await tx.execute<OfficeActivity>(sql`SELECT ${projection} FROM ${applicationTable('office_activities')} WHERE deleted_at IS NULL AND starts_at<${shiftMonth(month,1)+'-01T00:00:00+08:00'}::timestamptz AND coalesce(ends_at,starts_at)>=${month+'-01T00:00:00+08:00'}::timestamptz ORDER BY starts_at,id LIMIT 201`));
  const upcoming=Array.from(await tx.execute<OfficeActivity>(sql`SELECT ${projection} FROM ${applicationTable('office_activities')} WHERE deleted_at IS NULL AND coalesce(ends_at,starts_at)>=now() ORDER BY starts_at,id LIMIT 5`));
  const deleted=archive?Array.from(await tx.execute<OfficeActivity>(sql`SELECT ${projection} FROM ${applicationTable('office_activities')} WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC,id LIMIT 50`)):[];
  return {ready:true,manage,archive,loadedAt:new Date().toISOString(),events:events.slice(0,200),upcoming,deleted,message:events.length>200?'Showing the first 200 activities for this month.':'Office activities · Asia/Manila.'};
 },{isolationLevel:'repeatable read',accessMode:'read only'});}catch{return inactive('Calendar service unavailable. No sample activities are displayed.');}
}
 export async function exportOfficeCalendar(context:AuthorizationContext,input:unknown){
  const query=CALENDAR_EXPORT_QUERY.parse(input);
  assertPermission(context,'dashboard.view');assertPermission(context,'calendar.view');
  if(!officeCalendarEnabled())throw new Error('CALENDAR_UNAVAILABLE');
  const db=await getTupadRuntimeDatabase();
  return db.transaction(async tx=>{
   const actor=await readAuthorizationSnapshot(tx,context.user.id);assertPermission(actor,'dashboard.view');assertPermission(actor,'calendar.view');
   await tx.execute(sql`SELECT set_config('app.calendar_actor',${actor.user.id},true)`);
   const conditions=[sql`deleted_at IS NULL`,sql`starts_at<${shiftMonth(query.month,1)+'-01T00:00:00+08:00'}::timestamptz`,sql`coalesce(ends_at,starts_at)>=${query.month+'-01T00:00:00+08:00'}::timestamptz`];
   if(query.type!=='All')conditions.push(sql`event_type=${query.type}`);
   if(query.date){
    const next=calendarDate(query.date);next.setDate(next.getDate()+1);
    conditions.push(sql`starts_at<${calendarDateKey(next)+'T00:00:00+08:00'}::timestamptz`);
    conditions.push(sql`coalesce(ends_at,starts_at)>=${query.date+'T00:00:00+08:00'}::timestamptz`);
   }
   const rows=Array.from(await tx.execute<OfficeActivity>(sql`SELECT ${projection} FROM ${applicationTable('office_activities')} WHERE ${sql.join(conditions,sql` AND `)} ORDER BY starts_at,id LIMIT 20001`));
   if(rows.length>20000)throw new Error('CALENDAR_EXPORT_LIMIT');
   return rows;
  },{isolationLevel:'repeatable read',accessMode:'read only'});
 }
const requestSchema=z.strictObject({id:z.uuid(),version:z.number().int().positive(),requestId:z.uuid(),values:ACTIVITY_FORM_SCHEMA.optional()});
export async function writeOfficeActivity(context:AuthorizationContext,action:'create'|'update'|'delete'|'restore',input:unknown){
 if(!officeCalendarEnabled())throw Error('CALENDAR_UNAVAILABLE');
 assertPermission(context,'dashboard.view');assertPermission(context,'calendar.view');assertPermission(context,'calendar.manage');
 if(!['SUPER_ADMIN','ADMIN'].includes(context.role.key)||(['delete','restore'].includes(action)&&context.role.key!=='SUPER_ADMIN'))throw Error('CALENDAR_DENIED');
 const request=requestSchema.parse(input);if(['create','update'].includes(action)&&!request.values)throw Error('INVALID_ACTIVITY');
 const db=await getTupadRuntimeDatabase();return db.transaction(async tx=>{
  const actor=await readAuthorizationSnapshot(tx,context.user.id,true);assertPermission(actor,'dashboard.view');assertPermission(actor,'calendar.view');assertPermission(actor,'calendar.manage');
  if(!['SUPER_ADMIN','ADMIN'].includes(actor.role.key)||(['delete','restore'].includes(action)&&actor.role.key!=='SUPER_ADMIN'))throw Error('CALENDAR_DENIED');
  await tx.execute(sql`SELECT set_config('app.calendar_actor',${actor.user.id},true)`);
  const [result]=await tx.execute<{id:string;version:number}>(sql`SELECT * FROM app.office_activity_write(${action},${request.id}::uuid,${request.version},${request.requestId}::uuid,${JSON.stringify(request.values?activityPayload(request.values):{})}::jsonb)`);
  if(!result)throw Error('ACTIVITY_CHANGED');return result;
 });
}
