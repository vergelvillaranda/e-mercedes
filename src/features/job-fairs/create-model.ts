import {z} from 'zod';
import {canPerformProgramOperation} from '@/lib/auth/policy';
import type {AuthorizationContext} from '@/lib/auth/types';

export const jobFairCreateValues=z.strictObject({
 fullName:z.string().trim().min(1,'Applicant name is required.').max(500),
 age:z.string().trim().refine(v=>v===''||/^\d{1,3}$/.test(v)&&Number(v)<=120,'Enter an age from 0–120, or leave blank.'),
 gender:z.string().trim().max(64),
 programYear:z.string().regex(/^\d{4}$/,'Enter a four-digit program year.').refine(v=>Number(v)>=1900&&Number(v)<=9999,'Enter a year from 1900–9999.'),
});
export const jobFairCreateInput=z.strictObject({requestId:z.uuid(),values:jobFairCreateValues});
export function canCreateJobFair(context:AuthorizationContext){
 return context.role.key==='SUPER_ADMIN'&&canPerformProgramOperation(context,'JOB_FAIRS','job_fairs.view')&&canPerformProgramOperation(context,'JOB_FAIRS','job_fairs.create');
}
export const JOB_FAIR_CREATE_UNAVAILABLE='Adding applicants requires reviewed Job Fairs migration 0003, restricted function access and JOB_FAIRS_CREATE_ENABLED activation.';
