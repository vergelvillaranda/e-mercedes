"use client";

import { useRef, useState, type ComponentProps } from "react";
import { ClipboardList, FileCheck2, Info, Plus, TriangleAlert } from "lucide-react";
import { RecordFormDialog, type RecordFormValues } from "@/components/records/record-form-dialog";
import { ConfirmationDialog } from "@/components/records/confirmation-dialog";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/shared/status-badge";
import { recordDetailValue } from "@/lib/records/detail";
import { possibleManagedDuplicate } from "./model";
import { TUPAD_CREATE_FIELDS, TUPAD_CREATE_FORM_SCHEMA, TUPAD_CREATE_STEPS, tupadCreateDefaults, tupadCreateReview } from "./create-form-model";
import { useTupadManagement } from "./session";

/** Presentation adapter only. The existing temporary store and independent
 * server-side security/persistence boundaries are deliberately unchanged. */
export function TupadCreateForm({onCreated,finalFocus}:{onCreated:(message:string)=>void;finalFocus:ComponentProps<typeof RecordFormDialog>["finalFocus"]}){
  const session=useTupadManagement(),[open,setOpen]=useState(false),[pending,setPending]=useState<{values:RecordFormValues;submissionId:string;duplicate:boolean}|null>(null);
  const submission=useRef<string|null>(null),confirmationOpen=useRef(false),completed=useRef(false);
  const duplicate=(values:RecordFormValues)=>session.records.some(row=>possibleManagedDuplicate(row.values,values));
  const close=(next:boolean)=>{if(!next&&confirmationOpen.current)return;if(next)completed.current=false;setOpen(next);if(!next){setPending(null);submission.current=null;}};
  const confirm=<ConfirmationDialog allowed={session.capabilities.create} hideTrigger successMessage={false} open={Boolean(pending)}
    onOpenChange={next=>{confirmationOpen.current=next;if(!next)setPending(null);}}
    finalFocus={interactionType=>(!completed.current?document.querySelector<HTMLButtonElement>('.tupad-create-drawer [data-final-step-submit]'):null)??(typeof finalFocus==="function"?finalFocus(interactionType):false)}
    title="Confirm Add Participant" triggerLabel="Confirm Add Participant" confirmLabel={session.persistent?"Save participant":"Create temporary record"}
    description={session.persistent?(pending?.duplicate?"A matching identifier or name already exists in Supabase. Confirm only if this is a separate, legitimate participation. Records will never be merged.":"Save this applicant to Supabase for Pending Review?"):pending?.duplicate?"Possible duplicate or repeat participation found in this temporary workspace. A match can be legitimate participation in another batch. Confirming retains a separate record and never merges people. Nothing is saved to the database.":"Create this fictional record in temporary memory only? It will not be saved to the database."}
    onConfirm={async()=>{
      if(!pending)throw new Error("No pending synthetic submission");
      const {year,batchId,...values}=pending.values;
      const result=await session.add({submissionId:pending.submissionId,category:"Applicants",year:Number(year),batchId,values,duplicateReview:session.persistent?Boolean(pending.duplicate):true});
      if(!result.ok){if(result.reason==="review_required")setPending({...pending,duplicate:true});throw new Error("Record was not saved. Review the confirmation and try again.");}
      completed.current=true;confirmationOpen.current=false;setPending(null);setOpen(false);submission.current=null;
      onCreated(session.persistent?"Participant saved to Supabase for Pending Review. Existing filters may hide the record.":"Participant registered as an Applicant for Pending Review in temporary memory only. Existing filters may hide the record.");
    }}/>;
  return <RecordFormDialog allowed={session.capabilities.create} mode="create" presentation="wizard" open={open} onOpenChange={close}
    triggerLabel="Add Participant" triggerIcon={<Plus aria-hidden="true" className="size-4"/>} contextIcon={<ClipboardList className="size-5"/>}
    title="Add Participant" description={session.persistent?"A guided TUPAD entry · use recorded information only.":"A guided TUPAD entry · fictional information only."}
    fields={TUPAD_CREATE_FIELDS} schema={TUPAD_CREATE_FORM_SCHEMA} steps={TUPAD_CREATE_STEPS} defaultValues={tupadCreateDefaults()}
    successMessage={false} closeOnSuccess={false} confirmDiscard finalFocus={finalFocus} confirmation={confirm}
    notice={<p className="record-wizard-notice"><Info aria-hidden="true" className="size-4 shrink-0"/><span>{session.persistent?"Changes are saved only after confirmation. Leave unknown optional values blank.":"Hosted persistence is disabled. Drafts stay in temporary memory. Required fields are provisional development rules."}</span></p>}
    stepNotice={step=>step===2?<div className="record-wizard-program-note"><StatusBadge status="Pending Review" variant="warning"/><StatusBadge status="Manual entry" variant="info"/><p>No automatic payment or completion status. Registration and payment information remain unset. New applicants are not classified as Didn&apos;t Work.</p></div>:null}
    renderReview={(values,editStep)=><div className="record-wizard-review">
      <div className="record-wizard-review-intro"><FileCheck2 aria-hidden="true" className="size-5 text-primary"/><p>Review this applicant registration. Select Edit to correct an earlier step.</p></div>
      {duplicate(values)&&<div role="status" className="record-wizard-duplicate"><TriangleAlert aria-hidden="true" className="size-5 shrink-0"/><div><p className="font-semibold">Possible duplicate or repeat participation</p><p className="mt-1">A matching entry exists in your authorized temporary workspace. It may be legitimate participation in another batch. No identity is confirmed and no records will be merged.</p></div></div>}
      {tupadCreateReview(values).map(section=><section key={section.id} aria-label={`Review ${section.title}`}>
        <div className="mb-4 flex items-center justify-between gap-3"><h4 className="font-heading font-semibold">{section.title}</h4><Button type="button" variant="ghost" size="sm" onClick={()=>editStep(section.step)} aria-label={`Edit ${section.title}`}>Edit</Button></div>
        <dl className="grid min-w-0 gap-x-6 gap-y-4 sm:grid-cols-2">{section.fields.map(field=><div key={field.name} className="min-w-0"><dt className="text-xs text-muted-foreground">{field.label}</dt><dd className="mt-1 text-sm font-medium whitespace-pre-wrap wrap-anywhere">{recordDetailValue(field.value)}</dd></div>)}</dl>
      </section>)}
      <p className="record-wizard-review-disclaimer">Application decision: Pending Review · Workflow: Pending · Participation: Manual entry · Payment: Not provided. Source provenance is system-managed. These administrative batch labels are not verified official batch numbers.</p>
    </div>}
    onSave={async values=>{submission.current??=crypto.randomUUID();confirmationOpen.current=true;setPending({values,submissionId:submission.current,duplicate:duplicate(values)});return {ok:true};}}/>;
}
