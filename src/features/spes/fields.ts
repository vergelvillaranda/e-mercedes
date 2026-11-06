import {z} from "zod";
import type {RecordFormField} from "@/components/records/record-form-dialog";
import {SPES_STATUSES} from "./demo-records";
export const SPES_LIVE_FIELDS:readonly RecordFormField[]=[
 {name:"studentName",label:"Student Name",required:true,maxLength:240,section:"Student"},
 {name:"directory",label:"Directory",type:"select",required:true,options:["Applicants","Beneficiaries"].map(value=>({value,label:value})),section:"Program"},
 {name:"programYear",label:"Program year",inputMode:"numeric",maxLength:4,section:"Program"},
 {name:"applicationStatus",label:"Recorded status",type:"select",options:[{value:"",label:"Not recorded"},...SPES_STATUSES.map(value=>({value,label:value}))],section:"Program"},
 ...[["school","School"],["course","Course"],["yearLevel","Year level"],["contact","Contact number"],["gender","Gender"],["age","Age (source value)"],["address","Address"],["barangay","Barangay"],["parentsOccupation","Parents occupation"],["parentsIncome","Parents income (source value)"],["familyAbroad","Family living/working abroad"]].map(([name,label])=>({name,label,maxLength:2048,section:"Recorded information"})),
 {name:"assignedEmployer",label:"Assigned Employer",maxLength:240,section:"Placement"},
 {name:"allowance",label:"Recorded Allowance",inputMode:"decimal",maxLength:15,section:"Placement"},
];
const text=(max=2048)=>z.string().trim().max(max).refine(s=>!/[\u0000-\u001f\u007f]/.test(s),"Remove control characters.");
export const SPES_LIVE_VALUES=z.object(Object.fromEntries(SPES_LIVE_FIELDS.map(f=>[f.name,
 f.name==="studentName"?text(240).min(1,"Student name is required."):
 f.name==="directory"?z.enum(["Applicants","Beneficiaries"]):
 f.name==="applicationStatus"?z.enum(["",...SPES_STATUSES]):
 f.name==="programYear"?text(4).refine(s=>!s||/^\d{4}$/.test(s)&&Number(s)>=1900,"Enter a recorded four-digit year."):
 f.name==="allowance"?text(15).refine(s=>!s||/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(s),"Enter the recorded amount without commas, up to two decimals."):
 text(f.maxLength)
]))).strict();
