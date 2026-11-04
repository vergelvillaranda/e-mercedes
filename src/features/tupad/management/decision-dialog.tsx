"use client";
import { useId, useRef, useState } from "react";
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/forms/form-field";
import { applicationDecisionSchema, type DecisionInput, type ManagedRecord } from "./model";
import { useTupadManagement } from "./session";

export const DECISION_LABELS={approve:"Approve for TUPAD",not_approve:"Mark Not Approved",reopen:"Reopen Application"} as const;
export function TupadDecisionDialog({record,action,onClose,onCompleted,finalFocus}:{record:ManagedRecord;action:DecisionInput["action"];onClose:()=>void;onCompleted:(message:string)=>void;finalFocus:()=>HTMLElement|null}){
  const session=useTupadManagement(),id=useId(),cancel=useRef<HTMLButtonElement>(null),requestId=useRef(crypto.randomUUID()),running=useRef(false);
  const [reason,setReason]=useState(""),[error,setError]=useState(""),[pending,setPending]=useState(false);
  const label=DECISION_LABELS[action],required=action!=="approve";
  return <AlertDialog open onOpenChange={open=>{if(!open&&!running.current)onClose();}}>
    <AlertDialogContent initialFocus={cancel} finalFocus={finalFocus} className="max-h-[90dvh] overflow-y-auto rounded-2xl">
      <AlertDialogTitle>{label}</AlertDialogTitle>
      <AlertDialogDescription>{action==="approve"?"Move this application into the Beneficiaries view? Its original applicant classification and history are retained. Approval does not mean work completed or payment released.":action==="not_approve"?"Keep this application under Applicants with a documented Not Approved decision. This is not disqualification or blacklisting.":"Return this application to Pending Review under Applicants. The earlier decision remains in history."} {session.persistent?"The decision and reason will be saved to Supabase.":"Changes exist in temporary memory only."}</AlertDialogDescription>
      <FormField id={id} label="Decision reason" required={required} description={required?"3–1000 characters. Record the decision, not unnecessary personal information.":"Optional, up to 1000 characters. Avoid unnecessary personal information."} error={error}>
        {control=><textarea {...control} value={reason} onChange={event=>setReason(event.target.value)} maxLength={1000} rows={3} className="w-full rounded-xl border bg-card p-3 text-sm" disabled={pending}/>}
      </FormField>
      <div className="flex flex-wrap justify-end gap-2"><AlertDialogCancel ref={cancel} disabled={pending}>Cancel</AlertDialogCancel>
        <Button disabled={pending} onClick={async()=>{
          if(running.current)return;
          const input=applicationDecisionSchema.safeParse({id:record.id,expectedVersion:record.version,requestId:requestId.current,action,reason});
          if(!input.success){setError("Provide a valid reason of 3–1000 characters for non-approval or reopening.");document.getElementById(id)?.focus();return;}
          running.current=true;setPending(true);setError("");
          try{const result=await session.decide(input.data);if(!result.ok){setError("The application changed or this decision is not permitted. Close and review it again.");return;}onCompleted(session.persistent?`${label}: decision saved to Supabase.`:`${label}: temporary view updated. No database changes.`);onClose();}
          catch{setError("The operation could not be saved. Please try again.");}
          finally{running.current=false;setPending(false);}
        }}>{pending?"Working…":`Confirm ${label}`}</Button></div>
    </AlertDialogContent>
  </AlertDialog>;
}
