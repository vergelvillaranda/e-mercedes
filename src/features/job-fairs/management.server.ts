import 'server-only';
import {cache} from 'react';
import {sql} from 'drizzle-orm';
import {getDatabase} from '@/db';
import {applicationTable} from '@/db/namespace-sql';
import {readAuthorizationSnapshot} from '@/lib/auth/repository';
import {assertJobFairsAccess} from './access';
import {canManageJobFair,managementInput,type JobFairTrashEntry,type JobFairManagementEvent} from './management';

// Request-scoped only. Flags never grant access or replace fresh server authorization.
export const jobFairManagementReady=cache(async()=>{
 if(process.env.JOB_FAIRS_MANAGEMENT_ENABLED!=='true')return false;
 const schema=process.env.APP_DATABASE_SCHEMA??'app';
 const [row]=await getDatabase().execute<{ready:boolean}>(sql`SELECT
 to_regclass(${schema+'.job_fair_record_management'}) IS NOT NULL
 AND to_regclass(${schema+'.job_fair_management_events'}) IS NOT NULL
 AND to_regprocedure(${schema+'.job_fair_management_version()'}) IS NOT NULL
 AND COALESCE(has_table_privilege(current_user,to_regclass(${schema+'.job_fair_record_management'}),'SELECT'),false)
 AND COALESCE(has_table_privilege(current_user,to_regclass(${schema+'.job_fair_management_events'}),'SELECT'),false)
 AND COALESCE(has_function_privilege(current_user,to_regprocedure(${schema+'.job_fair_manage(uuid,uuid,integer,uuid,text,jsonb)'}),'EXECUTE'),false) AS ready`);
 return row?.ready===true;
});
export function jobFairSource(ready:boolean){
 if(!ready)return sql`(SELECT source.*,CASE WHEN source.source_sheet IS NULL THEN 'MANUAL' ELSE 'HISTORICAL' END AS origin,to_jsonb(source)->>'created_by' AS created_by FROM ${applicationTable('job_fair_applicants')} source) AS records`;
 return sql`(SELECT source.id,CASE WHEN m.corrected THEN m.corrected_name ELSE source.full_name END AS full_name,
 CASE WHEN m.corrected THEN m.corrected_age ELSE source.age END AS age,
 CASE WHEN m.corrected THEN m.corrected_gender ELSE source.gender END AS gender,
 CASE WHEN source.source_sheet IS NULL THEN 'MANUAL' ELSE 'HISTORICAL' END AS origin,to_jsonb(source)->>'created_by' AS created_by,source.created_at,source.source_sheet,source.source_number,source.source_row,source.program_year,source.source_file,source.source_sha256,source.source_data,source.needs_review,
 jsonb_build_object('version',COALESCE(m.version,1),'corrected',COALESCE(m.corrected,false),'originalName',source.full_name,'originalAge',source.age,'originalGender',source.gender,'deletedAt',m.deleted_at,'expiresAt',m.expires_at,'deletedBy',m.deleted_by) AS management
 FROM ${applicationTable('job_fair_applicants')} source LEFT JOIN ${applicationTable('job_fair_record_management')} m ON m.record_id=source.id WHERE m.deleted_at IS NULL) AS records`;
}
export async function readJobFairTrash(){
 return Array.from(await getDatabase().execute<JobFairTrashEntry>(sql`SELECT source.id,CASE WHEN m.corrected THEN m.corrected_name ELSE source.full_name END AS name,m.version,m.deleted_at::text AS "deletedAt",m.expires_at::text AS "expiresAt",m.deleted_by::text AS "deletedBy" FROM ${applicationTable('job_fair_record_management')} m JOIN ${applicationTable('job_fair_applicants')} source ON source.id=m.record_id WHERE m.deleted_at IS NOT NULL ORDER BY m.deleted_at DESC,source.id LIMIT 150`));
}
export async function readJobFairHistory(userId:string,id:string){
 if(!await jobFairManagementReady())throw Error('Unavailable');
 return getDatabase().transaction(async tx=>{
  const context=assertJobFairsAccess(await readAuthorizationSnapshot(tx,userId));
  if(!canManageJobFair(context,'edit')&&!canManageJobFair(context,'restore'))throw Error('Denied');
  return Array.from(await tx.execute<JobFairManagementEvent>(sql`SELECT action,actor_id::text AS "actorId",created_at::text AS "createdAt",reason FROM ${applicationTable('job_fair_management_events')} WHERE record_id=${id}::uuid ORDER BY created_at DESC LIMIT 50`));
 },{accessMode:'read only'});
}
export async function manageJobFair(userId:string,input:unknown){
 const parsed=managementInput.parse(input);
 if(!await jobFairManagementReady())throw Error('Unavailable');
 return getDatabase().transaction(async tx=>{
  const context=assertJobFairsAccess(await readAuthorizationSnapshot(tx,userId,true));
  if(!canManageJobFair(context,parsed.action))throw Error('Denied');
  const [result]=await tx.execute<{id:string;version:number}>(sql`SELECT * FROM ${applicationTable('job_fair_manage')}(${userId}::uuid,${parsed.id}::uuid,${parsed.expectedVersion},${parsed.requestId}::uuid,${parsed.action},${JSON.stringify(parsed.action==='edit'?parsed.values:{})}::jsonb)`);
  if(!result)throw Error('Not saved');
  return result;
 });
}
