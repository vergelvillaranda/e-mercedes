import 'server-only';
import {cache} from 'react';
import {sql} from 'drizzle-orm';
import {getDatabase} from '@/db';
import {applicationTable} from '@/db/namespace-sql';
import {readAuthorizationSnapshot} from '@/lib/auth/repository';
import {assertJobFairsAccess} from './access';
import {jobFairManagementReady} from './management.server';
import {canCreateJobFair,jobFairCreateInput} from './create-model';

export const jobFairCreateReady=cache(async()=>{
 if(process.env.JOB_FAIRS_CREATE_ENABLED!=='true'||!await jobFairManagementReady())return false;
 const schema=process.env.APP_DATABASE_SCHEMA??'app';
 const [row]=await getDatabase().execute<{ready:boolean}>(sql`SELECT
 COALESCE(has_function_privilege(current_user,to_regprocedure(${schema+'.job_fair_create(uuid,uuid,jsonb)'}),'EXECUTE'),false)
 AND COALESCE(has_function_privilege(current_user,to_regprocedure(${schema+'.job_fair_create_version()'}),'EXECUTE'),false) AS ready`);
 return row?.ready===true;
});
export async function createJobFairApplicant(userId:string,input:unknown){
 const parsed=jobFairCreateInput.parse(input);
 if(!await jobFairCreateReady())throw Error('Unavailable');
 return getDatabase().transaction(async tx=>{
  const context=assertJobFairsAccess(await readAuthorizationSnapshot(tx,userId,true));
  if(!canCreateJobFair(context))throw Error('Denied');
  const [result]=await tx.execute<{id:string;version:number}>(sql`SELECT * FROM ${applicationTable('job_fair_create')}(${userId}::uuid,${parsed.requestId}::uuid,${JSON.stringify(parsed.values)}::text::jsonb)`);
  if(!result)throw Error('Not saved');
  return result;
 });
}
