"use client";
import {startTransition,useRef} from "react";
import {useRouter} from "next/navigation";
import {toast} from "sonner";
import {ConfirmationDialog} from "@/components/records/confirmation-dialog";
import {changeSpesApplicantTrash} from "./persistence/actions";
import {recoveryTime} from "@/features/tupad/management/lifecycle";
import {deletableSpesApplicant,type SpesTrashRow} from "./persistence/lifecycle";
import {Button} from "@/components/ui/button";

export function SpesTrashAction({id,version,name,restore=false,allowed}:{id:string;version:number;name:string;restore?:boolean;allowed:boolean}){
 const router=useRouter(),running=useRef(false);
 return <ConfirmationDialog intent={restore?"restore":"delete"} allowed={allowed} destructive={!restore} triggerLabel={restore?"Restore applicant":"Delete Record"} triggerVariant={restore?"outline":"ghost"} triggerClassName={restore?undefined:"w-full justify-start border-t pt-2 text-destructive hover:bg-destructive/10"} title={restore?`Restore ${name}?`:`Delete ${name}?`}
 description="Eligible applicants and newly approved Endorsed beneficiaries can be recovered; historical beneficiaries remain protected. Original information and audit history are preserved. Recovery is available for 72 hours; permanent deletion is disabled."
 confirmLabel={restore?"Restore applicant":"Delete Record"} pendingLabel={restore?"Restoring...":"Deleting..."} successMessage={false} onConfirm={async()=>{
  if(running.current)return;running.current=true;const key=`spes-trash-${id}`;
  try{const result=await changeSpesApplicantTrash(restore?"restore":"archive",{id,expectedVersion:version});if(!result.ok)throw Error('not saved');toast.success(restore?"Applicant restored successfully.":"Applicant moved to Recently Deleted. Restore within 3 days.",{id:key});startTransition(()=>router.refresh());}
  catch{toast.error("The SPES action was not saved. Check permissions or refresh the record.",{id:key});throw Error('not saved');}
  finally{running.current=false;}
 }}/>;
}
/** Shares the existing eligibility rules; never substitutes for database authorization. */
export function SpesRecordDelete({row,capabilities}:{row:{id:string;version:number;studentName:string;directory:string;applicationStatus:string|null;sourceSha256:string|null;sourceFile:string|null;approved?:boolean};capabilities:{archive?:boolean;approvalVisible?:boolean;approve?:boolean}}){
 if(!capabilities.archive&&!capabilities.approvalVisible)return null;
 const eligible=deletableSpesApplicant(row)||Boolean(capabilities.approve&&row.approved&&row.directory==="Beneficiaries"&&row.applicationStatus==="Endorsed");
 const reason=!eligible?(row.directory==="Beneficiaries"?"Historical SPES beneficiaries are protected from deletion. Only newly approved Endorsed beneficiaries with an approval history are eligible.":"Only active Applied or Endorsed applicants are eligible for deletion."):!capabilities.archive?"Deletion requires SPES lifecycle activation and archive permission. No record has been changed.":null;
 if(reason)return <div className="border-t pt-2"><Button disabled variant="ghost" className="w-full justify-start text-destructive">Delete Record</Button><p className="text-xs text-muted-foreground">{reason}</p></div>;
 return <SpesTrashAction id={row.id} version={row.version} name={row.studentName} allowed/>;
}
export function SpesRecentlyDeleted({rows,canRestore,reference}:{rows:SpesTrashRow[];canRestore:boolean;reference:string}){
 return <section id="recently-deleted" className="rounded-2xl border bg-card/70 p-4"><h2 className="font-semibold">Recently Deleted</h2><p className="text-sm text-muted-foreground">Restore within 72 hours. Permanent deletion is disabled. Latest 50 deleted applicants.</p>
 {rows.length?<ul className="divide-y">{rows.map(row=><li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p>{row.name}</p><p className="text-xs text-muted-foreground"><time dateTime={row.deletedAt}>{new Date(row.deletedAt).toLocaleString()}</time> · {recoveryTime(row.expiresAt,Date.parse(reference))} · Deleted by: {row.deletedBy} · Deadline: <time dateTime={row.expiresAt}>{new Date(row.expiresAt).toLocaleString("en-PH",{timeZone:"Asia/Manila"})}</time></p></div><SpesTrashAction name={row.name} id={row.id} version={row.version} restore allowed={canRestore&&Date.parse(row.expiresAt)>Date.parse(reference)}/></li>)}</ul>:<p className="py-3 text-sm">No recently deleted applicants.</p>}
 </section>;
}
