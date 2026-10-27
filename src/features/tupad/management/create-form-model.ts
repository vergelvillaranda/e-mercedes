import { z } from "zod";
import type { RecordFormField, RecordFormValues } from "@/components/records/record-form-dialog";
import type { RecordFormStep } from "@/lib/records/form-flow";
import { managedPersonalFields, managedValuesSchema, TUPAD_SOURCE_BATCHES, validSourceBatch } from "./model";
import { batchLabel } from "./presentation";

export const TUPAD_CREATE_STEPS: readonly RecordFormStep[] = [
  {id:"personal",title:"Personal Information",shortTitle:"Personal",description:"Start with the person's established identity details. Leave unknown optional information blank.",fields:["firstName","middleName","lastName","extensionName","sex","birthdate"]},
  {id:"address",title:"Address and Contact",shortTitle:"Address",description:"Add available contact and address information. No additional fields are mandatory.",fields:["street","barangay","municipality","province","contact"]},
  {id:"program",title:"TUPAD Application and Batch",shortTitle:"Application",description:"Choose the year and batch for this application. Work information is optional and does not establish payment.",fields:["year","batchId","tupadId","daysWorked","dailyWage","totalAmount"]},
  {id:"review",title:"Review and Confirm",shortTitle:"Review",description:"Check your fictional entry before the final confirmation. Nothing is permanently saved.",fields:[]},
];
const descriptions:Record<string,string>={
  firstName:"Provisional required field for the current development workflow.",lastName:"Provisional required field for the current development workflow.",
  tupadId:"Provisionally required; separate participations may share this identifier.",birthdate:"Use the known date only. Do not estimate.",
  daysWorked:"Optional non-negative whole number. Leave blank when unknown.",dailyWage:"Optional exact PHP amount, up to 2 decimal places.",totalAmount:"Optional recorded amount only; no payroll is calculated.",
};
const fields:RecordFormField[]=[...managedPersonalFields.map(field=>({...field,description:descriptions[field.name],
  section:TUPAD_CREATE_STEPS[0].fields.includes(field.name)?"Identity details":TUPAD_CREATE_STEPS[1].fields.includes(field.name)?"Contact and Address":field.name==="tupadId"?"Participation information":"Optional work information",
  ...(field.name==="contact"?{type:"tel" as const,placeholder:"Enter a known contact number"}:{}),
})),
{name:"year",label:"Program year",section:"Year and Batch",required:true,type:"select",options:[2026,2025,2024].map(year=>({value:String(year),label:String(year)}))},
{name:"batchId",label:"Administrative batch / group",section:"Year and Batch",required:true,type:"select",dependsOn:"year",placeholder:"Select a batch for this year",description:"Administrative source groups, not verified official DOLE batch numbers.",options:TUPAD_SOURCE_BATCHES.map(batch=>({value:batch.id,label:batch.label,parentValue:String(batch.year)}))}];
export const TUPAD_CREATE_FIELDS=TUPAD_CREATE_STEPS.flatMap(step=>step.fields.map(name=>fields.find(field=>field.name===name)!));
/** Same strict validation contract as the previous single-page form. */
export const TUPAD_CREATE_FORM_SCHEMA=managedValuesSchema.extend({year:z.enum(["2026","2025","2024"]),batchId:z.uuid({error:"Select a batch belonging to the selected year."})}).strict().superRefine((value,context)=>{
  if(!validSourceBatch(value.batchId,Number(value.year)))context.addIssue({code:"custom",path:["batchId"],message:"Select a batch belonging to the selected year."});
});
export function tupadCreateDefaults(){return {...Object.fromEntries(managedPersonalFields.map(field=>[field.name,""])),year:"2026",batchId:TUPAD_SOURCE_BATCHES[0].id};}

/** Share field ordering/labels with the form; review never recomputes payroll. */
export function tupadCreateReview(values:RecordFormValues){
  return TUPAD_CREATE_STEPS.slice(0,-1).map((step,index)=>({
    id:step.id,title:step.title,step:index,
    fields:TUPAD_CREATE_FIELDS.filter(field=>step.fields.includes(field.name)).map(field=>({
      name:field.name,label:field.label,value:field.name==="batchId"?batchLabel({batchId:values.batchId}):values[field.name],
    })),
  }));
}
