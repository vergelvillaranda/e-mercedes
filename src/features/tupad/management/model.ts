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
export type ManagedRecord=ManagedCreate & {id:string;personId:string;workflowStatus:"Pending"|null;paymentStatus:null;registrationState:null;participationKind:"MANUAL_ENTRY";version:number;duplicateWarning:boolean};
export function validSourceBatch(batchId:string,year:number){return TUPAD_SOURCE_BATCHES.some(batch=>batch.id===batchId&&batch.year===year);}
export function managedName(values:Record<string,string>){return [values.firstName,values.middleName,values.lastName,values.extensionName].filter(Boolean).join(" ");}
const normalize=(value:string)=>value.normalize("NFKC").replace(/\s+/g," ").trim().toLowerCase();
/** Candidate only: no unique-name constraint, merging, or identity inference. */
export function possibleManagedDuplicate(a:Record<string,string>,b:Record<string,string>){
  return Boolean(a.tupadId&&normalize(a.tupadId)===normalize(b.tupadId)||managedName(a)&&normalize(managedName(a))===normalize(managedName(b)));
}
