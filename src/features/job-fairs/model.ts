import {z} from 'zod';
import type {JobFairManagementState} from './management';
export const jobFairQuery=z.object({search:z.string().trim().max(160).default(''),sheet:z.enum(['','PART I','PART II']).default(''),gender:z.string().max(64).default(''),minAge:z.coerce.number().int().min(0).max(120).optional(),maxAge:z.coerce.number().int().min(0).max(120).optional(),sort:z.enum(['source','name','age']).default('source'),direction:z.enum(['asc','desc']).default('asc'),page:z.coerce.number().int().min(1).max(10000).default(1)}).refine(v=>v.minAge===undefined||v.maxAge===undefined||v.minAge<=v.maxAge,'Invalid age range');
export type JobFairQuery=z.infer<typeof jobFairQuery>;
export type JobFairRecord={id:string;fullName:string;age:number|null;gender:string|null;sourceSheet:string|null;sourceNumber:string|null;sourceRow:number|null;programYear:number;sourceFile:string|null;sourceSha256:string|null;origin?:'HISTORICAL'|'MANUAL';createdBy?:string|null;createdAt?:string;sourceData:Record<string,string>;needsReview:boolean;management?:JobFairManagementState|null};
export type JobFairStats={total:number;partI:number;partII:number;duplicates:number;entries?:number;archived?:number};
