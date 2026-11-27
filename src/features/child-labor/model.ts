import {z} from 'zod';
export const childLaborValues=z.strictObject({fullName:z.string().trim().min(1,'Enter the recorded name.').max(500),age:z.string().trim().max(3).refine(v=>v===''||/^\d{1,3}$/.test(v)&&Number(v)<=120,'Use a recorded age from 0–120, or leave blank.'),gender:z.string().trim().max(64),barangay:z.string().trim().max(250),natureOfWork:z.string().trim().max(1000)});
export type ChildLaborValues=z.infer<typeof childLaborValues>;
export const childLaborReason=z.string().trim().min(8,'Explain the reason using at least 8 characters.').max(500);
export const childLaborQuery=z.object({search:z.string().trim().max(160).default(''),gender:z.string().max(64).default(''),barangay:z.string().max(250).default(''),natureOfWork:z.string().max(1000).default(''),minAge:z.coerce.number().int().min(0).max(120).optional(),maxAge:z.coerce.number().int().min(0).max(120).optional(),view:z.enum(['active','archived']).default('active'),sort:z.enum(['name','age','barangay','work','created']).default('name'),direction:z.enum(['asc','desc']).default('asc'),page:z.coerce.number().int().min(1).max(10000).default(1),pageSize:z.coerce.number().refine(v=>[20,50].includes(v)).default(20)}).refine(v=>v.minAge===undefined||v.maxAge===undefined||v.minAge<=v.maxAge,'Invalid age range');
export type ChildLaborQuery=z.infer<typeof childLaborQuery>;
export const childLaborWrite=z.discriminatedUnion('action',[
 z.strictObject({action:z.literal('create'),id:z.uuid(),requestId:z.uuid(),expectedVersion:z.literal(0),values:childLaborValues}),
 z.strictObject({action:z.literal('edit'),id:z.uuid(),requestId:z.uuid(),expectedVersion:z.number().int().positive(),values:childLaborValues,reason:childLaborReason}),
 z.strictObject({action:z.literal('archive'),id:z.uuid(),requestId:z.uuid(),expectedVersion:z.number().int().positive(),reason:childLaborReason,confirmed:z.literal(true)}),
 z.strictObject({action:z.literal('restore'),id:z.uuid(),requestId:z.uuid(),expectedVersion:z.number().int().positive()})
]);
export type ChildLaborRecord={id:string;fullName:string|null;age:number|null;gender:string|null;barangay:string|null;natureOfWork:string|null;origin:'HISTORICAL'|'MANUAL';version:number;corrected:boolean;createdAt:string;createdBy:string|null;deletedAt:string|null;restoreUntil:string|null;deletedBy:string|null;deleteReason:string|null};
export type ChildLaborDetail=ChildLaborRecord&{originalValues:Record<string,unknown>;sourceFile:string|null;sourceSha256:string|null;sourceSheet:string|null;sourceRow:number|null;sourceNumber:string|null};
export type ChildLaborHistory={requestId:string;action:string;actorId:string|null;createdAt:string;reason:string;version:number;beforeState:Record<string,unknown>;afterState:Record<string,unknown>};
export type ChildLaborPage={rows:ChildLaborRecord[];total:number;query:ChildLaborQuery;counts:{total:number;active:number;archived:number};options:{genders:string[];barangays:string[];work:string[]};reference:string};
export function childLaborPayload(v:ChildLaborValues){return {...v,age:v.age===''?null:Number(v.age),gender:v.gender||null,barangay:v.barangay||null,natureOfWork:v.natureOfWork||null};}
export function childLaborRestoreEligible(row:Pick<ChildLaborRecord,'deletedAt'|'restoreUntil'>,now=Date.now()){return !!row.deletedAt&&!!row.restoreUntil&&Number.isFinite(Date.parse(row.restoreUntil))&&now<Date.parse(row.restoreUntil);}
