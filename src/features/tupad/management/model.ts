import { z } from "zod";
import { createTupadFormSchema, TUPAD_MANUAL_FIELDS } from "../form-validation";

export const TUPAD_CATEGORIES = ["Beneficiaries", "Applicants"] as const;
export type TupadCategory = typeof TUPAD_CATEGORIES[number];
/** Administrative source groups only, never verified official batch numbers. */
export const TUPAD_SOURCE_BATCHES = [
  {id:"a3000000-0000-4000-8000-000000000001",year:2026,label:"2026 Batch 300–292",file:"2026Record300_292.xlsx"},
  {id:"a9880000-0000-4000-8000-000000000001",year:2026,label:"2026 Batch 988–952",file:"2026Record988_952.xlsx"},
  {id:"a0240000-0000-4000-8000-000000000001",year:2024,label:"2024 — DOLE Historical Records",file:"2024and2025_fromDOLE.xlsx"},
  {id:"a0250000-0000-4000-8000-000000000001",year:2025,label:"2025 — DOLE Historical Records",file:"2024and2025_fromDOLE.xlsx"},
] as const;
const base=createTupadFormSchema();
export const managedPersonalFields=TUPAD_MANUAL_FIELDS.filter(field=>!["status","batchPeriod"].includes(field.name));
export const managedValuesSchema=z.object(Object.fromEntries(managedPersonalFields.map(field=>[field.name,base.shape[field.name]]))).strict();
export const managedCreateSchema=z.object({
  submissionId:z.uuid(),category:z.enum(TUPAD_CATEGORIES),year:z.number().int().min(1900).max(9999),batchId:z.uuid(),
  values:managedValuesSchema,duplicateReview:z.boolean(),
}).strict();
export type ManagedCreate=z.infer<typeof managedCreateSchema>;
/** Employee registration cannot choose a beneficiary classification. The wider
 * source model remains available to private historical tooling. */
export const participantCreateSchema=managedCreateSchema.extend({category:z.literal("Applicants")});
export const APPLICATION_DECISIONS=["Pending Review","Approved","Not Approved"] as const;
export type ApplicationDecision=typeof APPLICATION_DECISIONS[number];
export const applicationDecisionSchema=z.object({id:z.uuid(),expectedVersion:z.number().int().positive(),requestId:z.uuid(),action:z.enum(["approve","not_approve","reopen"]),reason:z.string().trim().max(1000).refine(value=>!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value),"Remove control characters.")}).strict().superRefine((value,context)=>{
  if(value.action!=="approve"&&value.reason.length<3)context.addIssue({code:"custom",path:["reason"],message:"Provide a reason of 3–1000 characters."});
});
export type DecisionInput=z.infer<typeof applicationDecisionSchema>;
export type DecisionEvent={requestId:string;from:ApplicationDecision;to:ApplicationDecision;reason:string;actor:string;at:string;version:number};
export type ManagedRecord=Omit<ManagedCreate,"submissionId"> & {id:string;personId:string;submissionId?:string;workflowStatus:"Pending"|"Approved"|"Released"|"Completed"|null;paymentStatus:null;registrationState:null;participationKind:"MANUAL_ENTRY"|"PAYROLL_WORKSHEET"|"DIDNT_WORK"|"HISTORICAL_REGISTRY";version:number;duplicateWarning:boolean;applicationDecision?:ApplicationDecision|null;decisionHistory?:DecisionEvent[];sourceFile?:string;sourceSheet?:string;sourceRow?:number|null;batchLabel?:string;officialBatchNumber?:string|null;historyAvailable?:boolean;validationIssues?:string[]};
/** Decision is a directory projection, not a rewrite of source classification. */
export function managedDirectory(record:Pick<ManagedRecord,"category"|"applicationDecision">):TupadCategory{return record.applicationDecision==="Approved"?"Beneficiaries":record.category;}
export function nextApplicationDecision(current:ApplicationDecision|null|undefined,action:DecisionInput["action"]):ApplicationDecision|null{
  if(action==="reopen")return current==="Approved"||current==="Not Approved"?"Pending Review":null;
  return current==="Pending Review"?(action==="approve"?"Approved":"Not Approved"):null;
}
export function validSourceBatch(batchId:string,year:number){return TUPAD_SOURCE_BATCHES.some(batch=>batch.id===batchId&&batch.year===year);}
export function managedName(values:Record<string,string>){return [values.firstName,values.middleName,values.lastName,values.extensionName].filter(Boolean).join(" ");}
const normalize=(value:string)=>value.normalize("NFKC").replace(/\s+/g," ").trim().toLowerCase();
/** Candidate only: no unique-name constraint, merging, or identity inference. */
export function possibleManagedDuplicate(a:Record<string,string>,b:Record<string,string>){
  return Boolean(a.tupadId&&normalize(a.tupadId)===normalize(b.tupadId)||managedName(a)&&normalize(managedName(a))===normalize(managedName(b)));
}

// Existing imported rows may have missing identity fields. Editing must not invent them.
const editBase = createTupadFormSchema({tupadId:false,firstName:false,lastName:false});
export const managedEditValuesSchema = z.object(Object.fromEntries(managedPersonalFields.map(field=>[field.name,editBase.shape[field.name]]))).strict();
export const managedRecordEditSchema = z.object({id:z.uuid(),expectedVersion:z.number().int().positive(),values:managedEditValuesSchema}).strict();
