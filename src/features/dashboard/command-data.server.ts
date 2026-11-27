import "server-only";
import {sql} from "drizzle-orm";
import type {AuthorizationContext} from "@/lib/auth/types";
import {assertPermission,canPerformProgramOperation} from "@/lib/auth/policy";
import {isSpesStagingEnabled} from "@/config/release";
import {loadTupadCounts} from "@/features/tupad/management/live-records.server";
import {summarizeTupadCounts} from "@/features/tupad/management/live-summary";
import {loadSpesCounts} from "@/features/spes/persistence/insights.server";
import {getTupadRuntimeDatabase} from "@/features/tupad/management/runtime.server";
import {applicationTable} from "@/db/namespace-sql";
import {activeSpesRecord} from "@/features/spes/persistence/active-record.server";
import {activeTupadRecord} from "@/features/tupad/management/active-record.server";
import {getTupadNotifications} from "@/features/notifications/live.server";
import {getSpesNotifications} from "@/features/spes/persistence/insights.server";
import {notificationPresentation} from "@/features/notifications/model";
import {shiftMonth,isReportingMonth} from "./dates";
import type {CommandMetrics,ApplicantSeries} from "./command-model";

export async function getCommandMetrics(context:AuthorizationContext):Promise<CommandMetrics>{
 assertPermission(context,"dashboard.view");
 const programs:CommandMetrics["programs"]=[];
 await Promise.all([
  canPerformProgramOperation(context,"TUPAD","tupad.view")?(async()=>{try{const totals=summarizeTupadCounts(await loadTupadCounts());programs.push({program:"TUPAD",applicants:totals.applicants,beneficiaries:totals.beneficiaries});}catch{programs.push({program:"TUPAD",applicants:null,beneficiaries:null});}})():null,
  isSpesStagingEnabled()&&canPerformProgramOperation(context,"SPES","spes.view")?(async()=>{try{const rows=await loadSpesCounts();const count=(directory:string,status?:string)=>rows.filter(r=>r.directory===directory&&(!status||r.status===status)).reduce((n,r)=>n+r.count,0);programs.push({program:"SPES",applicants:count("Applicants"),beneficiaries:count("Beneficiaries"),completed:count("Beneficiaries","Completed")});}catch{programs.push({program:"SPES",applicants:null,beneficiaries:null,completed:null});}})():null,
 ]);
 programs.sort((a,b)=>b.program.localeCompare(a.program));
 const ready=programs.filter(p=>p.applicants!==null);
 return {programs,categories:ready.length?{state:"available",source:"verified",value:ready.map(p=>({program:p.program,label:p.program,applications:p.applicants!}))}:{state:"unavailable",reason:"No accessible applicant directory is currently available."}};
}

/** One bounded aggregate query. Import timestamps never become application dates. */
export async function getApplicantSeries(context:AuthorizationContext,period:string):Promise<ApplicantSeries>{
 assertPermission(context,"dashboard.view");if(!isReportingMonth(period))throw Error("INVALID_REPORTING_MONTH");
 const tupad=canPerformProgramOperation(context,"TUPAD","tupad.view"),spes=isSpesStagingEnabled()&&canPerformProgramOperation(context,"SPES","spes.view");
 const programs=[...(tupad?["TUPAD"]:[]),...(spes?["SPES"]:[])],unavailable={trends:{state:"unavailable" as const,reason:"Monthly applicant data is unavailable for your access or connection."},tupadThisMonth:null,programs};
 if(!programs.length)return unavailable;
 const start=shiftMonth(period,-5),end=shiftMonth(period,1);
 const sources=[
  ...(tupad?[sql`SELECT 'TUPAD' AS program,r.created_at FROM ${applicationTable("tupad_records")} r WHERE r.participation_kind='MANUAL_ENTRY' AND (CASE WHEN r.application_decision='Approved' THEN 'Beneficiaries' ELSE r.category END)='Applicants' AND ${activeTupadRecord()} AND r.created_at>=(${start+'-01'}::date::timestamp AT TIME ZONE 'Asia/Manila') AND r.created_at<(${end+'-01'}::date::timestamp AT TIME ZONE 'Asia/Manila')`]:[]),
  ...(spes?[sql`SELECT 'SPES' AS program,s.created_at FROM ${applicationTable("spes_applications")} s WHERE NOT s.is_test AND s.directory='Applicants' AND s.source_sha256 IS NULL AND ${activeSpesRecord(sql`s.id`)} AND s.created_at>=(${start+'-01'}::date::timestamp AT TIME ZONE 'Asia/Manila') AND s.created_at<(${end+'-01'}::date::timestamp AT TIME ZONE 'Asia/Manila')`]:[]),
 ];
 try{
  const db=await getTupadRuntimeDatabase();
  const rows=await db.execute<{program:string;month:string;count:number}>(sql`SELECT program,to_char(created_at AT TIME ZONE 'Asia/Manila','YYYY-MM') AS month,count(*)::int AS count FROM (${sql.join(sources,sql` UNION ALL `)}) applicants GROUP BY 1,2`);
  return {programs,tupadThisMonth:tupad?rows.filter(r=>r.program==='TUPAD'&&r.month===period).reduce((n,r)=>n+r.count,0):null,trends:{state:"available",source:"verified",value:Array.from({length:6},(_,i)=>{const month=shiftMonth(period,i-5);return {month,applications:rows.filter(r=>r.month===month).reduce((n,r)=>n+r.count,0)};})}};
 }catch{return unavailable;}
}

export async function getCommandActivity(context:AuthorizationContext){
 assertPermission(context,"dashboard.view");
 // These are the same minimized, permission-scoped events as the notification bell.
 const results=await Promise.allSettled([getTupadNotifications(context),isSpesStagingEnabled()?getSpesNotifications(context):Promise.resolve([])]);
 const events=results.flatMap(r=>r.status==='fulfilled'?r.value:[]).sort((a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt)).slice(0,6);
 return {unavailable:results.every(r=>r.status==='rejected'),events:events.map(event=>{const display=notificationPresentation(event);return {id:event.id,title:display.title,actor:event.actor,program:event.module,occurredAt:event.occurredAt,href:display.href};})};
}
