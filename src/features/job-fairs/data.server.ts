import 'server-only';
import {sql} from 'drizzle-orm';
import {applicationTable} from '@/db/namespace-sql';
import {getDatabase} from '@/db';
import {requireActiveProfile} from '@/lib/auth/server';
import {assertJobFairsAccess} from './access';
import {jobFairQuery,type JobFairRecord,type JobFairStats,type JobFairQuery} from './model';
import {jobFairManagementReady,jobFairSource,readJobFairTrash} from './management.server';
import {jobFairCreateReady} from './create.server';
import {canCreateJobFair} from './create-model';
import {canManageJobFair} from './management';
const fields=sql`id,full_name AS "fullName",age,gender,source_sheet AS "sourceSheet",source_number AS "sourceNumber",source_row AS "sourceRow",program_year AS "programYear",source_file AS "sourceFile",source_sha256 AS "sourceSha256",source_data AS "sourceData",needs_review AS "needsReview",origin,created_by AS "createdBy",created_at::text AS "createdAt"`;
export async function readJobFairPage(input:unknown,exporting=false){const c=assertJobFairsAccess(await requireActiveProfile(),exporting?'export':'view'),query=jobFairQuery.parse(input),limit=exporting?250:20;const ready=await jobFairManagementReady(),table=()=>jobFairSource(ready);let rows:JobFairRecord[],total:number,stats:JobFairStats;
 {const pattern='%'+query.search.replace(/[\\%_]/g,'\\$&')+'%',conditions=[sql`true`];if(query.search)conditions.push(sql`(full_name ILIKE ${pattern} OR source_number ILIKE ${pattern} OR id::text ILIKE ${pattern})`);if(query.sheet)conditions.push(sql`source_sheet=${query.sheet}`);if(query.gender)conditions.push(sql`gender=${query.gender}`);if(query.minAge!==undefined)conditions.push(sql`age>=${query.minAge}`);if(query.maxAge!==undefined)conditions.push(sql`age<=${query.maxAge}`);const where=sql.join(conditions,sql` AND `),order=query.sort==='name'?sql`full_name`:query.sort==='age'?sql`age`:sql`(source_sheet,source_row)`,direction=query.direction==='asc'?sql`ASC`:sql`DESC`;
 const result=await getDatabase().transaction(async tx=>{const [summary]=await tx.execute<JobFairStats>(sql`SELECT count(*)::int AS total,count(*) FILTER(WHERE source_sheet='PART I')::int AS "partI",count(*) FILTER(WHERE source_sheet='PART II')::int AS "partII",count(*) FILTER(WHERE needs_review)::int AS duplicates,(SELECT count(*)::int FROM ${applicationTable('job_fair_applicants')}) AS entries,${ready?sql`(SELECT count(*)::int FROM ${applicationTable('job_fair_record_management')} WHERE deleted_at IS NOT NULL)`:sql`0`} AS archived FROM ${table()}`);const [count]=await tx.execute<{total:number}>(sql`SELECT count(*)::int AS total FROM ${table()} WHERE ${where}`);const entries=await tx.execute<JobFairRecord>(sql`SELECT ${fields},${ready?sql`management`:sql`NULL::jsonb AS management`} FROM ${table()} WHERE ${where} ORDER BY ${order} ${direction} NULLS LAST,id LIMIT ${limit} OFFSET ${(query.page-1)*limit}`);return {stats:summary,total:count.total,rows:Array.from(entries)};},{accessMode:'read only',isolationLevel:'repeatable read'});({rows,total,stats}=result);}
 const managementVisible=c.role.key==='SUPER_ADMIN';
 const createReady=!exporting&&await jobFairCreateReady();
 const capabilities={create:createReady&&canCreateJobFair(c),createReady,visible:managementVisible,ready,edit:ready&&canManageJobFair(c,'edit'),archive:ready&&canManageJobFair(c,'archive'),restore:ready&&canManageJobFair(c,'restore')};
 const trash=!exporting&&capabilities.restore?await readJobFairTrash():[];
 return {rows,total,stats,query,pageSize:limit,capabilities,trash,reference:new Date().toISOString(),preview:false,exportAllowed:c.permissions.includes('job_fairs.export')};}
export function parseJobFairParams(params:Record<string,string|string[]|undefined>):JobFairQuery{return jobFairQuery.parse(Object.fromEntries(Object.entries(params).filter(([,v])=>typeof v==='string'&&v!=='')));}
