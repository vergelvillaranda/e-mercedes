"use client";
import {startTransition,useRef} from "react";
import {useRouter} from "next/navigation";
import {toast} from "sonner";
import {ConfirmationDialog} from "@/components/records/confirmation-dialog";
import {approveSpesApplication} from "./persistence/actions";
import {Button} from "@/components/ui/button";
export function SpesApprovalButton({id,version,name,allowed,visible=allowed,fullWidth=false}:{id:string;version:number;name:string;allowed:boolean;visible?:boolean;fullWidth?:boolean}){
 const router=useRouter(),request=useRef<string|null>(null);
 if(!visible)return null;
 if(!allowed)return <div className="grid gap-1"><Button className={fullWidth?"applicant-approval-button":undefined} disabled>Approve Applicant</Button><p className="text-xs text-muted-foreground">Approval awaits verified SPES migrations 0002/0003 and feature activation.</p></div>;
 return <ConfirmationDialog intent="approve" allowed={allowed} triggerVariant="default" triggerClassName={fullWidth?"applicant-approval-button":undefined} triggerLabel="Approve Applicant" title={`Approve ${name}?`} description="Move this same applicant into Beneficiaries as Endorsed? Student information and source references are preserved. This does not mark the record Completed." confirmLabel="Confirm Approval" pendingLabel="Approving..." successMessage={false} onConfirm={async()=>{request.current??=crypto.randomUUID();const result=await approveSpesApplication({id,expectedVersion:version,requestId:request.current});if(!result.ok){toast.error(result.error,{id:`spes-approve-${id}`});throw Error('Not saved');}toast.success('SPES applicant approved successfully.',{id:`spes-approve-${id}`});startTransition(()=>{router.refresh();router.push('/programs/spes/beneficiaries?search='+encodeURIComponent(id));});}}/>;
}
