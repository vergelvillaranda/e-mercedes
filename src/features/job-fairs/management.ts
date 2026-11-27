import {z} from 'zod';
import {canPerformProgramOperation} from '@/lib/auth/policy';
import type {AuthorizationContext} from '@/lib/auth/types';

export const correctionValues=z.object({fullName:z.string().trim().min(1).max(500),age:z.string().trim().refine(v=>v===''||/^\d{1,3}$/.test(v)&&Number(v)<=120,'Enter a source age from 0–120, or leave blank.'),gender:z.string().trim().max(64),reason:z.string().trim().min(8).max(500)});
export const managementInput=z.discriminatedUnion('action',[
 z.strictObject({action:z.literal('edit'),id:z.uuid(),expectedVersion:z.number().int().positive(),requestId:z.uuid(),values:correctionValues}),
 z.strictObject({action:z.enum(['archive','restore']),id:z.uuid(),expectedVersion:z.number().int().positive(),requestId:z.uuid()}),
]);
export type ManagementAction='edit'|'archive'|'restore';
export function canManageJobFair(context:AuthorizationContext,action:ManagementAction){
 return context.role.key==='SUPER_ADMIN'&&canPerformProgramOperation(context,'JOB_FAIRS','job_fairs.view')&&canPerformProgramOperation(context,'JOB_FAIRS',action==='edit'?'job_fairs.update':`job_fairs.${action}`);
}
export type JobFairManagementState={version:number;corrected:boolean;originalName:string;originalAge:number|null;originalGender:string|null;deletedAt:string|null;expiresAt:string|null;deletedBy:string|null};
export type JobFairTrashEntry={id:string;name:string;version:number;deletedAt:string;expiresAt:string;deletedBy:string};
export type JobFairManagementEvent={action:string;actorId:string;createdAt:string;reason:string};
export const MANAGEMENT_UNAVAILABLE='Record management awaits approval of Job Fairs migration 0002, restricted grants and JOB_FAIRS_MANAGEMENT_ENABLED activation. Original workbook records remain protected.';
