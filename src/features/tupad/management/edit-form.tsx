"use client";
import { useState } from "react";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import { managedEditValuesSchema, managedPersonalFields, type ManagedRecord } from "./model";
import { useTupadManagement } from "./session";

export function TupadEditForm({record,onSaved}:{record:ManagedRecord;onSaved:()=>void}) {
  const session=useTupadManagement(),[error,setError]=useState("");
  const fields=managedPersonalFields.map(field=>({...field,required:false,description:field.name==="tupadId"?"Keep the recorded identifier; do not invent one.":undefined}));
  return <RecordFormDialog allowed={Boolean(session.capabilities.update)} mode="edit" title="Edit TUPAD record" triggerLabel="Edit record" description="Save corrections to Supabase. Original source provenance and participation identity are preserved."
    fields={record.participationKind==="HISTORICAL_REGISTRY"?fields.filter(field=>!["daysWorked","dailyWage","totalAmount"].includes(field.name)):fields}
    schema={managedEditValuesSchema} defaultValues={Object.fromEntries(managedPersonalFields.map(field=>[field.name,record.values[field.name]??""]))}
    feedbackHandled={session.persistent} confirmDiscard successMessage={false} notice={error?<p role="alert" className="mb-3 text-sm">{error}</p>:undefined}
    onSave={async values=>{
      const result=await session.edit!({id:record.id,expectedVersion:record.version,values});
      if(!result.ok)setError(result.reason==="review_required"?"This person has linked participations. Personal corrections require a separate review to avoid changing other records.":result.reason==="conflict"?"The record changed. Close and reopen its details before saving.":"Changes were not saved. Check permissions and the database connection.");
      else onSaved();
      return result;
    }}/>
}
